import { getItemMap, getRecipesProducingItem } from './craftGraph';
import type { IngredientRole, Item, Recipe } from '../types/models';

export const GRAPH_NODE_WIDTH = 236;
export const GRAPH_NODE_HEIGHT = 122;
export const GRAPH_COL_GAP = 72;
export const GRAPH_ROW_GAP = 22;
export const GRAPH_PADDING = 28;

export interface VisualGraphNode {
  id: string;
  item: Item;
  activeRecipe: Recipe | null;
  availableRecipes: Recipe[];
  depth: number;
  x: number;
  y: number;
  usedInCount: number;
  hasChildren: boolean;
  isCollapsed: boolean;
}

export interface VisualGraphEdge {
  id: string;
  fromItemId: string;
  toItemId: string;
  recipeId: string;
  ingredientId: string;
  quantity: number;
  role: IngredientRole;
  purposeNote: string;
  isCycleEdge: boolean;
}

export interface VisualGraphResult {
  nodes: VisualGraphNode[];
  edges: VisualGraphEdge[];
  width: number;
  height: number;
}

export interface BuildVisualGraphOptions {
  items: Item[];
  recipes: Recipe[];
  mode: 'branch' | 'network';
  focusItemId?: string | null;
  categoryFilter?: string;
  recipeOverridesByItem?: Record<string, string | 'BASE'>;
  collapsedItemIds?: string[];
}

/**
 * Construye un grafo DAG posicionado por niveles (izquierda = outputs raíz,
 * derecha = ramas de ingredientes/herramientas) sin duplicar nodos compartidos.
 */
