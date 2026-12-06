import type {
  AggregatedMaterial,
  AggregatedTool,
  CraftIngredientNode,
  CraftObjective,
  CraftPlanSummary,
  CraftTreeNode,
  Item,
  ItemUsageSummary,
  NotebookExport,
  Recipe,
  SkillBook,
  SurvivorCharacter,
} from '../types/models';

/**
 * Normaliza un nombre de ítem o etiqueta para búsquedas y detección de duplicados
 * ignorando mayúsculas, tildes y espacios múltiples.
 */
export function normalizeName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getPrimaryOutput(recipe: Recipe) {
  return recipe.outputs.find((o) => o.isPrimary) ?? recipe.outputs[0];
}

export function getRecipesProducingItem(recipes: Recipe[], itemId: string): Recipe[] {
  return recipes.filter((r) => r.outputs.some((o) => o.itemId === itemId));
}

export function getItemMap(items: Item[]): Map<string, Item> {
  return new Map(items.map((item) => [item.id, item]));
}

/**
 * Calcula en qué recetas participa un ítem como output, como input consumible,
 * como herramienta y qué productos de orden superior desbloquea en cadena.
 */
export function getItemUsageSummary(
  items: Item[],
  recipes: Recipe[],
  itemId: string
): ItemUsageSummary | null {
  const itemMap = getItemMap(items);
  const item = itemMap.get(itemId);
  if (!item) return null;

  const producedBy = getRecipesProducingItem(recipes, itemId);
  const usedAsConsumableIn: ItemUsageSummary['usedAsConsumableIn'] = [];
  const usedAsToolIn: ItemUsageSummary['usedAsToolIn'] = [];

  for (const recipe of recipes) {
    for (const ing of recipe.ingredients) {
      const isDirect = ing.itemId === itemId;
      const isAlt = ing.alternativeItemIds.includes(itemId);
      if (!isDirect && !isAlt) continue;
      if (ing.role === 'tool') {
        usedAsToolIn.push({ recipe, ingredient: ing, isAlternative: !isDirect && isAlt });
      } else {
        usedAsConsumableIn.push({ recipe, ingredient: ing, isAlternative: !isDirect && isAlt });
      }
    }
  }

  // BFS hacia delante para descubrir qué productos finales desbloquea este ítem en cadena
  const downstreamProducts: ItemUsageSummary['downstreamProducts'] = [];
  const visitedItems = new Set<string>([itemId]);
  const queue: Array<{ currentItemId: string; depth: number }> = [{ currentItemId: itemId, depth: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const recipe of recipes) {
      const usesCurrent = recipe.ingredients.some(
        (ing) => ing.itemId === current.currentItemId || ing.alternativeItemIds.includes(current.currentItemId)
      );
      if (!usesCurrent) continue;

      for (const out of recipe.outputs) {
        if (visitedItems.has(out.itemId)) continue;
        visitedItems.add(out.itemId);
        const outItem = itemMap.get(out.itemId);
        if (!outItem) continue;
        const nextDepth = current.depth + 1;
        downstreamProducts.push({
          item: outItem,
          depth: nextDepth,
          viaRecipeTitle: recipe.title,
        });
        queue.push({ currentItemId: out.itemId, depth: nextDepth });
      }
    }
  }

  downstreamProducts.sort((a, b) => a.depth - b.depth || a.item.name.localeCompare(b.item.name, 'es'));

  return {
    item,
    producedBy,
    usedAsConsumableIn,
    usedAsToolIn,
    downstreamProducts,
  };
}

export interface BuildCraftPlanOptions {
  rootRecipeId: string;
  targetQuantity?: number;
  /** Permite elegir qué receta expandir por itemId, o 'BASE' para detener la expansión en ese ítem. */
  recipeOverridesByItem?: Record<string, string | 'BASE'>;
  items: Item[];
  recipes: Recipe[];
}

/**
 * Expande recursivamente una receta hasta sus materias primas base,
 * calculando lotes por rendimiento, herramientas únicas totales y detección de ciclos.
 */
