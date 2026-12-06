import { describe, expect, it } from 'vitest';
import {
  buildCraftPlan,
  computeCascadeItemDeletion,
  disconnectIngredientFromRecipe,
  getItemUsageSummary,
  markSurvivorAsDead,
  normalizeName,
  parseAndValidateBackup,
  upsertIngredientInRecipe,
} from './craftGraph';
import type { Item, Recipe } from '../types/models';

function makeItem(id: string, name: string, isBaseResource = false): Item {
  return {
    id,
    name,
    normalizedName: normalizeName(name),
    category: 'Otro',
    isBaseResource,
    inputUses: [],
    notes: '',
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('craftGraph engine', () => {
  it('normaliza nombres ignorando tildes, mayúsculas y espacios extra', () => {
    expect(normalizeName('  Tablón   de Madera  ')).toBe('tablon de madera');
    expect(normalizeName('Árbol')).toBe('arbol');
  });

  it('expande recetas recursivas con múltiplos por lote y suma materiales base y herramientas', () => {
    const tronco = makeItem('tronco', 'Tronco', true);
    const tablon = makeItem('tablon', 'Tablón');
    const clavo = makeItem('clavo', 'Clavo', true);
    const sierra = makeItem('sierra', 'Sierra', true);
    const martillo = makeItem('martillo', 'Martillo', true);
    const caja = makeItem('caja', 'Caja reforzada');
    const estanteria = makeItem('estanteria', 'Estantería');

    const rTablon: Recipe = {
      id: 'rec_tablon',
      title: 'Serrar tronco',
      category: 'Carpentry',
      outputs: [{ itemId: 'tablon', quantity: 2, isPrimary: true }],
      outputPurpose: 'Material de construcción',
      outputTags: ['Construcción'],
      ingredients: [
        {
          id: 'i1',
          role: 'consumable',
          itemId: 'tronco',
          alternativeItemIds: [],
          quantity: 1,
          purposeNote: 'Madera en bruto',
        },
        {
          id: 'i2',
          role: 'tool',
          itemId: 'sierra',
          alternativeItemIds: [],
          quantity: 1,
          purposeNote: 'Corte',
        },
      ],
      station: 'A mano',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const rCaja: Recipe = {
      id: 'rec_caja',
      title: 'Construir caja',
      category: 'Building',
      outputs: [{ itemId: 'caja', quantity: 1, isPrimary: true }],
      outputPurpose: 'Almacenamiento',
      outputTags: ['Almacenamiento'],
      ingredients: [
        {
          id: 'i3',
          role: 'consumable',
          itemId: 'tablon',
          alternativeItemIds: [],
          quantity: 3,
          purposeNote: 'Estructura',
        },
        {
          id: 'i4',
          role: 'consumable',
          itemId: 'clavo',
          alternativeItemIds: [],
          quantity: 4,
          purposeNote: 'Fijación',
        },
        {
          id: 'i5',
          role: 'tool',
          itemId: 'martillo',
          alternativeItemIds: [],
          quantity: 1,
          purposeNote: 'Clavar',
        },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const rEstanteria: Recipe = {
      id: 'rec_estanteria',
      title: 'Montar estantería',
      category: 'Building',
      outputs: [{ itemId: 'estanteria', quantity: 1, isPrimary: true }],
      outputPurpose: 'Organizar loot',
      outputTags: ['Almacenamiento'],
      ingredients: [
        {
          id: 'i6',
          role: 'consumable',
          itemId: 'caja',
          alternativeItemIds: [],
          quantity: 2,
          purposeNote: 'Módulos',
        },
        {
          id: 'i7',
          role: 'consumable',
          itemId: 'tablon',
          alternativeItemIds: [],
          quantity: 1,
          purposeNote: 'Balda superior',
        },
        {
          id: 'i8',
          role: 'tool',
          itemId: 'martillo',
          alternativeItemIds: [],
          quantity: 1,
          purposeNote: 'Ensamblado',
        },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const plan = buildCraftPlan({
      rootRecipeId: 'rec_estanteria',
      targetQuantity: 1,
      items: [tronco, tablon, clavo, sierra, martillo, caja, estanteria],
      recipes: [rTablon, rCaja, rEstanteria],
    });

    expect(plan).not.toBeNull();
    // 2 cajas -> 6 tablones (3 lotes de 2 -> 3 troncos) + 8 clavos.
    // + 1 tablón directo en estantería (1 lote de 2 -> 1 tronco).
    // Total: 4 troncos y 8 clavos.
    const troncoTotal = plan!.baseMaterials.find((m) => m.itemId === 'tronco')?.totalQuantity;
    const clavoTotal = plan!.baseMaterials.find((m) => m.itemId === 'clavo')?.totalQuantity;
    expect(troncoTotal).toBe(4);
    expect(clavoTotal).toBe(8);

    // Herramientas únicas en toda la cadena: sierra (1) y martillo (1, aunque se use en 2 recetas)
    expect(plan!.requiredTools.map((t) => t.itemId).sort()).toEqual(['martillo', 'sierra']);
    expect(plan!.requiredTools.find((t) => t.itemId === 'martillo')?.minQuantity).toBe(1);
    expect(plan!.requiredTools.find((t) => t.itemId === 'martillo')?.usedInRecipeTitles).toHaveLength(2);
  });

  it('detecta ciclos infinitos sin colgarse y respeta el override BASE', () => {
    const a = makeItem('a', 'Objeto A');
    const b = makeItem('b', 'Objeto B');
    const c = makeItem('c', 'Objeto C');

    const rA: Recipe = {
      id: 'rA',
      title: 'Hacer A',
      category: 'Crafting',
      outputs: [{ itemId: 'a', quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [
        { id: '1', role: 'consumable', itemId: 'b', alternativeItemIds: [], quantity: 1, purposeNote: '' },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const rB: Recipe = {
      id: 'rB',
      title: 'Hacer B',
      category: 'Crafting',
      outputs: [{ itemId: 'b', quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [
        { id: '2', role: 'consumable', itemId: 'a', alternativeItemIds: [], quantity: 1, purposeNote: '' },
        { id: '3', role: 'consumable', itemId: 'c', alternativeItemIds: [], quantity: 2, purposeNote: '' },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const plan = buildCraftPlan({
      rootRecipeId: 'rA',
      items: [a, b, c],
      recipes: [rA, rB],
    });

    expect(plan).not.toBeNull();
    const bNode = plan!.root.ingredients[0];
    expect(bNode.subTree).not.toBeNull();
    const aLoopNode = bNode.subTree!.ingredients[0];
    expect(aLoopNode.cycleDetected).toBe(true);
    expect(aLoopNode.subTree).toBeNull();
    expect(plan!.undocumentedIngredients.map((i) => i.id)).toEqual(['c']);

    const stoppedPlan = buildCraftPlan({
      rootRecipeId: 'rA',
      recipeOverridesByItem: { b: 'BASE' },
      items: [a, b, c],
      recipes: [rA, rB],
    });
    expect(stoppedPlan!.root.ingredients[0].subTree).toBeNull();
    expect(stoppedPlan!.baseMaterials[0].hasRecipeButStoppedAsBase).toBe(true);
  });

  it('calcula usos hacia delante (input, alternativa, herramienta y downstream)', () => {
    const base = makeItem('trapo', 'Trapo', true);
    const venda = makeItem('venda', 'Venda', true);
    const antorcha = makeItem('antorcha', 'Antorcha');
    const fogata = makeItem('fogata', 'Fogata mejorada');

    const r1: Recipe = {
      id: 'r1',
      title: 'Hacer antorcha',
      category: 'Survival',
      outputs: [{ itemId: 'antorcha', quantity: 1, isPrimary: true }],
      outputPurpose: 'Iluminar',
      outputTags: [],
      ingredients: [
        {
          id: 'i1',
          role: 'consumable',
          itemId: 'trapo',
          alternativeItemIds: ['venda'],
          quantity: 1,
          purposeNote: 'Mecha',
        },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const r2: Recipe = {
      id: 'r2',
      title: 'Encender fogata',
      category: 'Survival',
      outputs: [{ itemId: 'fogata', quantity: 1, isPrimary: true }],
      outputPurpose: 'Cocinar',
      outputTags: [],
      ingredients: [
        {
          id: 'i2',
          role: 'consumable',
          itemId: 'antorcha',
          alternativeItemIds: [],
          quantity: 1,
          purposeNote: 'Iniciador',
        },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const usageTrapo = getItemUsageSummary([base, venda, antorcha, fogata], [r1, r2], 'trapo');
    expect(usageTrapo?.usedAsConsumableIn).toHaveLength(1);
    expect(usageTrapo?.usedAsConsumableIn[0].isAlternative).toBe(false);
    expect(usageTrapo?.downstreamProducts.map((d) => `${d.depth}:${d.item.id}`)).toEqual([
      '1:antorcha',
      '2:fogata',
    ]);

    const usageVenda = getItemUsageSummary([base, venda, antorcha, fogata], [r1, r2], 'venda');
    expect(usageVenda?.usedAsConsumableIn).toHaveLength(1);
    expect(usageVenda?.usedAsConsumableIn[0].isAlternative).toBe(true);
  });

  it('valida y sanea archivos de backup JSON', () => {
    const raw = JSON.stringify({
      version: 1,
      notebookName: 'Mi Coop',
      items: [{ id: 'itm_1', name: '  Clavo  ' }],
      recipes: [
        {
          id: 'rec_1',
          title: 'Test',
          outputs: [{ itemId: 'itm_1', quantity: 2 }],
          ingredients: [{ itemId: 'itm_1', quantity: 1 }],
        },
      ],
    });

    const parsed = parseAndValidateBackup(raw);
    expect(parsed.items[0].normalizedName).toBe('clavo');
    expect(parsed.recipes[0].ingredients[0].role).toBe('consumable');

    expect(() => parseAndValidateBackup('{"foo":1}')).toThrow();
  });

  it('desconecta ramas de una receta y realiza borrado en cascada limpio', () => {
    const forge = makeItem('forge', 'Primitive Forge');
    const clay = makeItem('clay', 'Clay', true);
    const stone = makeItem('stone', 'Stone', true);

    const rForge: Recipe = {
      id: 'rForge',
      title: 'Primitive Forge',
      category: 'Building',
      outputs: [{ itemId: 'forge', quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [
        { id: 'ing1', role: 'consumable', itemId: 'clay', alternativeItemIds: ['stone'], quantity: 2, purposeNote: '' },
        { id: 'ing2', role: 'consumable', itemId: 'stone', alternativeItemIds: [], quantity: 4, purposeNote: '' },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const disconnected = disconnectIngredientFromRecipe(rForge, { ingredientId: 'ing2' });
    expect(disconnected.ingredients.map((i) => i.id)).toEqual(['ing1']);

    const plan = computeCascadeItemDeletion([forge, clay, stone], [rForge], 'stone');
    expect(plan.deletedRecipeIds).toEqual([]);
    expect(plan.updatedRecipes).toHaveLength(1);
    expect(plan.updatedRecipes[0].ingredients).toHaveLength(1);
    expect(plan.updatedRecipes[0].ingredients[0].alternativeItemIds).toEqual([]);
    expect(plan.remainingItems.map((i) => i.id)).toEqual(['forge', 'clay']);

    const delForge = computeCascadeItemDeletion([forge, clay, stone], [rForge], 'forge');
    expect(delForge.deletedRecipeIds).toEqual(['rForge']);
    expect(delForge.remainingRecipes).toHaveLength(0);
  });

  it('añade o fusiona múltiples ingredientes en una receta sin duplicar cables del mismo rol', () => {
    const forge = makeItem('forge', 'Primitive Forge');
    const rec: Recipe = {
      id: 'rec_1',
      title: forge.name,
      category: 'Building',
      outputs: [{ itemId: forge.id, quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    let updated = upsertIngredientInRecipe(rec, { itemId: 'bucket', role: 'consumable', quantity: 1 });
    updated = upsertIngredientInRecipe(updated, { itemId: 'anvil', role: 'consumable', quantity: 1 });
    updated = upsertIngredientInRecipe(updated, { itemId: 'logs', role: 'consumable', quantity: 4 });
    // Repetir logs como consumible suma cantidad en lugar de duplicar arista
    updated = upsertIngredientInRecipe(updated, { itemId: 'logs', role: 'consumable', quantity: 2 });
    // Mismo item como herramienta sí es un rol distinto
    updated = upsertIngredientInRecipe(updated, { itemId: 'hammer', role: 'tool', quantity: 1 });

    expect(updated.ingredients).toHaveLength(4);
    expect(updated.ingredients.find((i) => i.itemId === 'logs')?.quantity).toBe(6);
  });

  it('exige tiempo de supervivencia al marcar un personaje como muerto y conserva backup completo', () => {
    const alive = {
      id: 'chr_1',
      ownerUid: 'u1',
      ownerName: 'Miguel',
      name: 'Superviviente 1',
      occupation: 'Carpintero',
      status: 'alive' as const,
      survivalTime: '',
      causeOfDeath: '',
      skills: [{ id: 's1', name: 'Carpentry', level: 4 }],
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    expect(() => markSurvivorAsDead(alive, '   ')).toThrow();
    const dead = markSurvivorAsDead(alive, '14 días, 5 horas', 'Mordido');
    expect(dead.status).toBe('dead');
    expect(dead.survivalTime).toBe('14 días, 5 horas');
    expect(dead.causeOfDeath).toBe('Mordido');
    expect(dead.diedAt).toBeTypeOf('number');

    const parsed = parseAndValidateBackup(
      JSON.stringify({
        version: 1,
        items: [],
        recipes: [],
        objectives: [{ id: 'obj_1', title: '1x Forge', targetQty: 1, collectedByItem: {}, manualChecks: [] }],
        skillBooks: [{ id: 'b1', skillName: 'Carpentry', ownedVolumes: [1, 3, 2] }],
        characters: [dead],
      })
    );
    expect(parsed.objectives).toHaveLength(1);
    expect(parsed.skillBooks?.[0].ownedVolumes).toEqual([1, 2, 3]);
    expect(parsed.characters?.[0].status).toBe('dead');
  });
});
