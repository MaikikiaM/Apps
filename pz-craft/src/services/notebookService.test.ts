import { describe, expect, it, beforeEach } from 'vitest';
import {
  createLocalNotebookState,
  loadLocalNotebooks,
  saveLocalNotebooks,
} from './notebookService';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('multi-local notebook library', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: Storage }).localStorage = createMemoryStorage();
  });

  it('crea un cuaderno local inicial por defecto y guarda múltiples locales', () => {
    const initial = loadLocalNotebooks();
    expect(initial).toHaveLength(1);
    expect(initial[0].meta.name).toBe('Local 1');

    const second = createLocalNotebookState('Local 2');
    saveLocalNotebooks([...initial, second]);

    const reloaded = loadLocalNotebooks();
    expect(reloaded).toHaveLength(2);
    expect(reloaded.map((n) => n.meta.name)).toEqual(['Local 1', 'Local 2']);
  });

  it('migra automáticamente datos previos de v1 sin perder nada', () => {
    localStorage.setItem(
      'pz_craft_local_notebook_v1',
      JSON.stringify({
        meta: { id: 'local-default', name: 'Mi Partida', mode: 'local', createdAt: 1, updatedAt: 1 },
        items: [{ id: 'itm_1', name: 'Clavo', normalizedName: 'clavo', category: 'Otro', isBaseResource: true, inputUses: [], notes: '', createdAt: 1, updatedAt: 1 }],
        recipes: [],
      })
    );

    const migrated = loadLocalNotebooks();
    expect(migrated).toHaveLength(1);
    expect(migrated[0].meta.name).toBe('Mi Partida');
    expect(migrated[0].items).toHaveLength(1);
  });
});