export function buildCraftPlan(options: BuildCraftPlanOptions): CraftPlanSummary | null {
  const {
    rootRecipeId,
    targetQuantity = 1,
    recipeOverridesByItem = {},
    items,
    recipes,
  } = options;

  const itemMap = getItemMap(items);
  const recipeMap = new Map(recipes.map((r) => [r.id, r]));
  const rootRecipe = recipeMap.get(rootRecipeId);
  if (!rootRecipe) return null;

  const safeTargetQty = Math.max(1, Math.ceil(targetQuantity));

  const materialTotals = new Map<string, AggregatedMaterial>();
  const toolTotals = new Map<string, AggregatedTool>();
  const undocumentedMap = new Map<string, Item>();
  let totalStepsCount = 0;

  function addMaterial(
    itemId: string,
    qty: number,
    hasRecipeButStoppedAsBase: boolean,
    hasNoRecipeYet: boolean
  ) {
    const existing = materialTotals.get(itemId);
    if (existing) {
      existing.totalQuantity += qty;
      existing.hasRecipeButStoppedAsBase = existing.hasRecipeButStoppedAsBase || hasRecipeButStoppedAsBase;
      existing.hasNoRecipeYet = existing.hasNoRecipeYet || hasNoRecipeYet;
    } else {
      materialTotals.set(itemId, {
        itemId,
        item: itemMap.get(itemId),
        totalQuantity: qty,
        hasRecipeButStoppedAsBase,
        hasNoRecipeYet,
      });
    }
  }

  function addTool(itemId: string, minQty: number, recipeTitle: string) {
    const existing = toolTotals.get(itemId);
    if (existing) {
      existing.minQuantity = Math.max(existing.minQuantity, minQty);
      if (!existing.usedInRecipeTitles.includes(recipeTitle)) {
        existing.usedInRecipeTitles.push(recipeTitle);
      }
    } else {
      toolTotals.set(itemId, {
        itemId,
        item: itemMap.get(itemId),
        minQuantity: minQty,
        usedInRecipeTitles: [recipeTitle],
      });
    }
  }

  function expandNode(
    recipe: Recipe,
    requestedQty: number,
    ancestorItemIds: Set<string>,
    targetOutputItemId?: string
  ): CraftTreeNode {
    totalStepsCount += 1;
    const primaryOutput =
      (targetOutputItemId
        ? recipe.outputs.find((o) => o.itemId === targetOutputItemId)
        : undefined) ?? getPrimaryOutput(recipe);

    const yieldPerBatch = Math.max(1, primaryOutput?.quantity ?? 1);
    const batchesNeeded = Math.max(1, Math.ceil(requestedQty / yieldPerBatch));
    const totalProduced = batchesNeeded * yieldPerBatch;
    const surplusQty = Math.max(0, totalProduced - requestedQty);

    const nextAncestors = new Set(ancestorItemIds);
    if (primaryOutput?.itemId) {
      nextAncestors.add(primaryOutput.itemId);
    }

    const ingredients: CraftIngredientNode[] = recipe.ingredients.map((ing) => {
      const item = itemMap.get(ing.itemId);
      const alternatives = ing.alternativeItemIds
        .map((altId) => itemMap.get(altId))
        .filter((x): x is Item => Boolean(x));

      const neededQty =
        ing.role === 'tool'
          ? Math.max(1, ing.quantity)
          : Math.max(1, ing.quantity) * batchesNeeded;

      if (ing.role === 'tool') {
        addTool(ing.itemId, neededQty, recipe.title);
        return {
          ingredient: ing,
          item,
          alternatives,
          neededQty,
          availableRecipes: getRecipesProducingItem(recipes, ing.itemId),
          chosenRecipe: null,
          cycleDetected: false,
          isLeafBase: true,
          subTree: null,
        };
      }

      const availableRecipes = getRecipesProducingItem(recipes, ing.itemId);
      const override = recipeOverridesByItem[ing.itemId];
      const cycleDetected = nextAncestors.has(ing.itemId);

      let chosenRecipe: Recipe | null = null;
      if (!cycleDetected && override !== 'BASE') {
        if (override) {
          chosenRecipe = availableRecipes.find((r) => r.id === override) ?? null;
        } else if (!item?.isBaseResource && availableRecipes.length > 0) {
          chosenRecipe = availableRecipes[0];
        }
      }

      if (chosenRecipe) {
        const subTree = expandNode(chosenRecipe, neededQty, nextAncestors, ing.itemId);
        return {
          ingredient: ing,
          item,
          alternatives,
          neededQty,
          availableRecipes,
          chosenRecipe,
          cycleDetected: false,
          isLeafBase: false,
          subTree,
        };
      }

      const stoppedAsBase = availableRecipes.length > 0 && (override === 'BASE' || Boolean(item?.isBaseResource));
      const noRecipeYet = availableRecipes.length === 0 && !item?.isBaseResource;

      if (noRecipeYet && item) {
        undocumentedMap.set(item.id, item);
      }

      addMaterial(ing.itemId, neededQty, stoppedAsBase, noRecipeYet);

      return {
        ingredient: ing,
        item,
        alternatives,
        neededQty,
        availableRecipes,
        chosenRecipe: null,
        cycleDetected,
        isLeafBase: true,
        subTree: null,
      };
    });

    return {
      recipe,
      primaryOutputItem: primaryOutput ? itemMap.get(primaryOutput.itemId) : undefined,
      yieldPerBatch,
      requestedQty,
      batchesNeeded,
      totalProduced,
      surplusQty,
      ingredients,
    };
  }

  const root = expandNode(rootRecipe, safeTargetQty, new Set());

  const baseMaterials = Array.from(materialTotals.values()).sort((a, b) =>
    (a.item?.name ?? '').localeCompare(b.item?.name ?? '', 'es')
  );
  const requiredTools = Array.from(toolTotals.values()).sort((a, b) =>
    (a.item?.name ?? '').localeCompare(b.item?.name ?? '', 'es')
  );
  const undocumentedIngredients = Array.from(undocumentedMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'es')
  );

  return {
    root,
    baseMaterials,
    requiredTools,
    undocumentedIngredients,
    totalStepsCount,
  };
}

