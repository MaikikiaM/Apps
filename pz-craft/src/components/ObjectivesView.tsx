import { useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Circle, Layers, Plus, Target, Trash2, Wrench } from 'lucide-react';
import { buildCraftPlan, createId, getItemMap } from '../engine/craftGraph';
import type { CraftObjective, Item, ObjectiveManualCheck, Recipe } from '../types/models';

interface ObjectivesViewProps {
  objectives: CraftObjective[];
  items: Item[];
  recipes: Recipe[];
  onSaveObjective: (obj: CraftObjective) => Promise<void>;
  onDeleteObjective: (objectiveId: string) => Promise<void>;
}

export function ObjectivesView({
  objectives,
  items,
  recipes,
  onSaveObjective,
  onDeleteObjective,
}: ObjectivesViewProps) {
  const [mode, setMode] = useState<'recipe' | 'manual'>('recipe');
  const [selectedRecipeId, setSelectedRecipeId] = useState(recipes[0]?.id ?? '');
  const [targetQty, setTargetQty] = useState('1');
  const [customTitle, setCustomTitle] = useState('');
  const [manualItemsText, setManualItemsText] = useState('');
  const [saving, setSaving] = useState(false);

  const itemMap = useMemo(() => getItemMap(items), [items]);
  const recipeMap = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  async function handleCreateObjective(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const now = Date.now();
    if (mode === 'recipe') {
      const recId = selectedRecipeId || recipes[0]?.id;
      const rec = recId ? recipeMap.get(recId) : undefined;
      if (!rec) return;
      const qty = Math.max(1, Math.floor(Number(targetQty) || 1));
      const newObj: CraftObjective = {
        id: createId('obj'),
        title: customTitle.trim() || `${qty}× ${rec.title}`,
        recipeId: rec.id,
        targetQty: qty,
        collectedByItem: {},
        manualChecks: [],
        completed: false,
        notes: '',
        createdAt: now,
        updatedAt: now,
      };
      setSaving(true);
      try {
        await onSaveObjective(newObj);
        setCustomTitle('');
        setTargetQty('1');
      } finally {
        setSaving(false);
      }
      return;
    }

    const title = customTitle.trim();
    if (!title) return;
    const checks: ObjectiveManualCheck[] = manualItemsText
      .split(/\r?\n|,/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const m = line.match(/^(\d+)\s*[x×]\s+(.+)$/i);
        return {
          id: createId('chk'),
          label: m ? m[2].trim() : line,
          targetQty: m ? Math.max(1, Number(m[1]) || 1) : 1,
          collectedQty: 0,
        };
      });

    const newObj: CraftObjective = {
      id: createId('obj'),
      title,
      targetQty: 1,
      collectedByItem: {},
      manualChecks: checks,
      completed: false,
      notes: '',
      createdAt: now,
      updatedAt: now,
    };
    setSaving(true);
    try {
      await onSaveObjective(newObj);
      setCustomTitle('');
      setManualItemsText('');
    } finally {
      setSaving(false);
    }
  }

  async function updateCollectedForItem(obj: CraftObjective, itemId: string, nextQty: number) {
    await onSaveObjective({
      ...obj,
      collectedByItem: {
        ...obj.collectedByItem,
        [itemId]: Math.max(0, Math.floor(nextQty) || 0),
      },
      updatedAt: Date.now(),
    });
  }

  async function updateManualCheckQty(obj: CraftObjective, checkId: string, nextQty: number) {
    await onSaveObjective({
      ...obj,
      manualChecks: obj.manualChecks.map((c) =>
        c.id === checkId ? { ...c, collectedQty: Math.max(0, Math.floor(nextQty) || 0) } : c
      ),
      updatedAt: Date.now(),
    });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Crear objetivo */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Target size={18} style={{ color: 'var(--amber)' }} />
            Objetivos compartidos (qué estamos buscando / montando)
          </h2>
          <div className="nav-tabs">
            <button
              type="button"
              className={`tab-btn ${mode === 'recipe' ? 'active' : ''}`}
              onClick={() => setMode('recipe')}
            >
              Desde receta
            </button>
            <button
              type="button"
              className={`tab-btn ${mode === 'manual' ? 'active' : ''}`}
              onClick={() => setMode('manual')}
            >
              Checklist manual
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleCreateObjective(e)} className="form-grid">
          {mode === 'recipe' ? (
            <>
              <div className="form-field">
                <label className="field-label">Receta objetivo</label>
                <select
                  className="select"
                  value={selectedRecipeId || recipes[0]?.id || ''}
                  onChange={(e) => setSelectedRecipeId(e.target.value)}
                >
                  {recipes.length === 0 ? (
                    <option value="">-- Crea primero alguna receta en el mapa --</option>
                  ) : (
                    recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        [{r.category}] {r.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="form-field">
                <label className="field-label">Cantidad objetivo + título opcional</label>
                <div className="inline-row">
                  <input
                    className="input"
                    style={{ width: 76 }}
                    type="number"
                    min={1}
                    value={targetQty}
                    onChange={(e) => setTargetQty(e.target.value)}
                  />
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Título opcional..."
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={recipes.length === 0 || saving}
                  >
                    <Plus size={15} /> Fijar objetivo
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="form-field">
                <label className="field-label">Nombre del objetivo *</label>
                <input
                  className="input"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Ej. Montar zona de generadores..."
                />
              </div>
              <div className="form-field">
                <label className="field-label">Cosas que hacen falta (una por línea)</label>
                <div className="inline-row">
                  <textarea
                    className="textarea"
                    style={{ flex: 1, minHeight: 54 }}
                    value={manualItemsText}
                    onChange={(e) => setManualItemsText(e.target.value)}
                    placeholder={'Ej:\n1x Generador\n4x Bidón gasolina'}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!customTitle.trim() || saving}
                  >
                    <Plus size={15} /> Crear
                  </button>
                </div>
              </div>
            </>
          )}
        </form>
      </div>

      {/* Listado de objetivos */}
      {objectives.length === 0 ? (
        <div className="empty-state">
          <h3 style={{ marginTop: 0 }}>Sin objetivos activos todavía</h3>
          <p className="muted" style={{ maxWidth: 520, margin: '0 auto' }}>
            Fija arriba una receta (ej. <strong>Primitive Forge</strong>) o créalo directamente desde
            el Inspector del Mapa de Ramas para ir marcando en tiempo real cuánto lleváis de cada
            material.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {objectives.map((obj) => {
            const linkedRecipe = obj.recipeId ? recipeMap.get(obj.recipeId) : undefined;
            const plan = linkedRecipe
              ? buildCraftPlan({
                  rootRecipeId: linkedRecipe.id,
                  targetQuantity: obj.targetQty,
                  items,
                  recipes,
                })
              : null;

            const baseRows = plan?.baseMaterials ?? [];
            const totalItemsCount = baseRows.length + obj.manualChecks.length;
            const doneCount =
              baseRows.filter((m) => (obj.collectedByItem[m.itemId] ?? 0) >= m.totalQuantity)
                .length +
              obj.manualChecks.filter((c) => c.collectedQty >= c.targetQty).length;

            return (
              <div
                key={obj.id}
                className="panel"
                style={{
                  borderColor: obj.completed ? 'rgba(132, 204, 22, 0.5)' : undefined,
                  opacity: obj.completed ? 0.78 : 1,
                }}
              >
                <div className="panel-header" style={{ flexWrap: 'wrap' }}>
                  <div className="inline-row">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        void onSaveObjective({
                          ...obj,
                          completed: !obj.completed,
                          updatedAt: Date.now(),
                        })
                      }
                      title={obj.completed ? 'Reabrir objetivo' : 'Marcar completado'}
                    >
                      {obj.completed ? (
                        <CheckCircle2 size={16} style={{ color: 'var(--lime)' }} />
                      ) : (
                        <Circle size={16} />
                      )}
                      {obj.completed ? 'Completado' : 'Activo'}
                    </button>
                    <h3 style={{ margin: 0, fontSize: '1.08rem' }}>{obj.title}</h3>
                    {totalItemsCount > 0 && (
                      <span
                        className={`badge ${
                          doneCount === totalItemsCount ? 'badge-lime' : 'badge-amber'
                        }`}
                      >
                        {doneCount} / {totalItemsCount} listos
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void onDeleteObjective(obj.id)}
                  >
                    <Trash2 size={14} /> Eliminar
                  </button>
                </div>

                {plan && (
                  <div className="summary-grid" style={{ marginBottom: 0 }}>
                    <div className="section-box" style={{ marginBottom: 0 }}>
                      <div className="section-label" style={{ color: 'var(--lime)' }}>
                        <Layers size={13} /> Materiales base necesarios
                      </div>
                      {plan.baseMaterials.length === 0 ? (
                        <div className="dim">Esta receta no tiene materiales base registrados.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {plan.baseMaterials.map((mat) => {
                            const carried = obj.collectedByItem[mat.itemId] ?? 0;
                            const inBase = itemMap.get(mat.itemId)?.stockCount ?? 0;
                            const done = carried >= mat.totalQuantity;

                            return (
                              <div
                                key={mat.itemId}
                                className="inline-row"
                                style={{
                                  justifyContent: 'space-between',
                                  padding: '6px 8px',
                                  borderRadius: 6,
                                  background: 'var(--bg-root)',
                                  border: `1px solid ${
                                    done ? 'rgba(132, 204, 22, 0.5)' : 'var(--border)'
                                  }`,
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                                    {mat.item?.name ?? mat.itemId}
                                  </div>
                                  <div className="dim">
                                    Llevamos: <strong>{carried}</strong> / {mat.totalQuantity}
                                    {inBase > 0 ? ` · En base: ${inBase}` : ''}
                                  </div>
                                </div>

                                <div className="inline-row" style={{ gap: 5 }}>
                                  {inBase > 0 && carried !== Math.min(mat.totalQuantity, inBase) && (
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      title="Copiar stock de la base"
                                      onClick={() =>
                                        void updateCollectedForItem(
                                          obj,
                                          mat.itemId,
                                          Math.min(mat.totalQuantity, inBase)
                                        )
                                      }
                                    >
                                      = Base
                                    </button>
                                  )}
                                  <div className="stepper">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void updateCollectedForItem(obj, mat.itemId, carried - 1)
                                      }
                                    >
                                      -
                                    </button>
                                    <span>{carried}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void updateCollectedForItem(obj, mat.itemId, carried + 1)
                                      }
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="section-box" style={{ marginBottom: 0 }}>
                      <div className="section-label" style={{ color: 'var(--cyan)' }}>
                        <Wrench size={13} /> Herramientas necesarias
                      </div>
                      {plan.requiredTools.length === 0 ? (
                        <div className="dim">No requiere herramientas registradas.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {plan.requiredTools.map((tool) => {
                            const carried = obj.collectedByItem[tool.itemId] ?? 0;
                            const inBase = itemMap.get(tool.itemId)?.stockCount ?? 0;
                            const hasTool = carried >= tool.minQuantity || inBase >= tool.minQuantity;
                            return (
                              <div
                                key={tool.itemId}
                                className="inline-row"
                                style={{
                                  justifyContent: 'space-between',
                                  padding: '6px 8px',
                                  borderRadius: 6,
                                  background: 'var(--bg-root)',
                                  border: `1px solid ${
                                    hasTool ? 'rgba(56, 189, 248, 0.5)' : 'var(--border)'
                                  }`,
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                                    {tool.minQuantity}× {tool.item?.name ?? tool.itemId}
                                  </div>
                                  <div className="dim">
                                    En base: {inBase} · Confirmadas: {carried}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className={`chip-btn ${carried >= tool.minQuantity ? 'active' : ''}`}
                                  onClick={() =>
                                    void updateCollectedForItem(
                                      obj,
                                      tool.itemId,
                                      carried >= tool.minQuantity ? 0 : tool.minQuantity
                                    )
                                  }
                                >
                                  {carried >= tool.minQuantity ? 'Lista ✓' : 'Marcar'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {obj.manualChecks.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: plan ? 10 : 0 }}>
                    {obj.manualChecks.map((chk) => {
                      const done = chk.collectedQty >= chk.targetQty;
                      return (
                        <div
                          key={chk.id}
                          className="inline-row"
                          style={{
                            justifyContent: 'space-between',
                            padding: '6px 8px',
                            borderRadius: 6,
                            background: 'var(--bg-root)',
                            border: `1px solid ${done ? 'rgba(132, 204, 22, 0.5)' : 'var(--border)'}`,
                          }}
                        >
                          <span>
                            <strong>{chk.label}</strong> ({chk.collectedQty} / {chk.targetQty})
                          </span>
                          <div className="stepper">
                            <button
                              type="button"
                              onClick={() =>
                                void updateManualCheckQty(obj, chk.id, chk.collectedQty - 1)
                              }
                            >
                              -
                            </button>
                            <span>{chk.collectedQty}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void updateManualCheckQty(obj, chk.id, chk.collectedQty + 1)
                              }
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
