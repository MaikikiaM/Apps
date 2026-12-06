import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Edit3,
  GitBranch,
  Link2,
  Maximize2,
  Network,
  Plus,
  Search,
  Trash2,
  Unlink,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getRecipeCategoryColor, RECIPE_CATEGORIES } from '../constants/presets';
import { normalizeName } from '../engine/craftGraph';
import {
  buildVisualGraph,
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  type VisualGraphEdge,
  type VisualGraphNode,
} from '../engine/visualGraph';
import type { IngredientRole, Item, Recipe } from '../types/models';

interface BranchCanvasViewProps {
  items: Item[];
  recipes: Recipe[];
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

export function BranchCanvasView({
  items,
  recipes,
  onCreateRootNode,
  onAddIngredientBranch,
  onConnectItemToTarget,
  onEditRecipe,
  onEditItem,
  onInspectItem,
  onDisconnectBranch,
  onDeleteRecipe,
  onDeleteItemCascade,
}: BranchCanvasViewProps) {
  const [viewMode, setViewMode] = useState<'branch' | 'network'>('branch');
  const [focusItemId, setFocusItemId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [zoom, setZoom] = useState(1);
  const [recipeOverrides, setRecipeOverrides] = useState<Record<string, string | 'BASE'>>({});

  // Quick root creator
  const [rootName, setRootName] = useState('');
  const [rootCategory, setRootCategory] = useState<string>('Building');
  const [rootPurpose, setRootPurpose] = useState('');
  const [creatingRoot, setCreatingRoot] = useState(false);

  // Active inline panel: branching, connecting, deleting node, or unlinking edge
  const [branchingFromItemId, setBranchingFromItemId] = useState<string | null>(null);
  const [connectingFromItemId, setConnectingFromItemId] = useState<string | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<VisualGraphEdge | null>(null);

  // Inline branch inputs
  const [branchParentCategory, setBranchParentCategory] = useState<string>('Crafting');
  const [ingQuery, setIngQuery] = useState('');
  const [ingQty, setIngQty] = useState('1');
  const [ingRole, setIngRole] = useState<IngredientRole>('consumable');
  const [ingPurpose, setIngPurpose] = useState('');
  const [submittingBranch, setSubmittingBranch] = useState(false);

  // Connect-to-other-branch inputs
  const [targetQuery, setTargetQuery] = useState('');
  const [selectedTargetItemId, setSelectedTargetItemId] = useState('');
  const [targetCategory, setTargetCategory] = useState<string>('Building');
  const [connectQty, setConnectQty] = useState('1');
  const [connectRole, setConnectRole] = useState<IngredientRole>('consumable');
  const [connectPurpose, setConnectPurpose] = useState('');

  // Panning by dragging background
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Determine available root candidates (prefer items that have recipes, optionally filtered by category)
  const rootCandidates = useMemo(() => {
    const matchingRecipes = recipes.filter(
      (r) => categoryFilter === 'ALL' || normalizeName(r.category || 'Crafting') === normalizeName(categoryFilter)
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
        recipeOverridesByItem: recipeOverrides,
      }),
    [items, recipes, viewMode, effectiveFocusId, recipeOverrides]
  );

  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes]
  );

  const branchingParentNode = branchingFromItemId ? nodeById.get(branchingFromItemId) : undefined;
  const connectingSourceNode = connectingFromItemId ? nodeById.get(connectingFromItemId) : undefined;
  const deletingNode = deletingItemId ? nodeById.get(deletingItemId) : undefined;
  const incomingEdgesForDeletingNode = useMemo(
    () =>
      deletingItemId
        ? graph.edges.filter((e) => e.toItemId === deletingItemId)
        : [],
    [deletingItemId, graph.edges]
  );

  const matchingExistingIngredients = useMemo(() => {
    const q = normalizeName(ingQuery);
    return items
      .filter((i) => i.id !== branchingFromItemId)
      .filter((i) => !q || i.normalizedName.includes(q))
      .slice(0, 8);
  }, [items, ingQuery, branchingFromItemId]);

  const matchingTargetNodes = useMemo(() => {
    const q = normalizeName(targetQuery);
    return items
      .filter((i) => i.id !== connectingFromItemId)
      .filter((i) => !q || i.normalizedName.includes(q))
      .slice(0, 10);
  }, [items, targetQuery, connectingFromItemId]);