/**
 * Valida y sanea un JSON exportado antes de importarlo a un cuaderno local o en la nube.
 */
export function parseAndValidateBackup(rawJson: string): NotebookExport {
  const parsed = JSON.parse(rawJson) as Partial<NotebookExport>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El archivo no contiene un objeto JSON válido.');
  }
  if (!Array.isArray(parsed.items) || !Array.isArray(parsed.recipes)) {
    throw new Error('El backup debe incluir los arreglos "items" y "recipes".');
  }

  const now = Date.now();
  const items: Item[] = parsed.items
    .filter((it): it is Item => Boolean(it && typeof it.id === 'string' && typeof it.name === 'string'))
    .map((it) => ({
      id: it.id,
      name: it.name.trim(),
      normalizedName: normalizeName(it.name),
      category: typeof it.category === 'string' && it.category.trim() ? it.category.trim() : 'Otro',
      isBaseResource: Boolean(it.isBaseResource),
      inputUses: Array.isArray(it.inputUses)
        ? it.inputUses.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).map((u) => u.trim())
        : [],
      notes: typeof it.notes === 'string' ? it.notes : '',
      stockCount: typeof it.stockCount === 'number' && Number.isFinite(it.stockCount) ? Math.max(0, it.stockCount) : undefined,
      createdBy: typeof it.createdBy === 'string' ? it.createdBy : undefined,
      createdAt: typeof it.createdAt === 'number' ? it.createdAt : now,
      updatedAt: typeof it.updatedAt === 'number' ? it.updatedAt : now,
    }));

  const recipes: Recipe[] = parsed.recipes
    .filter((r): r is Recipe => Boolean(r && typeof r.id === 'string' && Array.isArray(r.outputs) && Array.isArray(r.ingredients)))
    .map((r) => ({
      id: r.id,
      title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : 'Receta sin título',
      category: typeof r.category === 'string' && r.category.trim() ? r.category.trim() : 'Crafting',
      outputs: r.outputs
        .filter((o) => o && typeof o.itemId === 'string')
        .map((o, idx) => ({
          itemId: o.itemId,
          quantity: typeof o.quantity === 'number' && o.quantity > 0 ? o.quantity : 1,
          isPrimary: typeof o.isPrimary === 'boolean' ? o.isPrimary : idx === 0,
        })),
      outputPurpose: typeof r.outputPurpose === 'string' ? r.outputPurpose : '',
      outputTags: Array.isArray(r.outputTags)
        ? r.outputTags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim())
        : [],
      ingredients: r.ingredients
        .filter((ing) => ing && typeof ing.itemId === 'string')
        .map((ing) => ({
          id: typeof ing.id === 'string' ? ing.id : createId('ing'),
          role: ing.role === 'tool' ? 'tool' : 'consumable',
          itemId: ing.itemId,
          alternativeItemIds: Array.isArray(ing.alternativeItemIds)
            ? ing.alternativeItemIds.filter((a): a is string => typeof a === 'string')
            : [],
          quantity: typeof ing.quantity === 'number' && ing.quantity > 0 ? ing.quantity : 1,
          purposeNote: typeof ing.purposeNote === 'string' ? ing.purposeNote : '',
        })),
      station: typeof r.station === 'string' ? r.station : '',
      skillRequirement: typeof r.skillRequirement === 'string' ? r.skillRequirement : '',
      magazineOrBook: typeof r.magazineOrBook === 'string' ? r.magazineOrBook : '',
      notes: typeof r.notes === 'string' ? r.notes : '',
      createdBy: typeof r.createdBy === 'string' ? r.createdBy : undefined,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : now,
      updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : now,
    }));

  const objectives: CraftObjective[] = Array.isArray(parsed.objectives)
    ? parsed.objectives
        .filter((o): o is CraftObjective => Boolean(o && typeof o.id === 'string' && typeof o.title === 'string'))
        .map((o) => ({
          id: o.id,
          title: o.title.trim() || 'Objetivo',
          recipeId: typeof o.recipeId === 'string' ? o.recipeId : undefined,
          targetQty: typeof o.targetQty === 'number' && o.targetQty > 0 ? o.targetQty : 1,
          collectedByItem:
            o.collectedByItem && typeof o.collectedByItem === 'object' ? o.collectedByItem : {},
          manualChecks: Array.isArray(o.manualChecks) ? o.manualChecks : [],
          completed: Boolean(o.completed),
          notes: typeof o.notes === 'string' ? o.notes : '',
          createdBy: typeof o.createdBy === 'string' ? o.createdBy : undefined,
          createdAt: typeof o.createdAt === 'number' ? o.createdAt : now,
          updatedAt: typeof o.updatedAt === 'number' ? o.updatedAt : now,
        }))
    : [];

  const skillBooks: SkillBook[] = Array.isArray(parsed.skillBooks)
    ? parsed.skillBooks
        .filter((b): b is SkillBook => Boolean(b && typeof b.id === 'string' && typeof b.skillName === 'string'))
        .map((b) => ({
          id: b.id,
          skillName: b.skillName.trim(),
          normalizedSkillName: normalizeName(b.skillName),
          ownedVolumes: Array.isArray(b.ownedVolumes)
            ? Array.from(new Set(b.ownedVolumes.filter((v) => typeof v === 'number' && v > 0))).sort(
                (a, b2) => a - b2
              )
            : [],
          extraNotes: typeof b.extraNotes === 'string' ? b.extraNotes : '',
          updatedAt: typeof b.updatedAt === 'number' ? b.updatedAt : now,
        }))
    : [];

  const characters: SurvivorCharacter[] = Array.isArray(parsed.characters)
    ? parsed.characters
        .filter((c): c is SurvivorCharacter => Boolean(c && typeof c.id === 'string' && typeof c.name === 'string'))
        .map((c) => ({
          id: c.id,
          ownerUid: typeof c.ownerUid === 'string' ? c.ownerUid : 'local-player',
          ownerName: typeof c.ownerName === 'string' ? c.ownerName : 'Superviviente',
          name: c.name.trim(),
          occupation: typeof c.occupation === 'string' ? c.occupation : '',
          status: c.status === 'dead' ? 'dead' : 'alive',
          survivalTime: typeof c.survivalTime === 'string' ? c.survivalTime : '',
          causeOfDeath: typeof c.causeOfDeath === 'string' ? c.causeOfDeath : '',
          skills: Array.isArray(c.skills)
            ? c.skills.map((s) => ({
                id: typeof s.id === 'string' ? s.id : createId('skl'),
                name: typeof s.name === 'string' ? s.name : '',
                level: typeof s.level === 'number' ? Math.max(0, Math.min(10, s.level)) : 0,
              }))
            : [],
          notes: typeof c.notes === 'string' ? c.notes : '',
          createdAt: typeof c.createdAt === 'number' ? c.createdAt : now,
          diedAt: typeof c.diedAt === 'number' ? c.diedAt : undefined,
          updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : now,
        }))
    : [];

  return {
    version: 1,
    exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : now,
    notebookName: typeof parsed.notebookName === 'string' ? parsed.notebookName : 'Cuaderno importado',
    items,
    recipes,
    objectives,
    skillBooks,
    characters,
  };
}

