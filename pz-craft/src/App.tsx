import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
  Cloud,
  GitBranch,
  HardDrive,
  Network,
  Package,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { BranchCanvasView } from './components/BranchCanvasView';
import { ChangelogModal } from './components/ChangelogModal';
import { CoopBackupView } from './components/CoopBackupView';
import { CraftTreeView } from './components/CraftTreeView';
import { ItemDetailPanel } from './components/ItemDetailPanel';
import { ItemEditorModal } from './components/ItemEditorModal';
import { RecipeEditorModal } from './components/RecipeEditorModal';
import {
  UnifiedItemCreatorModal,
  type CreateItemWithIngredientsPayload,
} from './components/UnifiedItemCreatorModal';
import {
  computeCascadeItemDeletion,
  createId,
  disconnectIngredientFromRecipe,
  getItemMap,
  getPrimaryOutput,
  getRecipesProducingItem,
  normalizeName,
  upsertIngredientInRecipe,
} from './engine/craftGraph';
import { getFirebaseServices, isFirebaseConfigured } from './services/firebaseClient';
import {
  createCloudNotebook,
  createLocalNotebookState,
  deleteCloudItem,
  deleteCloudRecipe,
  importBackupToCloudNotebook,
  joinCloudNotebookByCode,
  loadLocalNotebooks,
  saveCloudItem,
  saveCloudRecipe,
  saveLocalNotebooks,
  subscribeCloudNotebookContent,
  subscribeUserCloudNotebooks,
  type LocalNotebookState,
} from './services/notebookService';
import type { IngredientRole, Item, NotebookExport, NotebookMeta, Recipe } from './types/models';

const ACTIVE_NOTEBOOK_PREF_KEY = 'pz_craft_active_notebook_pref_v2';

interface NotebookPref {
  mode: 'local' | 'cloud';
  id: string;
}

type MainTab = 'branches' | 'recipes' | 'items' | 'coop';
type ItemFilter = 'all' | 'craftable' | 'missing_recipe' | 'base';