  const usedCategories = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      if (r.category) set.add(r.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [recipes]);

  async function handleCreateRoot(e: FormEvent) {
    e.preventDefault();
    const trimmed = rootName.trim();
    if (!trimmed || creatingRoot) return;
    setCreatingRoot(true);
    try {
      const newId = await onCreateRootNode({
        name: trimmed,
        category: rootCategory,
        outputPurpose: rootPurpose.trim(),
      });
      setFocusItemId(newId);
      setSelectedNodeId(newId);
      setViewMode('branch');
      setBranchingFromItemId(newId);
      setBranchParentCategory(rootCategory);
      setRootName('');
      setRootPurpose('');
    } finally {
      setCreatingRoot(false);
    }
  }

  function openBranchComposer(node: VisualGraphNode) {
    setConnectingFromItemId(null);
    setDeletingItemId(null);
    setSelectedEdge(null);
    setBranchingFromItemId(node.id);
    setSelectedNodeId(node.id);
    setBranchParentCategory(node.activeRecipe?.category || 'Crafting');
    setIngQuery('');
    setIngQty('1');
    setIngRole('consumable');
    setIngPurpose('');
  }

  function openConnectComposer(node: VisualGraphNode) {
    setBranchingFromItemId(null);
    setDeletingItemId(null);
    setSelectedEdge(null);
    setConnectingFromItemId(node.id);
    setSelectedNodeId(node.id);
    setTargetQuery('');
    setSelectedTargetItemId('');
    setTargetCategory('Building');
    setConnectQty('1');
    setConnectRole('consumable');
    setConnectPurpose('');
  }

  function openDeletePanel(node: VisualGraphNode) {
    setBranchingFromItemId(null);
    setConnectingFromItemId(null);
    setSelectedEdge(null);
    setDeletingItemId(node.id);
    setSelectedNodeId(node.id);
  }

  async function handleSubmitBranch(e: FormEvent, existingItem?: Item) {
    e.preventDefault();
    if (!branchingFromItemId || submittingBranch) return;
    const nameToUse = existingItem?.name ?? ingQuery.trim();
    if (!nameToUse) return;

    setSubmittingBranch(true);
    try {
      const childId = await onAddIngredientBranch({
        parentItemId: branchingFromItemId,
        parentCategory: branchParentCategory,
        ingredientName: nameToUse,
        existingIngredientItemId: existingItem?.id,
        quantity: Math.max(1, Math.floor(Number(ingQty) || 1)),
        role: ingRole,
        purposeNote: ingPurpose.trim(),
      });
      setIngQuery('');
      setIngQty('1');
      setIngPurpose('');
      setSelectedNodeId(childId);
    } finally {
      setSubmittingBranch(false);
    }
  }