/**
 * Marca un personaje activo como muerto exigiendo un tiempo de supervivencia válido.
 */
export function markSurvivorAsDead(
  character: SurvivorCharacter,
  survivalTime: string,
  causeOfDeath = ''
): SurvivorCharacter {
  const cleanSurvival = survivalTime.trim();
  if (!cleanSurvival) {
    throw new Error('Debes indicar el tiempo de supervivencia antes de marcar el personaje como muerto.');
  }
  const now = Date.now();
  return {
    ...character,
    status: 'dead',
    survivalTime: cleanSurvival,
    causeOfDeath: causeOfDeath.trim(),
    diedAt: now,
    updatedAt: now,
  };
}

/**
 * Desconecta una rama de ingrediente concreta (por ingredientId o por childItemId)
 * de una receta padre sin borrar el objeto hijo ni sus propias sub-recetas.
 */
export function disconnectIngredientFromRecipe(
  recipe: Recipe,
  target: { ingredientId?: string; childItemId?: string }
): Recipe {
  const nextIngredients = recipe.ingredients.filter((ing) => {
    if (target.ingredientId && ing.id === target.ingredientId) return false;
    if (target.childItemId && ing.itemId === target.childItemId) return false;
    return true;
  });

  return {
    ...recipe,
    ingredients: nextIngredients.map((ing) =>
      target.childItemId
        ? {
            ...ing,
            alternativeItemIds: ing.alternativeItemIds.filter(
              (altId) => altId !== target.childItemId
            ),
          }
        : ing
    ),
    updatedAt: Date.now(),
  };
}