export function buildVisualGraph(options: BuildVisualGraphOptions): VisualGraphResult {
  const {
    items,
    recipes,
    mode,
    focusItemId,
    categoryFilter = 'ALL',
    recipeOverridesByItem = {},
    collapsedItemIds = [],
  } = options;
  if (items.length === 0) {
    return { nodes: [], edges: [], width: 640, height: 360 };
  }

  const collapsedSet = new Set(collapsedItemIds);

  const itemMap = getItemMap(items);

  function pickActiveRecipe(itemId: string): { active: Recipe | null; available: Recipe[] } {
    const available = getRecipesProducingItem(recipes, itemId);
    const item = itemMap.get(itemId);
    const override = recipeOverridesByItem[itemId];
    if (override === 'BASE') return { active: null, available };
    if (override) {
      const found = available.find((r) => r.id === override) ?? null;
      return { active: found, available };
    }
    if (item?.isBaseResource || available.length === 0) {
      return { active: null, available };
    }
    return { active: available[0] ?? null, available };
  }

  // Contar en cuántas recetas totales participa cada item como input
  const usedInCountMap = new Map<string, number>();
  for (const rec of recipes) {
    const seenInRec = new Set<string>();
    for (const ing of rec.ingredients) {
      if (!seenInRec.has(ing.itemId)) {
        seenInRec.add(ing.itemId);
        usedInCountMap.set(ing.itemId, (usedInCountMap.get(ing.itemId) ?? 0) + 1);
      }
    }
  }

  const includedItemIds = new Set<string>();
  const edges: VisualGraphEdge[] = [];
  const depthMap = new Map<string, number>();
  const parentsMap = new Map<string, string[]>();

  function addParentRef(childId: string, parentId: string) {
    const list = parentsMap.get(childId) ?? [];
    if (!list.includes(parentId)) list.push(parentId);
    parentsMap.set(childId, list);
  }

  if (mode === 'branch' && focusItemId && itemMap.has(focusItemId)) {
    const queue: Array<{ itemId: string; depth: number; ancestors: Set<string> }> = [
      { itemId: focusItemId, depth: 0, ancestors: new Set([focusItemId]) },
    ];
    includedItemIds.add(focusItemId);
    depthMap.set(focusItemId, 0);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const { active } = pickActiveRecipe(current.itemId);
      if (!active || collapsedSet.has(current.itemId)) continue;

      for (const ing of active.ingredients) {
        if (!itemMap.has(ing.itemId)) continue;
        const isCycle = current.ancestors.has(ing.itemId);
        const edgeId = `${active.id}__${current.itemId}__${ing.id}`;
        if (!edges.some((e) => e.id === edgeId)) {
          edges.push({
            id: edgeId,
            fromItemId: current.itemId,
            toItemId: ing.itemId,
            recipeId: active.id,
            ingredientId: ing.id,
            quantity: ing.quantity,
            role: ing.role,
            purposeNote: ing.purposeNote,
            isCycleEdge: isCycle,
          });
        }
        if (isCycle) continue;

        addParentRef(ing.itemId, current.itemId);
        const nextDepth = current.depth + 1;
        const prevDepth = depthMap.get(ing.itemId) ?? -1;
        if (nextDepth > prevDepth) {
          depthMap.set(ing.itemId, nextDepth);
        }

        if (!includedItemIds.has(ing.itemId) || nextDepth > prevDepth) {
          includedItemIds.add(ing.itemId);
          const nextAnc = new Set(current.ancestors);
          nextAnc.add(ing.itemId);
          queue.push({ itemId: ing.itemId, depth: nextDepth, ancestors: nextAnc });
        }
      }
    }
  } else {
    // Modo 'network': muestra todos los nodos conectados (o todos los existentes si aún no hay conexiones)
    const connectedIds = new Set<string>();
    const normalizedCatFilter = categoryFilter.trim().toLowerCase();
    for (const rec of recipes) {
      if (
        categoryFilter !== 'ALL' &&
        (rec.category || 'Crafting').trim().toLowerCase() !== normalizedCatFilter
      ) {
        continue;
      }
      for (const out of rec.outputs) {
        if (itemMap.has(out.itemId)) connectedIds.add(out.itemId);
      }
      for (const ing of rec.ingredients) {
        if (itemMap.has(ing.itemId)) connectedIds.add(ing.itemId);
      }
    }

    const targets =
      connectedIds.size > 0
        ? Array.from(connectedIds)
        : categoryFilter === 'ALL'
        ? items.map((i) => i.id)
        : [];
    for (const id of targets) {
      includedItemIds.add(id);
      depthMap.set(id, 0);
    }

    // Construir aristas de las recetas activas de cada nodo (respetando nodos colapsados)
    for (const id of targets) {
      if (collapsedSet.has(id)) continue;
      const { active } = pickActiveRecipe(id);
      if (!active) continue;
      for (const ing of active.ingredients) {
        if (!itemMap.has(ing.itemId)) continue;
        const isCycle = ing.itemId === id;
        const edgeId = `${active.id}__${id}__${ing.id}`;
        edges.push({
          id: edgeId,
          fromItemId: id,
          toItemId: ing.itemId,
          recipeId: active.id,
          ingredientId: ing.id,
          quantity: ing.quantity,
          role: ing.role,
          purposeNote: ing.purposeNote,
          isCycleEdge: isCycle,
        });
        if (!isCycle) {
          addParentRef(ing.itemId, id);
        }
      }
    }

    // Relajación topológica acotada (segura ante ciclos)
    const maxIters = Math.max(1, targets.length);
    for (let iter = 0; iter < maxIters; iter += 1) {
      let changed = false;
      for (const edge of edges) {
        if (edge.isCycleEdge) continue;
        const dFrom = depthMap.get(edge.fromItemId) ?? 0;
        const dTo = depthMap.get(edge.toItemId) ?? 0;
        if (dTo < dFrom + 1 && dFrom + 1 <= targets.length) {
          depthMap.set(edge.toItemId, dFrom + 1);
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  // Agrupar nodos por columna (depth) y ordenar por baricentro de padres para reducir cruces
  const columns = new Map<number, string[]>();
  for (const id of includedItemIds) {
    const d = depthMap.get(id) ?? 0;
    const list = columns.get(d) ?? [];
    list.push(id);
    columns.set(d, list);
  }

  const sortedDepths = Array.from(columns.keys()).sort((a, b) => a - b);
  const rowIndexMap = new Map<string, number>();

  for (const d of sortedDepths) {
    const colIds = columns.get(d)!;
    colIds.sort((a, b) => {
      const pa = parentsMap.get(a) ?? [];
      const pb = parentsMap.get(b) ?? [];
      const avgA =
        pa.length > 0
          ? pa.reduce((acc, p) => acc + (rowIndexMap.get(p) ?? 0), 0) / pa.length
          : Number.MAX_SAFE_INTEGER;
      const avgB =
        pb.length > 0
          ? pb.reduce((acc, p) => acc + (rowIndexMap.get(p) ?? 0), 0) / pb.length
          : Number.MAX_SAFE_INTEGER;
      if (avgA !== avgB) return avgA - avgB;
      const nameA = itemMap.get(a)?.name ?? '';
      const nameB = itemMap.get(b)?.name ?? '';
      return nameA.localeCompare(nameB, 'es');
    });
    colIds.forEach((id, idx) => rowIndexMap.set(id, idx));
  }

  const nodes: VisualGraphNode[] = [];
  let maxX = 0;
  let maxY = 0;
  const maxColSize = Math.max(1, ...sortedDepths.map((d) => columns.get(d)!.length));
  const maxColHeight =
    maxColSize * GRAPH_NODE_HEIGHT + Math.max(0, maxColSize - 1) * GRAPH_ROW_GAP;

  for (const d of sortedDepths) {
    const colIds = columns.get(d)!;
    const colHeight =
      colIds.length * GRAPH_NODE_HEIGHT + Math.max(0, colIds.length - 1) * GRAPH_ROW_GAP;
    const offsetY = Math.max(0, Math.round((maxColHeight - colHeight) / 2));

    colIds.forEach((id, rowIdx) => {
      const item = itemMap.get(id)!;
      const { active, available } = pickActiveRecipe(id);
      const hasChildren = Boolean(active && active.ingredients.length > 0);
      const isCollapsed = hasChildren && collapsedSet.has(id);
      const x = GRAPH_PADDING + d * (GRAPH_NODE_WIDTH + GRAPH_COL_GAP);
      const y = GRAPH_PADDING + offsetY + rowIdx * (GRAPH_NODE_HEIGHT + GRAPH_ROW_GAP);
      maxX = Math.max(maxX, x + GRAPH_NODE_WIDTH + GRAPH_PADDING);
      maxY = Math.max(maxY, y + GRAPH_NODE_HEIGHT + GRAPH_PADDING);

      nodes.push({
        id,
        item,
        activeRecipe: active,
        availableRecipes: available,
        depth: d,
        x,
        y,
        usedInCount: usedInCountMap.get(id) ?? 0,
        hasChildren,
        isCollapsed,
      });
    });
  }

  return {
    nodes,
    edges,
    width: Math.max(760, maxX),
    height: Math.max(460, maxY),
  };
}