  async function handleSubmitConnect(e: FormEvent) {
    e.preventDefault();
    if (!connectingFromItemId || !selectedTargetItemId || submittingBranch) return;
    setSubmittingBranch(true);
    try {
      await onConnectItemToTarget({
        sourceItemId: connectingFromItemId,
        targetParentItemId: selectedTargetItemId,
        targetCategory,
        quantity: Math.max(1, Math.floor(Number(connectQty) || 1)),
        role: connectRole,
        purposeNote: connectPurpose.trim(),
      });
      setConnectingFromItemId(null);
      setFocusItemId(selectedTargetItemId);
      setSelectedNodeId(selectedTargetItemId);
    } finally {
      setSubmittingBranch(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Barra superior: crear raíz rápido + controles del mapa */}
      <div className="panel" style={{ padding: 12 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* Crear nodo raíz al vuelo */}
          <form onSubmit={(e) => void handleCreateRoot(e)} className="inline-row" style={{ flex: 1 }}>
            <select
              className="select"
              style={{ width: 150 }}
              value={rootCategory}
              onChange={(e) => setRootCategory(e.target.value)}
              title="Categoría estilo Project Zomboid"
            >
              {RECIPE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              className="input"
              style={{ flex: 1, minWidth: 180 }}
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              placeholder="Nuevo nodo raíz (ej. Primitive Forge)..."
            />
            <input
              className="input"
              style={{ flex: 1, minWidth: 160 }}
              value={rootPurpose}
              onChange={(e) => setRootPurpose(e.target.value)}
              placeholder="¿Para qué sirve este output? (opcional)"
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!rootName.trim() || creatingRoot}
            >
              <Plus size={15} /> Partir de aquí
            </button>
          </form>
        </div>

        {/* Controles de vista, categoría y zoom */}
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
                style={{ width: 'auto', minWidth: 190 }}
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
          </div>

          <div className="inline-row">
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
            <button type="button" className="btn btn-sm" onClick={() => setZoom(1)}>
              <Maximize2 size={13} /> 100%
            </button>
          </div>
        </div>
      </div>

      {/* Panel para conectar una rama existente como input de otra receta/rama */}
      {connectingFromItemId && connectingSourceNode && (
        <div
          className="panel"
          style={{
            borderColor: 'var(--amber)',
            background: 'rgba(30, 24, 16, 0.96)',
          }}
        >
          <div className="panel-header" style={{ marginBottom: 8 }}>
            <div className="inline-row">
              <span className="badge badge-amber">Conectar rama</span>
              <strong>{connectingSourceNode.item.name}</strong>
              <span className="dim">se usará dentro de otra receta / nodo:</span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConnectingFromItemId(null)}
            >
              <X size={14} /> Cerrar
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmitConnect(e)} className="form-grid">
            <div className="form-field">
              <label className="field-label">Buscar nodo destino</label>
              <div className="search-box" style={{ marginBottom: 4 }}>
                <Search size={14} />
                <input
                  className="input"
                  value={targetQuery}
                  onChange={(e) => setTargetQuery(e.target.value)}
                  placeholder="Filtrar nodos existentes..."
                />
              </div>
              <select
                className="select"
                value={selectedTargetItemId}
                onChange={(e) => setSelectedTargetItemId(e.target.value)}
              >
                <option value="">-- Elige receta / nodo destino --</option>
                {matchingTargetNodes.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="field-label">Categoría si destino aún no tenía receta</label>
              <select
                className="select"
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value)}
              >
                {RECIPE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="field-label">Rol y cantidad</label>
              <div className="inline-row">
                <select
                  className="select"
                  style={{ flex: 1 }}
                  value={connectRole}
                  onChange={(e) => setConnectRole(e.target.value as IngredientRole)}
                >
                  <option value="consumable">Consumible</option>
                  <option value="tool">Herramienta</option>
                </select>
                <input
                  className="input"
                  style={{ width: 80 }}
                  type="number"
                  min={1}
                  value={connectQty}
                  onChange={(e) => setConnectQty(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field">
              <label className="field-label">Para qué sirve en ese destino</label>
              <div className="inline-row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={connectPurpose}
                  onChange={(e) => setConnectPurpose(e.target.value)}
                  placeholder="Opcional..."
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!selectedTargetItemId || submittingBranch}
                >
                  <Link2 size={15} /> Conectar
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Panel para borrar/desconectar una rama o nodo */}
      {deletingItemId && deletingNode && (
        <div
          className="panel"
          style={{
            borderColor: 'var(--rose)',
            background: 'rgba(34, 18, 22, 0.96)',
          }}
        >
          <div className="panel-header" style={{ marginBottom: 8 }}>
            <div className="inline-row">
              <span className="badge badge-rose">Borrar / Desconectar</span>
              <strong>{deletingNode.item.name}</strong>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setDeletingItemId(null)}
            >
              <X size={14} /> Cancelar
            </button>
          </div>

          <div className="inline-row" style={{ gap: 8 }}>
            {incomingEdgesForDeletingNode.map((edge) => {
              const parent = nodeById.get(edge.fromItemId);
              return (
                <button
                  key={edge.id}
                  type="button"
                  className="btn btn-sm"
                  disabled={submittingBranch}
                  onClick={() => {
                    setSubmittingBranch(true);
                    void onDisconnectBranch(edge.recipeId, edge.ingredientId).finally(() => {
                      setSubmittingBranch(false);
                      setDeletingItemId(null);
                    });
                  }}
                >
                  <Unlink size={14} /> Quitar de {parent?.item.name ?? 'receta padre'}
                </button>
              );
            })}

            {deletingNode.activeRecipe && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={submittingBranch}
                onClick={() => {
                  const recId = deletingNode.activeRecipe!.id;
                  setSubmittingBranch(true);
                  void onDeleteRecipe(recId).finally(() => {
                    setSubmittingBranch(false);
                    setDeletingItemId(null);
                  });
                }}
              >
                <Trash2 size={14} /> Borrar receta (mantener objeto)
              </button>
            )}

            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={submittingBranch}
              onClick={() => {
                setSubmittingBranch(true);
                void onDeleteItemCascade(deletingNode.id).finally(() => {
                  setSubmittingBranch(false);
                  setDeletingItemId(null);
                  if (focusItemId === deletingNode.id) setFocusItemId(null);
                });
              }}
            >
              <Trash2 size={14} /> Eliminar nodo por completo
            </button>
          </div>
        </div>
      )}

      {/* Panel al pulsar un cable de conexión entre dos nodos */}
      {selectedEdge && (
        <div
          className="panel"
          style={{
            borderColor: 'var(--amber)',
            background: 'rgba(28, 22, 14, 0.96)',
          }}
        >
          <div className="inline-row" style={{ justifyContent: 'space-between' }}>
            <div className="inline-row">
              <span className="badge badge-amber">Rama seleccionada</span>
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
                disabled={submittingBranch}
                onClick={() => {
                  setSubmittingBranch(true);
                  void onDisconnectBranch(selectedEdge.recipeId, selectedEdge.ingredientId).finally(
                    () => {
                      setSubmittingBranch(false);
                      setSelectedEdge(null);
                    }
                  );
                }}
              >
                <Unlink size={14} /> Quitar esta rama
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSelectedEdge(null)}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lienzo visual de ramas */}
      {items.length === 0 ? (
        <div className="empty-state">
          <h2 style={{ marginTop: 0 }}>Empieza tu primer árbol por ramas (0 spoilers)</h2>
          <p className="muted" style={{ maxWidth: 560, margin: '0 auto' }}>
            Escribe arriba por ejemplo <strong>Primitive Forge</strong> con categoría{' '}
            <strong>Building</strong> y pulsa <strong>Partir de aquí</strong>. Luego pulsa{' '}
            <strong>+ Ramificar</strong> en el nodo para ir sacando{' '}
            <em>Bucket of Clay</em>, <em>Stone Anvil</em> y sus sub-ramas al instante.
          </p>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="branch-canvas-viewport"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('.canvas-node')) return;
            const el = scrollContainerRef.current;
            if (!el) return;
            dragState.current = {
              active: true,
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
            scrollContainerRef.current.scrollLeft = dragState.current.scrollLeft - dx;
            scrollContainerRef.current.scrollTop = dragState.current.scrollTop - dy;
          }}
          onMouseUp={() => {
            dragState.current.active = false;
          }}
          onMouseLeave={() => {
            dragState.current.active = false;
          }}
        >
          <div
            className="branch-canvas-stage"
            style={{
              width: (graph.width + (branchingParentNode ? 340 : 0)) * zoom,
              height: (graph.height + (branchingParentNode ? 200 : 0)) * zoom,
            }}
          >
            <div
              style={{
                position: 'relative',
                width: graph.width + (branchingParentNode ? 340 : 0),
                height: graph.height + (branchingParentNode ? 200 : 0),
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
                    selectedNodeId === edge.fromItemId ||
                    selectedNodeId === edge.toItemId;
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
                        setBranchingFromItemId(null);
                        setConnectingFromItemId(null);
                        setDeletingItemId(null);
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
                const cat = node.activeRecipe?.category || (node.item.isBaseResource ? 'Base' : 'Sin receta');
                const catColor = node.activeRecipe
                  ? getRecipeCategoryColor(node.activeRecipe.category)
                  : '#64748b';
                const isSelected = selectedNodeId === node.id;
                const isFocus = effectiveFocusId === node.id && viewMode === 'branch';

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
                    }}
                    onClick={() => setSelectedNodeId(node.id)}
                  >
                    <button
                      type="button"
                      className="node-add-handle"
                      title="Añadir ingrediente / rama aquí (+)"
                      onClick={(e) => {
                        e.stopPropagation();
                        openBranchComposer(node);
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
                        height: 32,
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
                        : 'Sin receta aún — pulsa + Ramificar'}
                    </div>

                    {/* Switch rápido si tiene >1 receta */}
                    {node.availableRecipes.length > 1 && (
                      <select
                        className="select"
                        style={{ marginTop: 4, padding: '2px 6px', fontSize: '0.72rem' }}
                        value={recipeOverrides[node.id] ?? 'AUTO'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRecipeOverrides((prev) => {
                            const next = { ...prev };
                            if (val === 'AUTO') delete next[node.id];
                            else next[node.id] = val;
                            return next;
                          });
                        }}
                      >
                        <option value="AUTO">Auto ({node.availableRecipes[0]?.title})</option>
                        {node.availableRecipes.map((r) => (
                          <option key={r.id} value={r.id}>
                            [{r.category}] {r.title}
                          </option>
                        ))}
                        <option value="BASE">Ocultar sub-ramas</option>
                      </select>
                    )}

                    {/* Acciones sobre la rama */}
                    <div
                      className="inline-row"
                      style={{ marginTop: 7, justifyContent: 'space-between', gap: 4 }}
                    >
                      <button
                        type="button"
                        className="btn btn-lime btn-sm"
                        style={{ padding: '3px 7px', fontSize: '0.73rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openBranchComposer(node);
                        }}
                        title="Añadir ingrediente o sub-rama aquí"
                      >
                        <Plus size={12} /> Ramificar
                      </button>

                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '3px 7px', fontSize: '0.73rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openConnectComposer(node);
                        }}
                        title="Conectar este nodo como input de otra receta"
                      >
                        <Link2 size={12} /> Conectar
                      </button>

                      <div className="inline-row" style={{ gap: 3 }}>
                        {viewMode === 'network' && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '3px 6px' }}
                            title="Enfocar rama desde aquí"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFocusItemId(node.id);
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
                          title={node.activeRecipe ? 'Editar receta' : 'Editar objeto'}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (node.activeRecipe) onEditRecipe(node.activeRecipe);
                            else onEditItem(node.item);
                          }}
                        >
                          <Edit3 size={12} />
                        </button>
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
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ padding: '3px 6px' }}
                          title="Desconectar o borrar rama"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDeletePanel(node);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Popover "+" directo junto al nodo para encadenar ingredientes con Enter */}
              {branchingFromItemId && branchingParentNode && (
                <div
                  className="node-quick-popover"
                  style={{
                    left: branchingParentNode.x + GRAPH_NODE_WIDTH + 22,
                    top: Math.max(12, branchingParentNode.y - 8),
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="panel-header" style={{ marginBottom: 6 }}>
                    <span className="badge badge-lime">
                      + Rama en {branchingParentNode.item.name}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '2px 6px' }}
                      onClick={() => setBranchingFromItemId(null)}
                      aria-label="Cerrar"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => void handleSubmitBranch(e)}
                    style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                  >
                    {!branchingParentNode.activeRecipe && (
                      <select
                        className="select"
                        style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                        value={branchParentCategory}
                        onChange={(e) => setBranchParentCategory(e.target.value)}
                      >
                        {RECIPE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            Categoría: {c}
                          </option>
                        ))}
                      </select>
                    )}

                    <div className="inline-row" style={{ gap: 6 }}>
                      <input
                        className="input"
                        style={{ flex: 1, padding: '6px 8px', fontSize: '0.84rem' }}
                        value={ingQuery}
                        onChange={(e) => setIngQuery(e.target.value)}
                        placeholder="Ingrediente + Enter..."
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="btn btn-lime btn-sm"
                        disabled={!ingQuery.trim() || submittingBranch}
                        title="Añadir rama"
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    <div className="inline-row" style={{ gap: 6 }}>
                      <input
                        className="input"
                        style={{ width: 58, padding: '4px 6px', fontSize: '0.78rem' }}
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
                      style={{ padding: '4px 7px', fontSize: '0.77rem' }}
                      value={ingPurpose}
                      onChange={(e) => setIngPurpose(e.target.value)}
                      placeholder="¿Para qué sirve este input? (opcional)"
                    />
                  </form>

                  {matchingExistingIngredients.length > 0 && (
                    <div style={{ marginTop: 6 }}>
                      <div className="dim" style={{ fontSize: '0.71rem', marginBottom: 3 }}>
                        Conectar existente:
                      </div>
                      <div className="badge-row">
                        {matchingExistingIngredients.slice(0, 5).map((it) => (
                          <button
                            key={it.id}
                            type="button"
                            className="chip-btn"
                            onClick={(e) => void handleSubmitBranch(e, it)}
                          >
                            <Link2 size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                            {it.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