export interface CascadeDeletionPlan {
  deletedRecipeIds: string[];
  updatedRecipes: Recipe[];
  remainingItems: Item[];
  remainingRecipes: Recipe[];
}

/**
 * Calcula qué recetas deben borrarse (si producían este objeto como output principal)
 * y cuáles deben actualizarse (quitando este objeto de sus inputs/subproductos) al eliminar un nodo.
 */
export function computeCascadeItemDeletion(
  items: Item[],
  recipes: Recipe[],
  itemId: string
): CascadeDeletionPlan {
  const deletedRecipeIds: string[] = [];
  const updatedRecipes: Recipe[] = [];
  const remainingRecipes: Recipe[] = [];
  const now = Date.now();

  for (const rec of recipes) {
    const primary = getPrimaryOutput(rec);
    if (primary?.itemId === itemId) {
      deletedRecipeIds.push(rec.id);
      continue;
    }

    const hadOutputs = rec.outputs.some((o) => o.itemId === itemId);
    const hadIngredients = rec.ingredients.some(
      (ing) => ing.itemId === itemId || ing.alternativeItemIds.includes(itemId)
    );

    if (hadOutputs || hadIngredients) {
      const cleaned: Recipe = {
        ...rec,
        outputs: rec.outputs.filter((o) => o.itemId !== itemId),
        ingredients: rec.ingredients
          .filter((ing) => ing.itemId !== itemId)
          .map((ing) => ({
            ...ing,
            alternativeItemIds: ing.alternativeItemIds.filter((alt) => alt !== itemId),
          })),
        updatedAt: now,
      };
      updatedRecipes.push(cleaned);
      remainingRecipes.push(cleaned);
    } else {
      remainingRecipes.push(rec);
    }
  }

  return {
    deletedRecipeIds,
    updatedRecipes,
    remainingItems: items.filter((i) => i.id !== itemId),
    remainingRecipes,
  };
}

export interface UpsertIngredientInput {
  itemId: string;
  role: 'consumable' | 'tool';
  quantity: number;
  purposeNote?: string;
  alternativeItemIds?: string[];
}

/**
 * Añade o fusiona un ingrediente dentro de una receta evitando cables duplicados
 * si coincide mismo ítem y rol.
 */
export function upsertIngredientInRecipe(
  recipe: Recipe,
  input: UpsertIngredientInput
): Recipe {
  const safeQty = Math.max(1, Math.floor(input.quantity) || 1);
  const cleanNote = (input.purposeNote ?? '').trim();
  const existingIdx = recipe.ingredients.findIndex(
    (ing) => ing.itemId === input.itemId && ing.role === input.role
  );

  const nextIngredients = [...recipe.ingredients];
  if (existingIdx >= 0) {
    const prev = nextIngredients[existingIdx];
    nextIngredients[existingIdx] = {
      ...prev,
      quantity: prev.quantity + safeQty,
      purposeNote: cleanNote || prev.purposeNote,
      alternativeItemIds: Array.from(
        new Set([...prev.alternativeItemIds, ...(input.alternativeItemIds ?? [])])
      ),
    };
  } else {
    nextIngredients.push({
      id: createId('ing'),
      role: input.role,
      itemId: input.itemId,
      alternativeItemIds: input.alternativeItemIds ?? [],
      quantity: safeQty,
      purposeNote: cleanNote,
    });
  }

  return {
    ...recipe,
    ingredients: nextIngredients,
    updatedAt: Date.now(),
  };
}
