import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Edit3,
  GitBranch,
  Layers,
  Link2,
  ListPlus,
  Maximize2,
  Network,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Target,
  Trash2,
  Undo2,
  Unlink,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getRecipeCategoryColor,
  INPUT_USE_SUGGESTIONS,
  RECIPE_CATEGORIES,
} from '../constants/presets';
import {
  buildCraftPlan,
  getItemMap,
  getRecipesProducingItem,
  normalizeName,
} from '../engine/craftGraph';
import {
  buildVisualGraph,
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  type VisualGraphEdge,
  type VisualGraphNode,
} from '../engine/visualGraph';
import type { CraftTreeNode, IngredientRole, Item, Recipe } from '../types/models';

interface BranchCanvasViewProps {
  items: Item[];
  recipes: Recipe[];
  requestedFocus?: { itemId: string; seq: number } | null;
  canUndo?: boolean;
  onUndo?: () => Promise<void>;
  onOpenUnifiedCreator: () => void;
  onUpdateItemStock: (item: Item, nextStock: number) => Promise<void>;
  onUpdateItemInputUses: (item: Item, nextInputUses: string[]) => Promise<void>;
  onCreateObjectiveFromRecipe: (recipe: Recipe) => Promise<void>;
  onCreateRootNode: (params: {
    name: string;
    category: string;
    outputPurpose: string;
  }) => Promise<string>;
  onAddIngredientBranch: (params: {
    parentItemId: string;
    parentCategory: string;
    ingredientName: string;
    existingIngredientItemId?: string;
    quantity: number;
    role: IngredientRole;
    purposeNote: string;
  }) => Promise<string>;
  onAddMultipleIngredients: (params: {
    parentItemId: string;
    parentCategory: string;
    entries: Array<{ name: string; quantity: number; role: IngredientRole }>;
  }) => Promise<void>;
  onUpdateRecipeIngredient: (params: {
    recipeId: string;
    ingredientId: string;
    quantity?: number;
    role?: IngredientRole;
  }) => Promise<void>;
  onUpdateNodeRecipeMeta: (params: {
    itemId: string;
    category: string;
    outputPurpose: string;
  }) => Promise<void>;
  onConnectItemToTarget: (params: {
    sourceItemId: string;
    targetParentItemId: string;
    targetCategory: string;
    quantity: number;
    role: IngredientRole;
    purposeNote: string;
  }) => Promise<void>;
  onEditRecipe: (recipe: Recipe) => void;
  onEditItem: (item: Item) => void;
  onInspectItem: (itemId: string) => void;
  onDisconnectBranch: (recipeId: string, ingredientId: string) => Promise<void>;
  onDeleteRecipe: (recipeId: string) => Promise<void>;
  onDeleteItemCascade: (itemId: string) => Promise<void>;
}

function parseBatchLine(raw: string): { name: string; quantity: number; role: IngredientRole } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let role: IngredientRole = 'consumable';
  let text = trimmed;
  if (/^\[(tool|herramienta|h)\]\s+/i.test(text)) {
    role = 'tool';
    text = text.replace(/^\[(tool|herramienta|h)\]\s+/i, '').trim();
  }

  const qtyPrefix = text.match(/^(\d+)\s*[x×]\s+(.+)$/i);
  if (qtyPrefix) {
    return {
      quantity: Math.max(1, Number(qtyPrefix[1]) || 1),
      name: qtyPrefix[2].trim(),
      role,
    };
  }
  return { name: text, quantity: 1, role };
}