function readNotebookPref(): NotebookPref | null {
  try {
    const raw = localStorage.getItem(ACTIVE_NOTEBOOK_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NotebookPref>;
      if ((parsed.mode === 'local' || parsed.mode === 'cloud') && typeof parsed.id === 'string') {
        return { mode: parsed.mode, id: parsed.id };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeNotebookPref(pref: NotebookPref): void {
  try {
    localStorage.setItem(ACTIVE_NOTEBOOK_PREF_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage errors
  }
}

export function App() {
  const firebaseReady = isFirebaseConfigured();
  const initialJoinCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('join')?.trim().toUpperCase() || '';
  }, []);

  const [activeTab, setActiveTab] = useState<MainTab>(initialJoinCode ? 'coop' : 'branches');
  const [user, setUser] = useState<User | null>(null);

  // Local notebooks library
  const [localNotebooks, setLocalNotebooks] = useState<LocalNotebookState[]>(() =>
    loadLocalNotebooks()
  );
  const [activeLocalId, setActiveLocalId] = useState<string>(() => {
    const pref = readNotebookPref();
    if (pref?.mode === 'local') return pref.id;
    return loadLocalNotebooks()[0]?.meta.id ?? 'local-1';
  });

  // Cloud state
  const [cloudNotebooks, setCloudNotebooks] = useState<NotebookMeta[]>([]);
  const [activeCloudNotebookId, setActiveCloudNotebookId] = useState<string | null>(() => {
    const pref = readNotebookPref();
    return pref?.mode === 'cloud' ? pref.id : null;
  });
  const [cloudItems, setCloudItems] = useState<Item[]>([]);
  const [cloudRecipes, setCloudRecipes] = useState<Recipe[]>([]);
  const [syncError, setSyncError] = useState('');

  function selectLocalNotebook(localId: string) {
    writeNotebookPref({ mode: 'local', id: localId });
    setActiveLocalId(localId);
    setActiveCloudNotebookId(null);
    setSelectedItemId(null);
    setSelectedRecipeId(null);
  }

  function selectCloudNotebook(cloudId: string) {
    writeNotebookPref({ mode: 'cloud', id: cloudId });
    setActiveCloudNotebookId(cloudId);
    setSelectedItemId(null);
    setSelectedRecipeId(null);
  }

  function handleCreateLocalNotebook(name: string) {
    const created = createLocalNotebookState(name);
    setLocalNotebooks((prev) => [...prev, created]);
    selectLocalNotebook(created.meta.id);
  }

  function handleRenameLocalNotebook(localId: string, newName: string) {
    setLocalNotebooks((prev) =>
      prev.map((nb) =>
        nb.meta.id === localId
          ? { ...nb, meta: { ...nb.meta, name: newName, updatedAt: Date.now() } }
          : nb
      )
    );
  }

  function handleDeleteLocalNotebook(localId: string) {
    setLocalNotebooks((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((nb) => nb.meta.id !== localId);
      if (activeLocalId === localId && next[0]) {
        selectLocalNotebook(next[0].meta.id);
      }
      return next;
    });
  }

  // Selection & search
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [recipeQuery, setRecipeQuery] = useState('');
  const [recipeCategoryFilter, setRecipeCategoryFilter] = useState('ALL');
  const [ingredientFilterItemId, setIngredientFilterItemId] = useState('');
  const [itemQuery, setItemQuery] = useState('');
  const [itemFilter, setItemFilter] = useState<ItemFilter>('all');

  // Modals & canvas focus sync
  const [unifiedCreatorOpen, setUnifiedCreatorOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [requestedCanvasFocus, setRequestedCanvasFocus] = useState<{
    itemId: string;
    seq: number;
  } | null>(null);
  const [itemModalState, setItemModalState] = useState<{ open: boolean; editing?: Item }>({
    open: false,
  });
  const [recipeModalState, setRecipeModalState] = useState<{
    open: boolean;
    editing?: Recipe;
    initialOutputItemId?: string;
  }>({ open: false });

  // Persist local notebooks library automatically
  useEffect(() => {
    saveLocalNotebooks(localNotebooks);
  }, [localNotebooks]);

  // Listen to Firebase Auth
  useEffect(() => {
    const services = getFirebaseServices();
    if (!services) return;
    return onAuthStateChanged(services.auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setCloudNotebooks([]);
        setActiveCloudNotebookId(null);
      }
    });
  }, []);

  // Listen to user's cloud notebooks
  useEffect(() => {
    if (!user) return;
    return subscribeUserCloudNotebooks(
      user.uid,
      (list) => {
        setCloudNotebooks(list);
        setSyncError('');
        const pref = readNotebookPref();
        setActiveCloudNotebookId((prev) => {
          if (pref?.mode === 'local') return null;
          if (prev && list.some((n) => n.id === prev)) return prev;
          if (pref?.mode === 'cloud' && list.some((n) => n.id === pref.id)) return pref.id;
          const fallback = list[0]?.id ?? null;
          if (fallback) writeNotebookPref({ mode: 'cloud', id: fallback });
          return fallback;
        });
      },
      (err) => setSyncError(err.message)
    );
  }, [user]);

  // Listen to active cloud notebook content
  useEffect(() => {
    if (!user || !activeCloudNotebookId) {
      setCloudItems([]);
      setCloudRecipes([]);
      return;
    }
    return subscribeCloudNotebookContent(
      activeCloudNotebookId,
      (items) => setCloudItems(items),
      (recipes) => setCloudRecipes(recipes),
      (err) => setSyncError(err.message)
    );
  }, [user, activeCloudNotebookId]);

  const activeLocalNotebook = useMemo(
    () => localNotebooks.find((n) => n.meta.id === activeLocalId) ?? localNotebooks[0],
    [localNotebooks, activeLocalId]
  );

  const activeCloudNotebook = useMemo(
    () => cloudNotebooks.find((n) => n.id === activeCloudNotebookId) ?? null,
    [cloudNotebooks, activeCloudNotebookId]
  );

  const activeNotebook: NotebookMeta = activeCloudNotebook ?? activeLocalNotebook.meta;
  const isCloudMode = activeNotebook.mode === 'cloud' && Boolean(user);

  const items = isCloudMode ? cloudItems : activeLocalNotebook.items;
  const recipes = isCloudMode ? cloudRecipes : activeLocalNotebook.recipes;

  const itemsRef = useRef<Item[]>(items);
  itemsRef.current = items;
  const recipesRef = useRef<Recipe[]>(recipes);
  recipesRef.current = recipes;

  // Cola secuencial para evitar condiciones de carrera al pulsar Enter varias veces seguidas
  const writeQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = writeQueueRef.current.then(task, task);
    writeQueueRef.current = next.catch(() => undefined);
    return next;
  }

  const itemMap = useMemo(() => getItemMap(items), [items]);

  // Keep selected recipe/item valid
  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) ?? recipes[0] ?? null,
    [recipes, selectedRecipeId]
  );
  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? items[0] ?? null,
    [items, selectedItemId]
  );

  // Filtered recipes
  const filteredRecipes = useMemo(() => {
    const q = normalizeName(recipeQuery);
    return recipes.filter((rec) => {
      if (
        recipeCategoryFilter !== 'ALL' &&
        normalizeName(rec.category || 'Crafting') !== normalizeName(recipeCategoryFilter)
      ) {
        return false;
      }
      if (ingredientFilterItemId) {
        const usesFilterItem = rec.ingredients.some(
          (ing) =>
            ing.itemId === ingredientFilterItemId ||
            ing.alternativeItemIds.includes(ingredientFilterItemId)
        );
        if (!usesFilterItem) return false;
      }
      if (!q) return true;

      const outNames = rec.outputs
        .map((o) => itemMap.get(o.itemId)?.name ?? '')
        .join(' ');
      const ingText = rec.ingredients
        .map((ing) => `${itemMap.get(ing.itemId)?.name ?? ''} ${ing.purposeNote}`)
        .join(' ');

      const haystack = normalizeName(
        `${rec.title} ${rec.category || ''} ${outNames} ${rec.outputPurpose} ${rec.outputTags.join(' ')} ${ingText} ${rec.station} ${rec.skillRequirement}`
      );
      return haystack.includes(q);
    });
  }, [recipes, recipeQuery, recipeCategoryFilter, ingredientFilterItemId, itemMap]);

  // Filtered items
  const filteredItems = useMemo(() => {
    const q = normalizeName(itemQuery);
    return items.filter((item) => {
      const producedCount = getRecipesProducingItem(recipes, item.id).length;
      if (itemFilter === 'craftable' && producedCount === 0) return false;
      if (itemFilter === 'missing_recipe' && (producedCount > 0 || item.isBaseResource)) return false;
      if (itemFilter === 'base' && !item.isBaseResource) return false;

      if (!q) return true;
      const haystack = normalizeName(
        `${item.name} ${item.category} ${item.inputUses.join(' ')} ${item.notes}`
      );
      return haystack.includes(q);
    });
  }, [items, recipes, itemQuery, itemFilter]);

  function updateActiveLocal(updater: (current: LocalNotebookState) => LocalNotebookState) {
    const targetId = activeLocalNotebook.meta.id;
    setLocalNotebooks((prev) =>
      prev.map((nb) => (nb.meta.id === targetId ? updater(nb) : nb))
    );
  }

  // CRUD actions unified for Local and Cloud
  async function handleSaveItem(item: Item): Promise<void> {
    const withAuthor: Item = {
      ...item,
      createdBy: item.createdBy ?? user?.uid,
    };

    itemsRef.current = (() => {
      const exists = itemsRef.current.some((i) => i.id === withAuthor.id);
      return exists
        ? itemsRef.current.map((i) => (i.id === withAuthor.id ? withAuthor : i))
        : [...itemsRef.current, withAuthor].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    })();

    if (isCloudMode) {
      setCloudItems(itemsRef.current);
      await saveCloudItem(activeNotebook.id, withAuthor);
    } else {
      updateActiveLocal((prev) => ({
        ...prev,
        meta: { ...prev.meta, updatedAt: Date.now() },
        items: itemsRef.current,
      }));
    }
    setSelectedItemId(withAuthor.id);
  }

  async function handleQuickCreateItem(rawName: string): Promise<Item> {
    const norm = normalizeName(rawName);
    const existing = itemsRef.current.find((i) => i.normalizedName === norm);
    if (existing) return existing;

    const now = Date.now();
    const newItem: Item = {
      id: createId('itm'),
      name: rawName.trim(),
      normalizedName: norm,
      category: 'Otro',
      isBaseResource: false,
      inputUses: [],
      notes: '',
      createdBy: user?.uid,
      createdAt: now,
      updatedAt: now,
    };
    await handleSaveItem(newItem);
    return newItem;
  }

  async function handleDeleteItem(itemId: string): Promise<void> {
    itemsRef.current = itemsRef.current.filter((i) => i.id !== itemId);
    if (isCloudMode) {
      setCloudItems(itemsRef.current);
      await deleteCloudItem(activeNotebook.id, itemId);
    } else {
      updateActiveLocal((prev) => ({
        ...prev,
        meta: { ...prev.meta, updatedAt: Date.now() },
        items: prev.items.filter((i) => i.id !== itemId),
      }));
    }
    if (selectedItemId === itemId) setSelectedItemId(null);
  }

  async function handleSaveRecipe(recipe: Recipe): Promise<void> {
    const withAuthor: Recipe = {
      ...recipe,
      createdBy: recipe.createdBy ?? user?.uid,
    };

    recipesRef.current = (() => {
      const exists = recipesRef.current.some((r) => r.id === withAuthor.id);
      return exists
        ? recipesRef.current.map((r) => (r.id === withAuthor.id ? withAuthor : r))
        : [withAuthor, ...recipesRef.current];
    })();

    if (isCloudMode) {
      setCloudRecipes(recipesRef.current);
      await saveCloudRecipe(activeNotebook.id, withAuthor);
    } else {
      updateActiveLocal((prev) => ({
        ...prev,
        meta: { ...prev.meta, updatedAt: Date.now() },
        recipes: recipesRef.current,
      }));
    }
    setSelectedRecipeId(withAuthor.id);
  }

  async function upsertRecipeForBranch(params: {
    parentItemId: string;
    parentCategory: string;
    ingredientItemId: string;
    quantity: number;
    role: IngredientRole;
    purposeNote: string;
  }) {
    const parentItem = itemsRef.current.find((i) => i.id === params.parentItemId);
    if (parentItem && parentItem.isBaseResource) {
      await handleSaveItem({
        ...parentItem,
        isBaseResource: false,
        updatedAt: Date.now(),
      });
    }

    const existingRec = getRecipesProducingItem(recipesRef.current, params.parentItemId)[0];
    const now = Date.now();

    if (existingRec) {
      const updated = upsertIngredientInRecipe(existingRec, {
        itemId: params.ingredientItemId,
        role: params.role,
        quantity: params.quantity,
        purposeNote: params.purposeNote,
      });
      await handleSaveRecipe(updated);
    } else {
      await handleSaveRecipe({
        id: createId('rec'),
        title: parentItem?.name || 'Nueva receta',
        category: params.parentCategory || 'Crafting',
        outputs: [{ itemId: params.parentItemId, quantity: 1, isPrimary: true }],
        outputPurpose: '',
        outputTags: [],
        ingredients: [
          {
            id: createId('ing'),
            role: params.role,
            itemId: params.ingredientItemId,
            alternativeItemIds: [],
            quantity: Math.max(1, Math.floor(params.quantity) || 1),
            purposeNote: params.purposeNote,
          },
        ],
        station: '',
        skillRequirement: '',
        magazineOrBook: '',
        notes: '',
        createdBy: user?.uid,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  async function handleCreateRootNode(params: {
    name: string;
    category: string;
    outputPurpose: string;
  }): Promise<string> {
    return enqueueWrite(async () => {
      const rootItem = await handleQuickCreateItem(params.name);
      const existingRec = getRecipesProducingItem(recipesRef.current, rootItem.id)[0];
      const now = Date.now();
      if (!existingRec) {
        await handleSaveRecipe({
          id: createId('rec'),
          title: rootItem.name,
          category: params.category || 'Crafting',
          outputs: [{ itemId: rootItem.id, quantity: 1, isPrimary: true }],
          outputPurpose: params.outputPurpose,
          outputTags: [],
          ingredients: [],
          station: '',
          skillRequirement: '',
          magazineOrBook: '',
          notes: '',
          createdBy: user?.uid,
          createdAt: now,
          updatedAt: now,
        });
      }
      return rootItem.id;
    });
  }

  async function handleCreateItemWithIngredients(
    payload: CreateItemWithIngredientsPayload
  ): Promise<void> {
    await enqueueWrite(async () => {
      const now = Date.now();
      const existingMain = itemsRef.current.find(
        (i) => i.normalizedName === normalizeName(payload.name)
      );
      const mainItem: Item = existingMain
        ? {
            ...existingMain,
            isBaseResource:
              payload.ingredients.length > 0 ? false : existingMain.isBaseResource,
            inputUses: Array.from(new Set([...existingMain.inputUses, ...payload.inputUses])),
            updatedAt: now,
          }
        : {
            id: createId('itm'),
            name: payload.name,
            normalizedName: normalizeName(payload.name),
            category: 'Otro',
            isBaseResource: payload.ingredients.length === 0 ? payload.isBaseResource : false,
            inputUses: payload.inputUses,
            notes: '',
            createdBy: user?.uid,
            createdAt: now,
            updatedAt: now,
          };

      await handleSaveItem(mainItem);

      if (payload.ingredients.length > 0 || !payload.isBaseResource) {
        let targetRecipe = getRecipesProducingItem(recipesRef.current, mainItem.id)[0];
        if (!targetRecipe) {
          targetRecipe = {
            id: createId('rec'),
            title: mainItem.name,
            category: payload.category || 'Crafting',
            outputs: [{ itemId: mainItem.id, quantity: 1, isPrimary: true }],
            outputPurpose: payload.outputPurpose,
            outputTags: [],
            ingredients: [],
            station: '',
            skillRequirement: '',
            magazineOrBook: '',
            notes: '',
            createdBy: user?.uid,
            createdAt: now,
            updatedAt: now,
          };
        } else {
          targetRecipe = {
            ...targetRecipe,
            category: payload.category || targetRecipe.category,
            outputPurpose: payload.outputPurpose || targetRecipe.outputPurpose,
          };
        }

        for (const row of payload.ingredients) {
          const child = row.existingItemId
            ? itemsRef.current.find((i) => i.id === row.existingItemId) ??
              (await handleQuickCreateItem(row.name))
            : await handleQuickCreateItem(row.name);

          if (child.id === mainItem.id) continue;
          targetRecipe = upsertIngredientInRecipe(targetRecipe, {
            itemId: child.id,
            role: row.role,
            quantity: row.quantity,
            purposeNote: row.purposeNote,
          });
        }

        await handleSaveRecipe(targetRecipe);
      }

      setSelectedItemId(mainItem.id);
      setRequestedCanvasFocus({ itemId: mainItem.id, seq: Date.now() });
      setActiveTab('branches');
    });
  }

  async function handleAddIngredientBranch(params: {
    parentItemId: string;
    parentCategory: string;
    ingredientName: string;
    existingIngredientItemId?: string;
    quantity: number;
    role: IngredientRole;
    purposeNote: string;
  }): Promise<string> {
    return enqueueWrite(async () => {
      const childItem = params.existingIngredientItemId
        ? itemsRef.current.find((i) => i.id === params.existingIngredientItemId) ??
          (await handleQuickCreateItem(params.ingredientName))
        : await handleQuickCreateItem(params.ingredientName);

      if (childItem.id === params.parentItemId) {
        throw new Error('Un objeto no puede ser ingrediente directo de sí mismo.');
      }

      await upsertRecipeForBranch({
        parentItemId: params.parentItemId,
        parentCategory: params.parentCategory,
        ingredientItemId: childItem.id,
        quantity: params.quantity,
        role: params.role,
        purposeNote: params.purposeNote,
      });

      return childItem.id;
    });
  }

  async function handleAddMultipleIngredients(params: {
    parentItemId: string;
    parentCategory: string;
    entries: Array<{ name: string; quantity: number; role: IngredientRole }>;
  }): Promise<void> {
    await enqueueWrite(async () => {
      for (const entry of params.entries) {
        const child = await handleQuickCreateItem(entry.name);
        if (child.id === params.parentItemId) continue;
        await upsertRecipeForBranch({
          parentItemId: params.parentItemId,
          parentCategory: params.parentCategory,
          ingredientItemId: child.id,
          quantity: entry.quantity,
          role: entry.role,
          purposeNote: '',
        });
      }
    });
  }

  async function handleUpdateRecipeIngredient(params: {
    recipeId: string;
    ingredientId: string;
    quantity?: number;
    role?: IngredientRole;
  }): Promise<void> {
    await enqueueWrite(async () => {
      const target = recipesRef.current.find((r) => r.id === params.recipeId);
      if (!target) return;
      const updated: Recipe = {
        ...target,
        ingredients: target.ingredients.map((ing) =>
          ing.id === params.ingredientId
            ? {
                ...ing,
                quantity: params.quantity !== undefined ? Math.max(1, params.quantity) : ing.quantity,
                role: params.role ?? ing.role,
              }
            : ing
        ),
        updatedAt: Date.now(),
      };
      await handleSaveRecipe(updated);
    });
  }

  async function handleUpdateNodeRecipeMeta(params: {
    itemId: string;
    category: string;
    outputPurpose: string;
  }): Promise<void> {
    await enqueueWrite(async () => {
      const existingRec = getRecipesProducingItem(recipesRef.current, params.itemId)[0];
      const item = itemsRef.current.find((i) => i.id === params.itemId);
      const now = Date.now();
      if (existingRec) {
        await handleSaveRecipe({
          ...existingRec,
          category: params.category || existingRec.category,
          outputPurpose: params.outputPurpose.trim(),
          updatedAt: now,
        });
      } else if (item) {
        await handleSaveRecipe({
          id: createId('rec'),
          title: item.name,
          category: params.category || 'Crafting',
          outputs: [{ itemId: item.id, quantity: 1, isPrimary: true }],
          outputPurpose: params.outputPurpose.trim(),
          outputTags: [],
          ingredients: [],
          station: '',
          skillRequirement: '',
          magazineOrBook: '',
          notes: '',
          createdBy: user?.uid,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
  }

  async function handleConnectItemToTarget(params: {
    sourceItemId: string;
    targetParentItemId: string;
    targetCategory: string;
    quantity: number;
    role: IngredientRole;
    purposeNote: string;
  }): Promise<void> {
    await enqueueWrite(async () => {
      if (params.sourceItemId === params.targetParentItemId) {
        throw new Error('No puedes conectar un nodo consigo mismo.');
      }
      await upsertRecipeForBranch({
        parentItemId: params.targetParentItemId,
        parentCategory: params.targetCategory,
        ingredientItemId: params.sourceItemId,
        quantity: params.quantity,
        role: params.role,
        purposeNote: params.purposeNote,
      });
    });
  }

  async function handleDeleteRecipe(recipeId: string): Promise<void> {
    recipesRef.current = recipesRef.current.filter((r) => r.id !== recipeId);
    if (isCloudMode) {
      setCloudRecipes(recipesRef.current);
      await deleteCloudRecipe(activeNotebook.id, recipeId);
    } else {
      updateActiveLocal((prev) => ({
        ...prev,
        meta: { ...prev.meta, updatedAt: Date.now() },
        recipes: prev.recipes.filter((r) => r.id !== recipeId),
      }));
    }
    if (selectedRecipeId === recipeId) setSelectedRecipeId(null);
  }

  async function handleDisconnectBranch(recipeId: string, ingredientId: string): Promise<void> {
    const target = recipesRef.current.find((r) => r.id === recipeId);
    if (!target) return;
    const updated = disconnectIngredientFromRecipe(target, { ingredientId });
    await handleSaveRecipe(updated);
  }

  async function handleDeleteItemCascade(itemId: string): Promise<void> {
    const plan = computeCascadeItemDeletion(itemsRef.current, recipesRef.current, itemId);
    itemsRef.current = plan.remainingItems;
    recipesRef.current = plan.remainingRecipes;

    if (isCloudMode) {
      setCloudItems(plan.remainingItems);
      setCloudRecipes(plan.remainingRecipes);
      await Promise.all([
        ...plan.deletedRecipeIds.map((rid) => deleteCloudRecipe(activeNotebook.id, rid)),
        ...plan.updatedRecipes.map((rec) => saveCloudRecipe(activeNotebook.id, rec)),
        deleteCloudItem(activeNotebook.id, itemId),
      ]);
    } else {
      updateActiveLocal((prev) => {
        const localPlan = computeCascadeItemDeletion(prev.items, prev.recipes, itemId);
        return {
          ...prev,
          meta: { ...prev.meta, updatedAt: Date.now() },
          items: localPlan.remainingItems,
          recipes: localPlan.remainingRecipes,
        };
      });
    }
    if (selectedItemId === itemId) setSelectedItemId(null);
    if (selectedRecipeId && plan.deletedRecipeIds.includes(selectedRecipeId)) {
      setSelectedRecipeId(null);
    }
  }

  async function handleImportBackup(backup: NotebookExport): Promise<void> {
    if (isCloudMode) {
      await importBackupToCloudNotebook(activeNotebook.id, backup);
    } else {
      updateActiveLocal((prev) => {
        const mergedItems = new Map(prev.items.map((i) => [i.id, i]));
        for (const it of backup.items) mergedItems.set(it.id, it);
        const mergedRecipes = new Map(prev.recipes.map((r) => [r.id, r]));
        for (const rec of backup.recipes) mergedRecipes.set(rec.id, rec);
        return {
          ...prev,
          meta: { ...prev.meta, updatedAt: Date.now() },
          items: Array.from(mergedItems.values()).sort((a, b) => a.name.localeCompare(b.name, 'es')),
          recipes: Array.from(mergedRecipes.values()).sort((a, b) => b.updatedAt - a.updatedAt),
        };
      });
    }
  }

  async function handleSignInGoogle() {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase no está configurado.');
    await signInWithPopup(services.auth, services.googleProvider);
  }

  async function handleSignOut() {
    const services = getFirebaseServices();
    if (!services) return;
    await signOut(services.auth);
    setActiveCloudNotebookId(null);
  }

  function openCreateRecipeForItem(itemId: string) {
    setRecipeModalState({ open: true, initialOutputItemId: itemId });
  }

  function inspectItem(itemId: string) {
    setSelectedItemId(itemId);
    setActiveTab('items');
  }

  function openRecipe(recipeId: string) {
    if (!recipeId) return;
    setSelectedRecipeId(recipeId);
    setActiveTab('recipes');
  }

  return (
    <div className="app-shell">
      {/* Cabecera superior */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <GitBranch size={18} />
          </div>
          <div>
            <div className="brand-title">PZ Craft — Cuaderno desde 0</div>
            <div className="brand-sub">
              {isCloudMode ? (
                <Cloud size={13} style={{ color: 'var(--lime)' }} />
              ) : (
                <HardDrive size={13} style={{ color: 'var(--amber)' }} />
              )}
              <select
                className="select"
                aria-label="Cambiar de cuaderno"
                style={{
                  width: 'auto',
                  padding: '2px 8px',
                  fontSize: '0.78rem',
                  borderColor: isCloudMode ? 'rgba(132, 204, 22, 0.5)' : 'var(--border-strong)',
                }}
                value={`${activeNotebook.mode}:${activeNotebook.id}`}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__manage__') {
                    setActiveTab('coop');
                    return;
                  }
                  const [mode, ...rest] = val.split(':');
                  const id = rest.join(':');
                  if (mode === 'cloud') selectCloudNotebook(id);
                  else selectLocalNotebook(id);
                }}
              >
                <optgroup label="Cuadernos Locales">
                  {localNotebooks.map((nb) => (
                    <option key={nb.meta.id} value={`local:${nb.meta.id}`}>
                      [Local] {nb.meta.name}
                    </option>
                  ))}
                </optgroup>
                {cloudNotebooks.length > 0 && (
                  <optgroup label="Cooperativos 24/7 (Nube)">
                    {cloudNotebooks.map((nb) => (
                      <option key={nb.id} value={`cloud:${nb.id}`}>
                        [Coop 24/7] {nb.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="__manage__">+ Crear / gestionar cuadernos...</option>
              </select>
              <span>
                {items.length} objetos · {recipes.length} recetas
              </span>
            </div>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Secciones">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'branches' ? 'active' : ''}`}
            onClick={() => setActiveTab('branches')}
          >
            <Network size={15} /> Mapa de Ramas
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'recipes' ? 'active' : ''}`}
            onClick={() => setActiveTab('recipes')}
          >
            <BookOpen size={15} /> Recetas ({recipes.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'items' ? 'active' : ''}`}
            onClick={() => setActiveTab('items')}
          >
            <Package size={15} /> Objetos e Inputs ({items.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'coop' ? 'active' : ''}`}
            onClick={() => setActiveTab('coop')}
          >
            <Users size={15} /> Cuadernos y Backup
          </button>
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setUnifiedCreatorOpen(true)}
          >
            <Plus size={15} /> Nuevo Ítem / Receta
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setRecipeModalState({ open: true })}
          >
            <Plus size={15} /> Receta avanzada
          </button>
        </div>
      </header>

      <main className="main-container">
        {syncError && <div className="error-banner">Error de sincronización: {syncError}</div>}

        {/* TAB MAPA DE RAMAS */}
        {activeTab === 'branches' && (
          <BranchCanvasView
            items={items}
            recipes={recipes}
            requestedFocus={requestedCanvasFocus}
            onOpenUnifiedCreator={() => setUnifiedCreatorOpen(true)}
            onCreateRootNode={handleCreateRootNode}
            onAddIngredientBranch={handleAddIngredientBranch}
            onAddMultipleIngredients={handleAddMultipleIngredients}
            onUpdateRecipeIngredient={handleUpdateRecipeIngredient}
            onUpdateNodeRecipeMeta={handleUpdateNodeRecipeMeta}
            onConnectItemToTarget={handleConnectItemToTarget}
            onEditRecipe={(r) => setRecipeModalState({ open: true, editing: r })}
            onEditItem={(it) => setItemModalState({ open: true, editing: it })}
            onInspectItem={inspectItem}
            onDisconnectBranch={handleDisconnectBranch}
            onDeleteRecipe={handleDeleteRecipe}
            onDeleteItemCascade={handleDeleteItemCascade}
          />
        )}

        {/* TAB RECETAS */}
        {activeTab === 'recipes' && (
          <>
            {recipes.length === 0 ? (
              <div className="empty-state">
                <h2 style={{ marginTop: 0 }}>Tu cuaderno empieza en blanco (0 spoilers)</h2>
                <p className="muted" style={{ maxWidth: 560, margin: '0 auto 18px' }}>
                  No hay ninguna receta precargada. Conforme descubras qué se puede fabricar en tu
                  partida, añade tus recetas, indica <strong>para qué sirve el output</strong> y{' '}
                  <strong>para qué sirve cada input</strong>, y ve desglosando las sub-recetas de tus
                  ingredientes.
                </p>
                <div className="inline-row" style={{ justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setRecipeModalState({ open: true })}
                  >
                    <Plus size={16} /> Meter primera receta
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setItemModalState({ open: true })}
                  >
                    <Plus size={16} /> Añadir objeto / recurso
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setActiveTab('coop')}
                  >
                    <Users size={16} /> Conectar modo Coop 24/7
                  </button>
                </div>
              </div>
            ) : (
              <div className="split-layout">
                {/* Lista lateral de recetas */}
                <div className="panel">
                  <div className="search-box">
                    <Search size={15} />
                    <input
                      className="input"
                      value={recipeQuery}
                      onChange={(e) => setRecipeQuery(e.target.value)}
                      placeholder="Buscar receta, output o para qué sirve..."
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                    <select
                      className="select"
                      value={recipeCategoryFilter}
                      onChange={(e) => setRecipeCategoryFilter(e.target.value)}
                    >
                      <option value="ALL">Todas las categorías</option>
                      {Array.from(new Set(recipes.map((r) => r.category || 'Crafting')))
                        .sort((a, b) => a.localeCompare(b, 'es'))
                        .map((cat) => (
                          <option key={cat} value={cat}>
                            Categoría: {cat}
                          </option>
                        ))}
                    </select>
                    <select
                      className="select"
                      value={ingredientFilterItemId}
                      onChange={(e) => setIngredientFilterItemId(e.target.value)}
                    >
                      <option value="">Filtrar: ¿Qué puedo hacer con...? (todos)</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          Usa: {it.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="list-stack">
                    {filteredRecipes.length === 0 ? (
                      <div className="dim" style={{ padding: 12, textAlign: 'center' }}>
                        No hay recetas que coincidan con ese filtro.
                      </div>
                    ) : (
                      filteredRecipes.map((rec) => {
                        const out = getPrimaryOutput(rec);
                        const outItem = out ? itemMap.get(out.itemId) : undefined;
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            className={`list-card ${selectedRecipe?.id === rec.id ? 'selected' : ''}`}
                            onClick={() => setSelectedRecipeId(rec.id)}
                          >
                            <div className="list-card-top">
                              <span className="list-card-title">{rec.title}</span>
                              <span className="badge badge-amber">
                                {out?.quantity ?? 1}× {outItem?.name ?? ''}
                              </span>
                            </div>
                            {rec.outputPurpose && (
                              <div className="muted" style={{ fontSize: '0.8rem' }}>
                                {rec.outputPurpose}
                              </div>
                            )}
                            <div className="badge-row">
                              <span className="badge badge-lime">{rec.category || 'Crafting'}</span>
                              <span className="badge">{rec.ingredients.length} inputs</span>
                              {rec.outputTags.slice(0, 3).map((tag) => (
                                <span key={tag} className="badge badge-amber">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Vista recursiva */}
                <div>
                  {selectedRecipe ? (
                    <CraftTreeView
                      recipe={selectedRecipe}
                      items={items}
                      recipes={recipes}
                      onEditRecipe={(r) => setRecipeModalState({ open: true, editing: r })}
                      onDeleteRecipe={(id) => void handleDeleteRecipe(id)}
                      onCreateRecipeForItem={openCreateRecipeForItem}
                      onInspectItem={inspectItem}
                    />
                  ) : (
                    <div className="panel muted">Selecciona una receta de la lista.</div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB OBJETOS E INPUTS */}
        {activeTab === 'items' && (
          <>
            {items.length === 0 ? (
              <div className="empty-state">
                <h2 style={{ marginTop: 0 }}>Aún no hay objetos registrados</h2>
                <p className="muted" style={{ maxWidth: 520, margin: '0 auto 18px' }}>
                  Puedes ir añadiendo materiales, herramientas y productos conforme los encuentres, o
                  crearlos directamente sobre la marcha al introducir una receta.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setItemModalState({ open: true })}
                >
                  <Plus size={16} /> Añadir primer objeto
                </button>
              </div>
            ) : (
              <div className="split-layout">
                <div className="panel">
                  <div className="search-box">
                    <Search size={15} />
                    <input
                      className="input"
                      value={itemQuery}
                      onChange={(e) => setItemQuery(e.target.value)}
                      placeholder="Buscar objeto, categoría o uso..."
                    />
                  </div>

                  <div className="badge-row" style={{ marginBottom: 10 }}>
                    {(
                      [
                        ['all', 'Todos'],
                        ['craftable', 'Con receta'],
                        ['missing_recipe', 'Sin receta'],
                        ['base', 'Base / Loot'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`chip-btn ${itemFilter === key ? 'active' : ''}`}
                        onClick={() => setItemFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="list-stack">
                    {filteredItems.map((item) => {
                      const prodCount = getRecipesProducingItem(recipes, item.id).length;
                      const usedCount = recipes.filter((r) =>
                        r.ingredients.some(
                          (ing) =>
                            ing.itemId === item.id || ing.alternativeItemIds.includes(item.id)
                        )
                      ).length;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`list-card ${selectedItem?.id === item.id ? 'selected' : ''}`}
                          onClick={() => setSelectedItemId(item.id)}
                        >
                          <div className="list-card-top">
                            <span className="list-card-title">{item.name}</span>
                            <span className="badge">{item.category}</span>
                          </div>
                          <div className="badge-row">
                            {item.isBaseResource && (
                              <span className="badge badge-lime">Base / Loot</span>
                            )}
                            {prodCount > 0 && (
                              <span className="badge badge-amber">{prodCount} receta(s)</span>
                            )}
                            {usedCount > 0 && (
                              <span className="badge badge-cyan">Usado en {usedCount}</span>
                            )}
                          </div>
                          {item.inputUses.length > 0 && (
                            <div className="dim">Sirve para: {item.inputUses.join(' · ')}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  {selectedItem ? (
                    <ItemDetailPanel
                      item={selectedItem}
                      items={items}
                      recipes={recipes}
                      onEditItem={(it) => setItemModalState({ open: true, editing: it })}
                      onDeleteItem={(id) => void handleDeleteItem(id)}
                      onQuickUpdateStock={(it, nextStock) =>
                        void handleSaveItem({ ...it, stockCount: nextStock, updatedAt: Date.now() })
                      }
                      onCreateRecipeForItem={openCreateRecipeForItem}
                      onOpenRecipe={openRecipe}
                    />
                  ) : (
                    <div className="panel muted">Selecciona un objeto para ver sus usos y recetas.</div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB CUADERNOS Y BACKUP */}
        {activeTab === 'coop' && (
          <CoopBackupView
            firebaseReady={firebaseReady}
            user={user}
            activeNotebook={activeNotebook}
            localNotebooks={localNotebooks}
            cloudNotebooks={cloudNotebooks}
            items={items}
            recipes={recipes}
            initialJoinCode={initialJoinCode}
            onSignInGoogle={handleSignInGoogle}
            onSignOut={handleSignOut}
            onSelectLocalNotebook={selectLocalNotebook}
            onCreateLocalNotebook={handleCreateLocalNotebook}
            onRenameLocalNotebook={handleRenameLocalNotebook}
            onDeleteLocalNotebook={handleDeleteLocalNotebook}
            onSelectCloudNotebook={selectCloudNotebook}
            onCreateCloudNotebook={async (name) => {
              if (!user) throw new Error('Inicia sesión primero.');
              const id = await createCloudNotebook(user, name);
              selectCloudNotebook(id);
            }}
            onJoinCloudNotebook={async (code) => {
              if (!user) throw new Error('Inicia sesión primero.');
              const id = await joinCloudNotebookByCode(user, code);
              selectCloudNotebook(id);
            }}
            onImportBackup={handleImportBackup}
          />
        )}
      </main>

      {/* MODALES */}
      {unifiedCreatorOpen && (
        <UnifiedItemCreatorModal
          items={items}
          onCreate={handleCreateItemWithIngredients}
          onClose={() => setUnifiedCreatorOpen(false)}
        />
      )}

      {itemModalState.open && (
        <ItemEditorModal
          existingItem={itemModalState.editing}
          allItems={items}
          onSave={handleSaveItem}
          onClose={() => setItemModalState({ open: false })}
        />
      )}

      {recipeModalState.open && (
        <RecipeEditorModal
          existingRecipe={recipeModalState.editing}
          initialOutputItemId={recipeModalState.initialOutputItemId}
          items={items}
          onQuickCreateItem={handleQuickCreateItem}
          onSave={handleSaveRecipe}
          onClose={() => setRecipeModalState({ open: false })}
        />
      )}

      {changelogOpen && (
        <ChangelogModal
          currentVersion={__APP_VERSION__}
          onClose={() => setChangelogOpen(false)}
        />
      )}

      <button
        type="button"
        className="app-version-corner"
        aria-label="Ver historial de versiones"
        title="Pulsa para ver el historial de versiones (x.x.0)"
        onClick={() => setChangelogOpen(true)}
      >
        v{__APP_VERSION__}
      </button>
    </div>
  );
}

export default App;
