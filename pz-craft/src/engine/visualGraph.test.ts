import { describe, expect, it } from 'vitest';
import { normalizeName } from './craftGraph';
import { buildVisualGraph } from './visualGraph';
import type { Item, Recipe } from '../types/models';

function item(id: string, name: string, isBaseResource = false): Item {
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

describe('buildVisualGraph', () => {
  it('posiciona ramas desde raíz y reutiliza nodos compartidos sin duplicarlos', () => {
    const forge = item('forge', 'Primitive Forge');
    const bucket = item('bucket', 'Bucket of Clay');
    const anvil = item('anvil', 'Stone Anvil');
    const clay = item('clay', 'Clay', true);
    const stone = item('stone', 'Stone', true);

    const rForge: Recipe = {
      id: 'r_forge',
      title: 'Primitive Forge',
      category: 'Building',
      outputs: [{ itemId: 'forge', quantity: 1, isPrimary: true }],
      outputPurpose: 'Fundir metales básicos',
      outputTags: ['Construcción'],
      ingredients: [
        { id: '1', role: 'consumable', itemId: 'bucket', alternativeItemIds: [], quantity: 1, purposeNote: 'Crisol' },
        { id: '2', role: 'consumable', itemId: 'anvil', alternativeItemIds: [], quantity: 1, purposeNote: 'Base' },
        { id: '3', role: 'consumable', itemId: 'stone', alternativeItemIds: [], quantity: 8, purposeNote: 'Estructura' },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const rBucket: Recipe = {
      id: 'r_bucket',
      title: 'Bucket of Clay',
      category: 'Crafting',
      outputs: [{ itemId: 'bucket', quantity: 1, isPrimary: true }],
      outputPurpose: 'Contenedor de arcilla',
      outputTags: [],
      ingredients: [
        { id: '4', role: 'consumable', itemId: 'clay', alternativeItemIds: [], quantity: 4, purposeNote: '' },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const rAnvil: Recipe = {
      id: 'r_anvil',
      title: 'Stone Anvil',
      category: 'Crafting',
      outputs: [{ itemId: 'anvil', quantity: 1, isPrimary: true }],
      outputPurpose: 'Yunque básico',
      outputTags: [],
      ingredients: [
        { id: '5', role: 'consumable', itemId: 'stone', alternativeItemIds: [], quantity: 2, purposeNote: '' },
      ],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const graph = buildVisualGraph({
      items: [forge, bucket, anvil, clay, stone],
      recipes: [rForge, rBucket, rAnvil],
      mode: 'branch',
      focusItemId: 'forge',
    });

    // 5 nodos únicos (stone aparece una sola vez aunque lo pidan forge y anvil)
    expect(graph.nodes).toHaveLength(5);
    expect(graph.edges).toHaveLength(5);

    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
    const forgeNode = nodeById.get('forge')!;
    const bucketNode = nodeById.get('bucket')!;
    const anvilNode = nodeById.get('anvil')!;
    // El nodo raíz en columna 0 (1 nodo) queda centrado verticalmente frente a columnas de 2 nodos
    expect(forgeNode.y).toBeGreaterThan(Math.min(bucketNode.y, anvilNode.y));
    expect(forgeNode.y).toBeLessThan(Math.max(bucketNode.y, anvilNode.y));

    const depthById = new Map(graph.nodes.map((n) => [n.id, n.depth]));
    expect(depthById.get('forge')).toBe(0);
    expect(depthById.get('bucket')).toBe(1);
    expect(depthById.get('anvil')).toBe(1);
    expect(depthById.get('clay')).toBe(2);
    // Stone es usado tanto en depth 0->1 (forge) como 1->2 (anvil): debe colocarse en depth 2
    expect(depthById.get('stone')).toBe(2);
  });

  it('muestra la red completa y tolera ciclos sin colgarse', () => {
    const a = item('a', 'Item A');
    const b = item('b', 'Item B');
    const rA: Recipe = {
      id: 'rA',
      title: 'A',
      category: 'Crafting',
      outputs: [{ itemId: 'a', quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [{ id: '1', role: 'consumable', itemId: 'b', alternativeItemIds: [], quantity: 1, purposeNote: '' }],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };
    const rB: Recipe = {
      id: 'rB',
      title: 'B',
      category: 'Building',
      outputs: [{ itemId: 'b', quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [{ id: '2', role: 'consumable', itemId: 'a', alternativeItemIds: [], quantity: 1, purposeNote: '' }],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const net = buildVisualGraph({
      items: [a, b],
      recipes: [rA, rB],
      mode: 'network',
    });

    expect(net.nodes).toHaveLength(2);
    expect(net.edges).toHaveLength(2);
  });

  it('oculta sub-ramas cuando un nodo está colapsado', () => {
    const forge = item('forge', 'Primitive Forge');
    const bucket = item('bucket', 'Bucket of Clay');
    const clay = item('clay', 'Clay', true);

    const rForge: Recipe = {
      id: 'rForge',
      title: 'Primitive Forge',
      category: 'Building',
      outputs: [{ itemId: 'forge', quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [{ id: '1', role: 'consumable', itemId: 'bucket', alternativeItemIds: [], quantity: 1, purposeNote: '' }],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };
    const rBucket: Recipe = {
      id: 'rBucket',
      title: 'Bucket of Clay',
      category: 'Crafting',
      outputs: [{ itemId: 'bucket', quantity: 1, isPrimary: true }],
      outputPurpose: '',
      outputTags: [],
      ingredients: [{ id: '2', role: 'consumable', itemId: 'clay', alternativeItemIds: [], quantity: 3, purposeNote: '' }],
      station: '',
      skillRequirement: '',
      magazineOrBook: '',
      notes: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const collapsed = buildVisualGraph({
      items: [forge, bucket, clay],
      recipes: [rForge, rBucket],
      mode: 'branch',
      focusItemId: 'forge',
      collapsedItemIds: ['bucket'],
    });

    expect(collapsed.nodes.map((n) => n.id)).toEqual(['forge', 'bucket']);
    const bucketNode = collapsed.nodes.find((n) => n.id === 'bucket')!;
    expect(bucketNode.hasChildren).toBe(true);
    expect(bucketNode.isCollapsed).toBe(true);
  });
});