export function BranchCanvasView({
  items,
  recipes,
  requestedFocus,
  canUndo = false,
  onUndo,
  onOpenUnifiedCreator,
  onUpdateItemStock,
  onUpdateItemInputUses,
  onCreateObjectiveFromRecipe,
  onCreateRootNode,
  onAddIngredientBranch,
  onAddMultipleIngredients,
  onUpdateRecipeIngredient,
  onUpdateNodeRecipeMeta,
  onConnectItemToTarget,
  onEditRecipe,
  onEditItem,
  onInspectItem,
  onDisconnectBranch,
  onDeleteRecipe,
  onDeleteItemCascade,
}: BranchCanvasViewProps) {
  const [viewMode, setViewMode] = useState<'branch' | 'network'>('network');
  const [focusItemId, setFocusItemId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<VisualGraphEdge | null>(null);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [zoom, setZoom] = useState(1);
  const [recipeOverrides, setRecipeOverrides] = useState<Record<string, string | 'BASE'>>({});
  const [collapsedItemIds, setCollapsedItemIds] = useState<string[]>([]);
  const [nodeSearch, setNodeSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const [objectiveCreatedBanner, setObjectiveCreatedBanner] = useState('');

  // Quick root creator bar
  const [rootName, setRootName] = useState('');
  const [rootCategory, setRootCategory] = useState<string>('Building');
  const [creatingRoot, setCreatingRoot] = useState(false);

  // Side inspector inputs
  const ingInputRef = useRef<HTMLInputElement | null>(null);
  const [ingQuery, setIngQuery] = useState('');
  const [ingQty, setIngQty] = useState('1');
  const [ingRole, setIngRole] = useState<IngredientRole>('consumable');
  const [ingPurpose, setIngPurpose] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [customInputUseDraft, setCustomInputUseDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inspector category / outputPurpose draft synced to selected node
  const [metaCategory, setMetaCategory] = useState('Crafting');
  const [metaPurpose, setMetaPurpose] = useState('');

  // Connect-to-parent dropdown
  const [connectTargetId, setConnectTargetId] = useState('');
  const [connectRole, setConnectRole] = useState<IngredientRole>('consumable');
  const [connectQty, setConnectQty] = useState('1');

  // Panning by dragging background
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });

  const itemMap = useMemo(() => getItemMap(items), [items]);

  const rootCandidates = useMemo(() => {
    const matchingRecipes = recipes.filter(
      (r) =>
        categoryFilter === 'ALL' ||
        normalizeName(r.category || 'Crafting') === normalizeName(categoryFilter)
    );
    const outIds = new Set<string>();
    for (const r of matchingRecipes) {
      const primary = r.outputs.find((o) => o.isPrimary) ?? r.outputs[0];
      if (primary) outIds.add(primary.itemId);
    }
    const list = items.filter((it) => outIds.has(it.id));
    return list.length > 0 ? list : items;
  }, [items, recipes, categoryFilter]);

  const effectiveFocusId = useMemo(() => {
    if (focusItemId && items.some((i) => i.id === focusItemId)) return focusItemId;
    return rootCandidates[0]?.id ?? items[0]?.id ?? null;
  }, [focusItemId, items, rootCandidates]);

  const graph = useMemo(
    () =>
      buildVisualGraph({
        items,
        recipes,
        mode: viewMode,
        focusItemId: effectiveFocusId,
        categoryFilter,
        recipeOverridesByItem: recipeOverrides,
        collapsedItemIds,
      }),
    [items, recipes, viewMode, effectiveFocusId, categoryFilter, recipeOverrides, collapsedItemIds]
  );

  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  // Demanda total para el nodo raíz enfocado (para pintar si el stock de base cubre cada rama)
  const rootDemandMap = useMemo(() => {
    const map = new Map<string, number>();
    if (viewMode !== 'branch' || !effectiveFocusId) return map;
    const rootRec =
      (recipeOverrides[effectiveFocusId] && recipeOverrides[effectiveFocusId] !== 'BASE'
        ? recipes.find((r) => r.id === recipeOverrides[effectiveFocusId])
        : undefined) ?? getRecipesProducingItem(recipes, effectiveFocusId)[0];
    if (!rootRec) return map;

    const plan = buildCraftPlan({
      rootRecipeId: rootRec.id,
      targetQuantity: 1,
      recipeOverridesByItem: recipeOverrides,
      items,
      recipes,
    });
    if (!plan) return map;

    function visit(node: CraftTreeNode) {
      for (const ing of node.ingredients) {
        map.set(ing.ingredient.itemId, (map.get(ing.ingredient.itemId) ?? 0) + ing.neededQty);
        if (ing.subTree) visit(ing.subTree);
      }
    }
    visit(plan.root);
    return map;
  }, [viewMode, effectiveFocusId, recipes, items, recipeOverrides]);

  const activeNodeId = useMemo(() => {
    if (selectedNodeId && items.some((i) => i.id === selectedNodeId)) return selectedNodeId;
    return null;
  }, [selectedNodeId, items]);

  const activeItem = activeNodeId ? itemMap.get(activeNodeId) : undefined;
  const activeNodeInGraph: VisualGraphNode | undefined = activeNodeId
    ? nodeById.get(activeNodeId)
    : undefined;
  const activeNodeRecipes = useMemo(
    () => (activeNodeId ? getRecipesProducingItem(recipes, activeNodeId) : []),
    [recipes, activeNodeId]
  );
  const activeRecipe = activeNodeInGraph?.activeRecipe ?? activeNodeRecipes[0] ?? null;

  const activeNodePlan = useMemo(() => {
    if (!activeRecipe) return null;
    return buildCraftPlan({
      rootRecipeId: activeRecipe.id,
      targetQuantity: 1,
      recipeOverridesByItem: recipeOverrides,
      items,
      recipes,
    });
  }, [activeRecipe, recipeOverrides, items, recipes]);

  useEffect(() => {
    const undoFn = onUndo;
    if (!undoFn || !canUndo) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      e.preventDefault();
      void undoFn!();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onUndo, canUndo]);

  function centerCameraOnNode(nodeId: string) {
    const node = nodeById.get(nodeId);
    const el = scrollContainerRef.current;
    if (!node || !el) return;
    const targetLeft = Math.max(0, node.x * zoom - el.clientWidth / 2 + (GRAPH_NODE_WIDTH * zoom) / 2);
    const targetTop = Math.max(0, node.y * zoom - el.clientHeight / 2 + (GRAPH_NODE_HEIGHT * zoom) / 2);
    el.scrollTo({ left: targetLeft, top: targetTop, behavior: 'smooth' });
  }

  function toggleCollapseNode(itemId: string) {
    setCollapsedItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  }

  useEffect(() => {
    if (!requestedFocus) return;
    setCategoryFilter('ALL');
    setViewMode('branch');
    setFocusItemId(requestedFocus.itemId);
    setSelectedNodeId(requestedFocus.itemId);
    setInspectorCollapsed(false);
  }, [requestedFocus]);

  useEffect(() => {
    setMetaCategory(activeRecipe?.category || 'Crafting');
    setMetaPurpose(activeRecipe?.outputPurpose || '');
  }, [activeNodeId, activeRecipe?.id, activeRecipe?.category, activeRecipe?.outputPurpose]);

  const parentUsagesOfActive = useMemo(() => {
    if (!activeNodeId) return [];
    return recipes
      .map((rec) => {
        const ing = rec.ingredients.find((i) => i.itemId === activeNodeId);
        if (!ing) return null;
        const out = rec.outputs.find((o) => o.isPrimary) ?? rec.outputs[0];
        return {
          recipe: rec,
          ingredient: ing,
          parentItem: out ? itemMap.get(out.itemId) : undefined,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [recipes, activeNodeId, itemMap]);

  const matchingExistingIngredients = useMemo(() => {
    const q = normalizeName(ingQuery);
    return items
      .filter((i) => i.id !== activeNodeId)
      .filter((i) => !q || i.normalizedName.includes(q))
      .slice(0, 8);
  }, [items, ingQuery, activeNodeId]);

  const usedCategories = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      if (r.category) set.add(r.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [recipes]);

  function focusNodeForBranching(nodeId: string, focusInput = true) {
    setSelectedEdge(null);
    setSelectedNodeId(nodeId);
    if (focusInput) {
      setInspectorCollapsed(false);
      window.setTimeout(() => ingInputRef.current?.focus(), 30);
    }
  }

  async function runSafely(fn: () => Promise<void>) {
    setActionError('');
    setSubmitting(true);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateRoot(e: FormEvent) {
    e.preventDefault();
    const trimmed = rootName.trim();
    if (!trimmed || creatingRoot) return;
    setActionError('');
    setCreatingRoot(true);
    try {
      const newId = await onCreateRootNode({
        name: trimmed,
        category: rootCategory,
        outputPurpose: '',
      });
      setCategoryFilter('ALL');
      setFocusItemId(newId);
      setSelectedNodeId(newId);
      setViewMode('branch');
      setRootName('');
      window.setTimeout(() => ingInputRef.current?.focus(), 40);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo crear el nodo raíz.');
    } finally {
      setCreatingRoot(false);
    }
  }

  async function handleAddSingleIngredient(e: FormEvent, existingItem?: Item) {
    e.preventDefault();
    if (!activeNodeId || submitting) return;
    const nameToUse = existingItem?.name ?? ingQuery.trim();
    if (!nameToUse) return;

    await runSafely(async () => {
      await onAddIngredientBranch({
        parentItemId: activeNodeId,
        parentCategory: metaCategory,
        ingredientName: nameToUse,
        existingIngredientItemId: existingItem?.id,
        quantity: Math.max(1, Math.floor(Number(ingQty) || 1)),
        role: ingRole,
        purposeNote: ingPurpose.trim(),
      });
      setIngQuery('');
      setIngQty('1');
      setIngPurpose('');
      window.setTimeout(() => ingInputRef.current?.focus(), 20);
    });
  }

  async function handleAddBulkIngredients(e: FormEvent) {
    e.preventDefault();
    if (!activeNodeId || submitting) return;
    const entries = bulkText
      .split(/\r?\n|,/)
      .map(parseBatchLine)
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (entries.length === 0) return;

    await runSafely(async () => {
      await onAddMultipleIngredients({
        parentItemId: activeNodeId,
        parentCategory: metaCategory,
        entries,
      });
      setBulkText('');
      setBulkMode(false);
    });
  }

  const nodeSearchMatches = useMemo(() => {
    const q = normalizeName(nodeSearch);
    if (!q) return [];
    return graph.nodes.filter((n) => n.item.normalizedName.includes(q)).slice(0, 6);
  }, [nodeSearch, graph.nodes]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {actionError && <div className="error-banner">{actionError}</div>}
      {objectiveCreatedBanner && <div className="success-banner">{objectiveCreatedBanner}</div>}

      {/* Barra superior del mapa */}
      <div className="panel" style={{ padding: 12 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <form onSubmit={(e) => void handleCreateRoot(e)} className="inline-row" style={{ flex: 1 }}>
            <select
              className="select"
              style={{ width: 145 }}
              value={rootCategory}
              onChange={(e) => setRootCategory(e.target.value)}
            >
              {RECIPE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              className="input"
              style={{ flex: 1, minWidth: 190 }}
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              placeholder="Nuevo nodo rápido (ej. Primitive Forge)..."
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!rootName.trim() || creatingRoot}
            >
              <Plus size={15} /> Partir de aquí
            </button>
          </form>

          <button type="button" className="btn btn-lime" onClick={onOpenUnifiedCreator}>
            <ListPlus size={15} /> Nuevo ítem con varios ingredientes
          </button>
        </div>

        <div
          className="inline-row"
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: '1px solid var(--border)',
            justifyContent: 'space-between',
          }}
        >
          <div className="inline-row">
            <div className="nav-tabs">
              <button
                type="button"
                className={`tab-btn ${viewMode === 'branch' ? 'active' : ''}`}
                onClick={() => setViewMode('branch')}
              >
                <GitBranch size={14} /> Rama enfocada
              </button>
              <button
                type="button"
                className={`tab-btn ${viewMode === 'network' ? 'active' : ''}`}
                onClick={() => setViewMode('network')}
              >
                <Network size={14} /> Red completa ({items.length})
              </button>
            </div>

            {viewMode === 'branch' && rootCandidates.length > 0 && (
              <select
                className="select"
                style={{ width: 'auto', minWidth: 185 }}
                value={effectiveFocusId ?? ''}
                onChange={(e) => {
                  setFocusItemId(e.target.value);
                  setSelectedNodeId(e.target.value);
                }}
              >
                {rootCandidates.map((it) => (
                  <option key={it.id} value={it.id}>
                    Raíz: {it.name}
                  </option>
                ))}
              </select>
            )}

            <select
              className="select"
              style={{ width: 'auto' }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">Todas las categorías</option>
              {usedCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div style={{ position: 'relative', minWidth: 165 }}>
              <input
                className="input"
                style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                value={nodeSearch}
                onChange={(e) => setNodeSearch(e.target.value)}
                placeholder="Ir a nodo en mapa..."
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && nodeSearchMatches[0]) {
                    e.preventDefault();
                    const hit = nodeSearchMatches[0];
                    setSelectedNodeId(hit.id);
                    centerCameraOnNode(hit.id);
                    setNodeSearch('');
                  }
                }}
              />
              {nodeSearchMatches.length > 0 && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 30,
                    background: 'var(--bg-panel)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 6,
                    marginTop: 2,
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {nodeSearchMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      style={{
                        textAlign: 'left',
                        background: 'none',
                        border: 'none',
                        padding: '6px 8px',
                        fontSize: '0.8rem',
                        borderBottom: '1px solid var(--border)',
                      }}
                      onClick={() => {
                        setSelectedNodeId(m.id);
                        centerCameraOnNode(m.id);
                        setNodeSearch('');
                      }}
                    >
                      {m.item.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="inline-row">
            {onUndo && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={!canUndo || submitting}
                title="Deshacer último cambio (Ctrl+Z)"
                onClick={() => void runSafely(onUndo)}
              >
                <Undo2 size={13} /> Deshacer
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.12).toFixed(2))))}
              aria-label="Alejar"
            >
              <ZoomOut size={14} />
            </button>
            <span className="dim" style={{ minWidth: 42, textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.12).toFixed(2))))}
              aria-label="Acercar"
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const el = scrollContainerRef.current;
                if (!el) {
                  setZoom(1);
                  return;
                }
                const fitX = el.clientWidth / Math.max(1, graph.width);
                const fitY = el.clientHeight / Math.max(1, graph.height);
                const next = Math.max(0.45, Math.min(1, Number(Math.min(fitX, fitY).toFixed(2))));
                setZoom(next);
              }}
            >
              <Maximize2 size={13} /> Ajustar
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setZoom(1)}>
              100%
            </button>
            <button
              type="button"
              className={`btn btn-sm ${inspectorCollapsed ? 'btn-primary' : ''}`}
              title={
                inspectorCollapsed
                  ? 'Desplegar menú lateral derecho'
                  : 'Plegar todo el menú lateral derecho'
              }
              onClick={() => setInspectorCollapsed((v) => !v)}
            >
              {inspectorCollapsed ? (
                <>
                  <PanelRightOpen size={14} /> Mostrar menú
                </>
              ) : (
                <>
                  <PanelRightClose size={14} /> Plegar menú
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Panel contextual al pulsar un cable */}
      {selectedEdge && (
        <div className="panel" style={{ borderColor: 'var(--amber)', padding: '10px 14px' }}>
          <div className="inline-row" style={{ justifyContent: 'space-between' }}>
            <div className="inline-row">
              <span className="badge badge-amber">Conexión seleccionada</span>
              <strong>{nodeById.get(selectedEdge.fromItemId)?.item.name ?? selectedEdge.fromItemId}</strong>
              <span className="dim">
                ({selectedEdge.role === 'tool' ? 'herramienta' : 'usa'} {selectedEdge.quantity}×)
              </span>
              <strong>{nodeById.get(selectedEdge.toItemId)?.item.name ?? selectedEdge.toItemId}</strong>
            </div>
            <div className="inline-row">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={submitting}
                onClick={() =>
                  void runSafely(async () => {
                    await onDisconnectBranch(selectedEdge.recipeId, selectedEdge.ingredientId);
                    setSelectedEdge(null);
                  })
                }
              >
                <Unlink size={14} /> Quitar esta rama
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setSelectedEdge(null)}>
                <X size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workspace principal: Mapa sin obstáculos (izquierda) + Inspector de ramas (derecha) */}
      {items.length === 0 ? (
        <div className="empty-state">
          <h2 style={{ marginTop: 0 }}>Tu cuaderno empieza en blanco (0 spoilers)</h2>
          <p className="muted" style={{ maxWidth: 560, margin: '0 auto 16px' }}>
            Crea un ítem con sus ingredientes de golpe o parte desde un nodo raíz arriba (ej.{' '}
            <strong>Primitive Forge</strong> en <strong>Building</strong>) y ve sacando sus ramas a
            la derecha.
          </p>
          <button type="button" className="btn btn-primary" onClick={onOpenUnifiedCreator}>
            <Plus size={16} /> Crear primer ítem con ingredientes
          </button>
        </div>
      ) : (
        <div
          className={`branch-workspace-grid ${
            inspectorCollapsed ? 'inspector-collapsed' : ''
          }`}
        >
          {/* LIENZO VISUAL */}
          <div
            ref={scrollContainerRef}
            className="branch-canvas-viewport"
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest('.canvas-node')) return;
              if ((e.target as HTMLElement).closest('g')) return;
              const el = scrollContainerRef.current;
              if (!el) return;
              dragState.current = {
                active: true,
                moved: false,
                startX: e.clientX,
                startY: e.clientY,
                scrollLeft: el.scrollLeft,
                scrollTop: el.scrollTop,
              };
            }}
            onMouseMove={(e) => {
              if (!dragState.current.active || !scrollContainerRef.current) return;
              const dx = e.clientX - dragState.current.startX;
              const dy = e.clientY - dragState.current.startY;
              if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
                dragState.current.moved = true;
              }
              scrollContainerRef.current.scrollLeft = dragState.current.scrollLeft - dx;
              scrollContainerRef.current.scrollTop = dragState.current.scrollTop - dy;
            }}
            onMouseUp={() => {
              dragState.current.active = false;
            }}
            onMouseLeave={() => {
              dragState.current.active = false;
            }}
            onClick={(e) => {
              if (dragState.current.moved) {
                dragState.current.moved = false;
                return;
              }
              if ((e.target as HTMLElement).closest('.canvas-node')) return;
              if ((e.target as HTMLElement).closest('g')) return;
              setSelectedNodeId(null);
              setSelectedEdge(null);
            }}
          >
            <div
              className="branch-canvas-stage"
              style={{
                width: graph.width * zoom,
                height: graph.height * zoom,
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: graph.width,
                  height: graph.height,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
              >
                {/* Cables SVG */}
                <svg
                  width={graph.width}
                  height={graph.height}
                  style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
                >
                  {graph.edges.map((edge) => {
                    const from = nodeById.get(edge.fromItemId);
                    const to = nodeById.get(edge.toItemId);
                    if (!from || !to) return null;

                    const x1 = from.x + GRAPH_NODE_WIDTH;
                    const y1 = from.y + GRAPH_NODE_HEIGHT / 2;
                    const x2 = to.x;
                    const y2 = to.y + GRAPH_NODE_HEIGHT / 2;
                    const dx = Math.max(48, Math.abs(x2 - x1) * 0.5);
                    const d =
                      x2 >= x1
                        ? `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
                        : `M ${x1} ${y1} C ${x1 + 70} ${y1 - 80}, ${x2 - 70} ${y2 - 80}, ${x2} ${y2}`;

                    const isEdgeSelected = selectedEdge?.id === edge.id;
                    const isHighlighted =
                      isEdgeSelected ||
                      activeNodeId === edge.fromItemId ||
                      activeNodeId === edge.toItemId;
                    const stroke = isEdgeSelected
                      ? '#fb7185'
                      : edge.isCycleEdge
                      ? '#fb7185'
                      : edge.role === 'tool'
                      ? '#38bdf8'
                      : isHighlighted
                      ? '#f59e0b'
                      : '#4b6356';

                    const midX = (x1 + x2) / 2;
                    const midY = x2 >= x1 ? (y1 + y2) / 2 : Math.min(y1, y2) - 46;

                    return (
                      <g
                        key={edge.id}
                        style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEdge(edge);
                        }}
                      >
                        <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                        <path
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={isHighlighted ? 2.6 : 1.8}
                          strokeDasharray={edge.isCycleEdge || edge.role === 'tool' ? '5 4' : undefined}
                        />
                        <rect
                          x={midX - 22}
                          y={midY - 10}
                          width={44}
                          height={20}
                          rx={6}
                          fill="#0d1210"
                          stroke={stroke}
                          strokeWidth={1.2}
                        />
                        <text
                          x={midX}
                          y={midY + 4}
                          textAnchor="middle"
                          fill="#edf3ef"
                          fontSize="11"
                          fontFamily="ui-monospace, monospace"
                          fontWeight="700"
                        >
                          {edge.role === 'tool' ? `T ${edge.quantity}×` : `${edge.quantity}×`}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {/* Nodos */}
                {graph.nodes.map((node) => {
                  const cat =
                    node.activeRecipe?.category || (node.item.isBaseResource ? 'Base' : 'Sin receta');
                  const catColor = node.activeRecipe
                    ? getRecipeCategoryColor(node.activeRecipe.category)
                    : '#64748b';
                  const isSelected = activeNodeId === node.id;
                  const isFocus = effectiveFocusId === node.id && viewMode === 'branch';
                  const stockQty = node.item.stockCount ?? 0;
                  const neededQty = rootDemandMap.get(node.id) ?? 0;
                  const isCoveredInBase = neededQty > 0 && stockQty >= neededQty;
                  const isPartialInBase = neededQty > 0 && stockQty > 0 && stockQty < neededQty;

                  return (
                    <div
                      key={node.id}
                      className={`canvas-node ${isSelected ? 'selected' : ''}`}
                      style={{
                        left: node.x,
                        top: node.y,
                        width: GRAPH_NODE_WIDTH,
                        minHeight: GRAPH_NODE_HEIGHT,
                        borderTop: `3px solid ${catColor}`,
                        borderColor: isSelected
                          ? undefined
                          : isCoveredInBase
                          ? 'rgba(132, 204, 22, 0.75)'
                          : isPartialInBase
                          ? 'rgba(245, 158, 11, 0.55)'
                          : undefined,
                      }}
                      onClick={() => focusNodeForBranching(node.id, false)}
                    >
                      <button
                        type="button"
                        className="node-add-handle"
                        title="Añadir ingredientes / ramas a este nodo (+)"
                        onClick={(e) => {
                          e.stopPropagation();
                          focusNodeForBranching(node.id, true);
                        }}
                      >
                        <Plus size={15} />
                      </button>

                      <div className="list-card-top" style={{ gap: 4 }}>
                        <span
                          className="badge"
                          style={{
                            color: catColor,
                            borderColor: catColor,
                            background: 'rgba(13,18,16,0.9)',
                          }}
                        >
                          {cat}
                        </span>
                        <div className="inline-row" style={{ gap: 4 }}>
                          {(neededQty > 0 || stockQty > 0) && (
                            <span
                              className={`badge ${
                                isCoveredInBase
                                  ? 'badge-lime'
                                  : isPartialInBase || stockQty > 0
                                  ? 'badge-amber'
                                  : ''
                              }`}
                              title="Stock en base"
                            >
                              <Package size={10} />{' '}
                              {neededQty > 0 ? `${stockQty}/${neededQty}` : stockQty}
                            </span>
                          )}
                          {node.usedInCount > 1 && (
                            <span className="badge badge-amber" title="Conectado en múltiples recetas">
                              <Link2 size={10} /> {node.usedInCount}
                            </span>
                          )}
                          {isFocus && <span className="badge badge-lime">Raíz</span>}
                        </div>
                      </div>

                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.94rem',
                          marginTop: 5,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                        title={node.item.name}
                      >
                        {node.item.name}
                      </div>

                      <div
                        className="dim"
                        style={{
                          marginTop: 3,
                          height: 30,
                          overflow: 'hidden',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                        }}
                      >
                        {node.activeRecipe?.outputPurpose
                          ? `Output: ${node.activeRecipe.outputPurpose}`
                          : node.item.inputUses.length > 0
                          ? `Input: ${node.item.inputUses.join(' · ')}`
                          : node.activeRecipe
                          ? `${node.activeRecipe.ingredients.length} rama(s) de input`
                          : 'Pulsa + para añadir ingredientes'}
                      </div>

                      <div
                        className="inline-row"
                        style={{ marginTop: 6, justifyContent: 'space-between', gap: 4 }}
                      >
                        <button
                          type="button"
                          className="btn btn-lime btn-sm"
                          style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            focusNodeForBranching(node.id, true);
                          }}
                        >
                          <Plus size={12} /> Ramificar
                        </button>

                        <div className="inline-row" style={{ gap: 3 }}>
                          {node.hasChildren && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '3px 6px' }}
                              title={node.isCollapsed ? 'Expandir sub-ramas' : 'Colapsar sub-ramas'}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCollapseNode(node.id);
                              }}
                            >
                              {node.isCollapsed ? (
                                <ChevronRight size={12} />
                              ) : (
                                <ChevronDown size={12} />
                              )}
                            </button>
                          )}
                          {viewMode === 'network' && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '3px 6px' }}
                              title="Enfocar rama desde aquí"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFocusItemId(node.id);
                                setSelectedNodeId(node.id);
                                setViewMode('branch');
                              }}
                            >
                              <GitBranch size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '3px 6px' }}
                            title="Ver ficha completa de usos"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInspectItem(node.id);
                            }}
                          >
                            <Wrench size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* INSPECTOR LATERAL DE RAMAS (sin tapar jamás el grafo, plegable en todo momento) */}
          {!inspectorCollapsed && (
            <aside className="branch-inspector">
              {!activeItem ? (
                <>
                  <div className="panel-header" style={{ marginBottom: 0 }}>
                    <div className="section-label" style={{ marginBottom: 0 }}>
                      Inspector
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="Plegar todo el menú lateral derecho"
                      onClick={() => setInspectorCollapsed(true)}
                    >
                      <PanelRightClose size={13} /> Plegar
                    </button>
                  </div>
                  <div className="muted">
                    Nada seleccionado. Pulsa cualquier nodo del mapa o su botón + para ver o editar
                    sus ramas, o pliega este menú para ver la red a ancho completo.
                  </div>
                </>
              ) : (
                <>
                  <div className="panel-header" style={{ marginBottom: 0 }}>
                    <div style={{ minWidth: 0 }}>
                      <div className="section-label" style={{ marginBottom: 2 }}>
                        Nodo seleccionado
                      </div>
                      <h3 style={{ margin: 0, fontSize: '1.08rem' }}>{activeItem.name}</h3>
                    </div>
                    <div className="inline-row" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={activeRecipe ? 'Edición avanzada de receta' : 'Editar objeto'}
                        onClick={() => {
                          if (activeRecipe) onEditRecipe(activeRecipe);
                          else onEditItem(activeItem);
                        }}
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Ver ficha de usos"
                        onClick={() => onInspectItem(activeItem.id)}
                      >
                        <Search size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Deseleccionar nodo"
                        onClick={() => setSelectedNodeId(null)}
                      >
                        <X size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Plegar todo el menú lateral derecho"
                        onClick={() => setInspectorCollapsed(true)}
                      >
                        <PanelRightClose size={13} />
                      </button>
                    </div>
                  </div>

                {/* Switch rápido si hay más de 1 receta */}
                {activeNodeRecipes.length > 1 && (
                  <select
                    className="select"
                    value={recipeOverrides[activeItem.id] ?? 'AUTO'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRecipeOverrides((prev) => {
                        const next = { ...prev };
                        if (val === 'AUTO') delete next[activeItem.id];
                        else next[activeItem.id] = val;
                        return next;
                      });
                    }}
                  >
                    <option value="AUTO">Receta activa: {activeNodeRecipes[0]?.title}</option>
                    {activeNodeRecipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        [{r.category}] {r.title}
                      </option>
                    ))}
                    <option value="BASE">Ocultar sub-ramas (tratar como base)</option>
                  </select>
                )}

                {/* Categoría y Para qué sirve el Output */}
                <div className="section-box" style={{ marginBottom: 0 }}>
                  <div className="form-field" style={{ marginBottom: 8 }}>
                    <label className="field-label">Categoría</label>
                    <select
                      className="select"
                      value={metaCategory}
                      onChange={(e) => {
                        const nextCat = e.target.value;
                        setMetaCategory(nextCat);
                        void runSafely(() =>
                          onUpdateNodeRecipeMeta({
                            itemId: activeItem.id,
                            category: nextCat,
                            outputPurpose: metaPurpose,
                          })
                        );
                      }}
                    >
                      {RECIPE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="field-label">¿Para qué sirve este Output?</label>
                    <div className="inline-row">
                      <input
                        className="input"
                        style={{ flex: 1, fontSize: '0.82rem' }}
                        value={metaPurpose}
                        onChange={(e) => setMetaPurpose(e.target.value)}
                        onBlur={() => {
                          if (metaPurpose !== (activeRecipe?.outputPurpose ?? '')) {
                            void runSafely(() =>
                              onUpdateNodeRecipeMeta({
                                itemId: activeItem.id,
                                category: metaCategory,
                                outputPurpose: metaPurpose,
                              })
                            );
                          }
                        }}
                        placeholder="Ej. Fundir metales / Arma ligera..."
                      />
                    </div>
                  </div>

                  {/* Stock en base directo */}
                  <div
                    className="inline-row"
                    style={{ justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}
                  >
                    <span className="field-label">Stock en base</span>
                    <div className="stepper">
                      <button
                        type="button"
                        onClick={() =>
                          void runSafely(() =>
                            onUpdateItemStock(activeItem, Math.max(0, (activeItem.stockCount ?? 0) - 1))
                          )
                        }
                      >
                        -
                      </button>
                      <span>{activeItem.stockCount ?? 0}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void runSafely(() =>
                            onUpdateItemStock(activeItem, (activeItem.stockCount ?? 0) + 1)
                          )
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Usos como Input directo */}
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                    <div className="field-label" style={{ marginBottom: 4 }}>
                      ¿Para qué sirve como Input?
                    </div>
                    <div className="badge-row" style={{ marginBottom: 6 }}>
                      {INPUT_USE_SUGGESTIONS.slice(0, 5).map((u) => {
                        const active = activeItem.inputUses.includes(u);
                        return (
                          <button
                            key={u}
                            type="button"
                            className={`chip-btn ${active ? 'active' : ''}`}
                            onClick={() => {
                              const next = active
                                ? activeItem.inputUses.filter((x) => x !== u)
                                : [...activeItem.inputUses, u];
                              void runSafely(() => onUpdateItemInputUses(activeItem, next));
                            }}
                          >
                            {u}
                          </button>
                        );
                      })}
                      {activeItem.inputUses
                        .filter((u) => !(INPUT_USE_SUGGESTIONS as readonly string[]).slice(0, 5).includes(u))
                        .map((custom) => (
                          <button
                            key={custom}
                            type="button"
                            className="chip-btn active"
                            onClick={() => {
                              const next = activeItem.inputUses.filter((x) => x !== custom);
                              void runSafely(() => onUpdateItemInputUses(activeItem, next));
                            }}
                          >
                            {custom} ×
                          </button>
                        ))}
                    </div>
                    <div className="inline-row" style={{ gap: 6 }}>
                      <input
                        className="input"
                        style={{ flex: 1, padding: '4px 7px', fontSize: '0.77rem' }}
                        value={customInputUseDraft}
                        onChange={(e) => setCustomInputUseDraft(e.target.value)}
                        placeholder="Otro uso como input..."
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && customInputUseDraft.trim()) {
                            e.preventDefault();
                            const val = customInputUseDraft.trim();
                            if (!activeItem.inputUses.includes(val)) {
                              void runSafely(() =>
                                onUpdateItemInputUses(activeItem, [...activeItem.inputUses, val])
                              );
                            }
                            setCustomInputUseDraft('');
                          }
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Ramas salientes actuales (ingredientes) */}
                <div className="section-box" style={{ marginBottom: 0 }}>
                  <div className="section-label" style={{ color: 'var(--lime)' }}>
                    Ingredientes / Ramas de {activeItem.name} ({activeRecipe?.ingredients.length ?? 0})
                  </div>

                  {!activeRecipe || activeRecipe.ingredients.length === 0 ? (
                    <div className="dim">
                      Sin ingredientes aún. Añade varios abajo con <strong>+</strong> o Enter.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {activeRecipe.ingredients.map((ing) => {
                        const childItem = itemMap.get(ing.itemId);
                        const childHasSub = getRecipesProducingItem(recipes, ing.itemId).length > 0;
                        return (
                          <div
                            key={ing.id}
                            style={{
                              padding: '6px 8px',
                              borderRadius: 6,
                              background: 'var(--bg-root)',
                              border: '1px solid var(--border)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                            }}
                          >
                            <div className="inline-row" style={{ justifyContent: 'space-between' }}>
                              <button
                                type="button"
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  fontWeight: 600,
                                  fontSize: '0.86rem',
                                  textAlign: 'left',
                                  color: 'var(--text-main)',
                                }}
                                onClick={() => focusNodeForBranching(ing.itemId, true)}
                                title="Abrir este ingrediente para ramificarlo"
                              >
                                {childItem?.name ?? ing.itemId}
                                {childHasSub ? ' ↳' : ''}
                              </button>

                              <div className="inline-row" style={{ gap: 4 }}>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: '2px 6px', fontSize: '0.72rem' }}
                                  title="Ramificar este ingrediente"
                                  onClick={() => focusNodeForBranching(ing.itemId, true)}
                                >
                                  <ArrowRight size={12} /> Ramificar
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  style={{ padding: '2px 6px' }}
                                  title="Quitar esta rama"
                                  disabled={submitting}
                                  onClick={() =>
                                    void runSafely(() =>
                                      onDisconnectBranch(activeRecipe.id, ing.id)
                                    )
                                  }
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            </div>

                            <div className="inline-row" style={{ justifyContent: 'space-between' }}>
                              <div className="stepper">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runSafely(() =>
                                      onUpdateRecipeIngredient({
                                        recipeId: activeRecipe.id,
                                        ingredientId: ing.id,
                                        quantity: Math.max(1, ing.quantity - 1),
                                      })
                                    )
                                  }
                                >
                                  -
                                </button>
                                <span style={{ padding: '2px 8px', fontSize: '0.78rem' }}>
                                  {ing.quantity}×
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runSafely(() =>
                                      onUpdateRecipeIngredient({
                                        recipeId: activeRecipe.id,
                                        ingredientId: ing.id,
                                        quantity: ing.quantity + 1,
                                      })
                                    )
                                  }
                                >
                                  +
                                </button>
                              </div>

                              <button
                                type="button"
                                className={`chip-btn ${ing.role === 'tool' ? 'active' : ''}`}
                                onClick={() =>
                                  void runSafely(() =>
                                    onUpdateRecipeIngredient({
                                      recipeId: activeRecipe.id,
                                      ingredientId: ing.id,
                                      role: ing.role === 'tool' ? 'consumable' : 'tool',
                                    })
                                  )
                                }
                              >
                                {ing.role === 'tool' ? 'Herramienta' : 'Consumible'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Añadir 1 o múltiples ingredientes rápido */}
                <div className="section-box" style={{ marginBottom: 0, borderColor: 'rgba(132,204,22,0.4)' }}>
                  <div className="panel-header" style={{ marginBottom: 6 }}>
                    <div className="section-label" style={{ color: 'var(--lime)', marginBottom: 0 }}>
                      + Añadir ingredientes
                    </div>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => setBulkMode((v) => !v)}
                    >
                      {bulkMode ? 'Modo 1 a 1' : 'Pegar varios'}
                    </button>
                  </div>

                  {!bulkMode ? (
                    <form
                      onSubmit={(e) => void handleAddSingleIngredient(e)}
                      style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                    >
                      <div className="inline-row" style={{ gap: 6 }}>
                        <input
                          ref={ingInputRef}
                          className="input"
                          style={{ flex: 1 }}
                          value={ingQuery}
                          onChange={(e) => setIngQuery(e.target.value)}
                          placeholder="Nombre + Enter (ej. Bucket of Clay)..."
                        />
                        <button
                          type="submit"
                          className="btn btn-lime btn-sm"
                          disabled={!ingQuery.trim() || submitting}
                          title="Añadir rama"
                        >
                          <Plus size={15} />
                        </button>
                      </div>

                      <div className="inline-row" style={{ gap: 6 }}>
                        <input
                          className="input"
                          style={{ width: 64, padding: '4px 6px', fontSize: '0.78rem' }}
                          type="number"
                          min={1}
                          value={ingQty}
                          onChange={(e) => setIngQty(e.target.value)}
                          title="Cantidad"
                        />
                        <select
                          className="select"
                          style={{ flex: 1, padding: '4px 6px', fontSize: '0.78rem' }}
                          value={ingRole}
                          onChange={(e) => setIngRole(e.target.value as IngredientRole)}
                        >
                          <option value="consumable">Consumible</option>
                          <option value="tool">Herramienta</option>
                        </select>
                      </div>

                      <input
                        className="input"
                        style={{ padding: '4px 7px', fontSize: '0.78rem' }}
                        value={ingPurpose}
                        onChange={(e) => setIngPurpose(e.target.value)}
                        placeholder="¿Para qué sirve este input? (opcional)"
                      />

                      {matchingExistingIngredients.length > 0 && (
                        <div>
                          <div className="dim" style={{ fontSize: '0.72rem', marginBottom: 3 }}>
                            Conectar con rama existente:
                          </div>
                          <div className="badge-row">
                            {matchingExistingIngredients.slice(0, 6).map((it) => (
                              <button
                                key={it.id}
                                type="button"
                                className="chip-btn"
                                onClick={(e) => void handleAddSingleIngredient(e, it)}
                              >
                                <Link2 size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                {it.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </form>
                  ) : (
                    <form
                      onSubmit={(e) => void handleAddBulkIngredients(e)}
                      style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                    >
                      <textarea
                        className="textarea"
                        value={bulkText}
                        onChange={(e) => setBulkText(e.target.value)}
                        placeholder={'Uno por línea o separado por comas:\nBucket of Clay\nStone Anvil\n4x Logs\n[tool] Hammer'}
                      />
                      <button
                        type="submit"
                        className="btn btn-lime btn-sm"
                        disabled={!bulkText.trim() || submitting}
                      >
                        <Plus size={14} /> Añadir todas las ramas
                      </button>
                    </form>
                  )}
                </div>

                {/* Mini-resumen de materiales base totales + Fijar como objetivo */}
                {activeRecipe && activeNodePlan && (
                  <div className="section-box" style={{ marginBottom: 0 }}>
                    <div className="panel-header" style={{ marginBottom: 6 }}>
                      <div className="section-label" style={{ color: 'var(--amber)', marginBottom: 0 }}>
                        <Layers size={12} /> Total base para 1×
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                        onClick={() =>
                          void runSafely(async () => {
                            await onCreateObjectiveFromRecipe(activeRecipe);
                            setObjectiveCreatedBanner(
                              `Objetivo "${activeRecipe.title}" añadido en Objetivos.`
                            );
                            window.setTimeout(() => setObjectiveCreatedBanner(''), 3000);
                          })
                        }
                      >
                        <Target size={12} /> Fijar objetivo
                      </button>
                    </div>
                    {activeNodePlan.baseMaterials.length === 0 ? (
                      <div className="dim">Sin materiales base calculados todavía.</div>
                    ) : (
                      <div className="badge-row">
                        {activeNodePlan.baseMaterials.map((m) => {
                          const stock = m.item?.stockCount ?? 0;
                          const ok = stock >= m.totalQuantity;
                          return (
                            <span
                              key={m.itemId}
                              className={`badge ${ok ? 'badge-lime' : ''}`}
                              title={`En base: ${stock}`}
                            >
                              {m.totalQuantity}× {m.item?.name ?? m.itemId}
                              {stock > 0 ? ` (${stock})` : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {activeNodePlan.requiredTools.length > 0 && (
                      <div className="dim" style={{ marginTop: 6 }}>
                        Herramientas:{' '}
                        {activeNodePlan.requiredTools
                          .map((t) => `${t.minQuantity}× ${t.item?.name ?? t.itemId}`)
                          .join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {/* Conectar este nodo hacia arriba (en qué se usa) */}
                <div className="section-box" style={{ marginBottom: 0 }}>
                  <div className="section-label">
                    Usado como ingrediente en ({parentUsagesOfActive.length})
                  </div>
                  {parentUsagesOfActive.length > 0 && (
                    <div className="badge-row" style={{ marginBottom: 8 }}>
                      {parentUsagesOfActive.map((u) => (
                        <button
                          key={`${u.recipe.id}_${u.ingredient.id}`}
                          type="button"
                          className="chip-btn"
                          onClick={() => {
                            if (u.parentItem) focusNodeForBranching(u.parentItem.id, false);
                          }}
                        >
                          {u.parentItem?.name ?? u.recipe.title} ({u.ingredient.quantity}×)
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="inline-row" style={{ gap: 6 }}>
                    <select
                      className="select"
                      style={{ flex: 1, fontSize: '0.78rem', padding: '5px 7px' }}
                      value={connectTargetId}
                      onChange={(e) => setConnectTargetId(e.target.value)}
                    >
                      <option value="">Conectar dentro de otra receta...</option>
                      {items
                        .filter((i) => i.id !== activeItem.id)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                    </select>
                    <input
                      className="input"
                      style={{ width: 52, padding: '4px 6px', fontSize: '0.78rem' }}
                      type="number"
                      min={1}
                      value={connectQty}
                      onChange={(e) => setConnectQty(e.target.value)}
                    />
                    <select
                      className="select"
                      style={{ width: 92, padding: '4px 6px', fontSize: '0.78rem' }}
                      value={connectRole}
                      onChange={(e) => setConnectRole(e.target.value as IngredientRole)}
                    >
                      <option value="consumable">Cons.</option>
                      <option value="tool">Herr.</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!connectTargetId || submitting}
                      onClick={() => {
                        if (!connectTargetId) return;
                        void runSafely(async () => {
                          await onConnectItemToTarget({
                            sourceItemId: activeItem.id,
                            targetParentItemId: connectTargetId,
                            targetCategory: 'Building',
                            quantity: Math.max(1, Math.floor(Number(connectQty) || 1)),
                            role: connectRole,
                            purposeNote: '',
                          });
                          setConnectTargetId('');
                        });
                      }}
                    >
                      <Link2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Acciones de borrado */}
                <div className="inline-row" style={{ justifyContent: 'space-between', gap: 6 }}>
                  {activeRecipe && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={submitting}
                      onClick={() => void runSafely(() => onDeleteRecipe(activeRecipe.id))}
                    >
                      <Trash2 size={13} /> Borrar receta
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={submitting}
                    onClick={() =>
                      void runSafely(async () => {
                        await onDeleteItemCascade(activeItem.id);
                        if (focusItemId === activeItem.id) setFocusItemId(null);
                        if (selectedNodeId === activeItem.id) setSelectedNodeId(null);
                      })
                    }
                  >
                    <Trash2 size={13} /> Eliminar nodo
                  </button>
                </div>
                </>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
