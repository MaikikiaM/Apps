import { useState, type FormEvent } from 'react';
import { Link2, Plus, Trash2, X } from 'lucide-react';
import { INPUT_USE_SUGGESTIONS, RECIPE_CATEGORIES } from '../constants/presets';
import { createId, normalizeName } from '../engine/craftGraph';
import type { IngredientRole, Item } from '../types/models';

export interface DraftIngredientRow {
  key: string;
  name: string;
  existingItemId?: string;
  quantity: number;
  role: IngredientRole;
  purposeNote: string;
}

export interface CreateItemWithIngredientsPayload {
  name: string;
  category: string;
  outputPurpose: string;
  inputUses: string[];
  isBaseResource: boolean;
  ingredients: DraftIngredientRow[];
}

interface UnifiedItemCreatorModalProps {
  items: Item[];
  onCreate: (payload: CreateItemWithIngredientsPayload) => Promise<void>;
  onClose: () => void;
}

export function UnifiedItemCreatorModal({
  items,
  onCreate,
  onClose,
}: UnifiedItemCreatorModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Building');
  const [outputPurpose, setOutputPurpose] = useState('');
  const [inputUses, setInputUses] = useState<string[]>([]);
  const [customInputUse, setCustomInputUse] = useState('');
  const [isBaseResource, setIsBaseResource] = useState(false);

  const [ingredients, setIngredients] = useState<DraftIngredientRow[]>([
    { key: createId('row'), name: '', quantity: 1, role: 'consumable', purposeNote: '' },
  ]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function toggleInputUse(val: string) {
    setInputUses((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));
  }

  function addRow() {
    setIngredients((prev) => [
      ...prev,
      { key: createId('row'), name: '', quantity: 1, role: 'consumable', purposeNote: '' },
    ]);
  }

  function updateRow(idx: number, patch: Partial<DraftIngredientRow>) {
    setIngredients((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  }

  function removeRow(idx: number) {
    setIngredients((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('El nombre del ítem es obligatorio.');
      return;
    }

    const validIngredients = ingredients
      .map((r) => ({ ...r, name: r.name.trim() }))
      .filter((r) => r.name.length > 0);

    setError('');
    setSaving(true);
    try {
      await onCreate({
        name: trimmed,
        category: category.trim() || 'Crafting',
        outputPurpose: outputPurpose.trim(),
        inputUses,
        isBaseResource: validIngredients.length > 0 ? false : isBaseResource,
        ingredients: validIngredients,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el ítem.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <h2 className="panel-title">Nuevo ítem / receta (con múltiples ingredientes)</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <div className="form-field">
              <label className="field-label">Nombre del ítem *</label>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Primitive Forge / Bucket of Clay..."
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="field-label">Categoría (estilo Project Zomboid)</label>
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                {RECIPE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field full">
              <label className="field-label">¿Para qué sirve este Output? (opcional)</label>
              <input
                className="input"
                value={outputPurpose}
                onChange={(e) => setOutputPurpose(e.target.value)}
                placeholder="Ej. Permite forjar herramientas de metal / Contenedor de arcilla..."
              />
            </div>

            <div className="form-field full">
              <label className="field-label">¿Para qué sirve como Input / uso directo? (opcional)</label>
              <div className="badge-row" style={{ marginBottom: 6 }}>
                {INPUT_USE_SUGGESTIONS.slice(0, 6).map((u) => (
                  <button
                    key={u}
                    type="button"
                    className={`chip-btn ${inputUses.includes(u) ? 'active' : ''}`}
                    onClick={() => toggleInputUse(u)}
                  >
                    {u}
                  </button>
                ))}
                {inputUses
                  .filter((u) => !(INPUT_USE_SUGGESTIONS as readonly string[]).includes(u))
                  .map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="chip-btn active"
                      onClick={() => toggleInputUse(c)}
                    >
                      {c} ×
                    </button>
                  ))}
              </div>
              <div className="inline-row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={customInputUse}
                  onChange={(e) => setCustomInputUse(e.target.value)}
                  placeholder="Añadir etiqueta de uso como input..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && customInputUse.trim()) {
                      e.preventDefault();
                      const val = customInputUse.trim();
                      if (!inputUses.includes(val)) setInputUses((p) => [...p, val]);
                      setCustomInputUse('');
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const val = customInputUse.trim();
                    if (!val) return;
                    if (!inputUses.includes(val)) setInputUses((p) => [...p, val]);
                    setCustomInputUse('');
                  }}
                >
                  <Plus size={13} /> Añadir
                </button>
              </div>
            </div>
          </div>

          <div className="section-box" style={{ marginBottom: 0 }}>
            <div className="panel-header" style={{ marginBottom: 8 }}>
              <div>
                <div className="section-label" style={{ color: 'var(--lime)', marginBottom: 2 }}>
                  Ingredientes / Ramas salientes (opcional: pon 0 o tantos como quieras)
                </div>
                <div className="dim">
                  Cada ingrediente que añadas aquí creará una rama propia en el mapa para poder
                  seguir ramificándolo después.
                </div>
              </div>
              <button type="button" className="btn btn-lime btn-sm" onClick={addRow}>
                <Plus size={14} /> Añadir ingrediente
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ingredients.map((row, idx) => {
                const q = normalizeName(row.name);
                const suggestions = q
                  ? items
                      .filter(
                        (it) =>
                          it.normalizedName.includes(q) &&
                          it.normalizedName !== normalizeName(name)
                      )
                      .slice(0, 4)
                  : [];

                return (
                  <div
                    key={row.key}
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      background: 'var(--bg-root)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div className="inline-row">
                      <input
                        className="input"
                        style={{ flex: 2, minWidth: 160 }}
                        value={row.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          const exact = items.find(
                            (it) => it.normalizedName === normalizeName(val)
                          );
                          updateRow(idx, {
                            name: val,
                            existingItemId: exact?.id,
                          });
                        }}
                        placeholder={`Ingrediente ${idx + 1} (ej. Bucket of Clay)...`}
                      />
                      <input
                        className="input"
                        style={{ width: 68 }}
                        type="number"
                        min={1}
                        value={row.quantity}
                        onChange={(e) =>
                          updateRow(idx, {
                            quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                          })
                        }
                        title="Cantidad"
                      />
                      <select
                        className="select"
                        style={{ width: 135 }}
                        value={row.role}
                        onChange={(e) =>
                          updateRow(idx, { role: e.target.value as IngredientRole })
                        }
                      >
                        <option value="consumable">Consumible</option>
                        <option value="tool">Herramienta</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => removeRow(idx)}
                        aria-label="Quitar fila"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    <input
                      className="input"
                      style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                      value={row.purposeNote}
                      onChange={(e) => updateRow(idx, { purposeNote: e.target.value })}
                      placeholder="¿Para qué sirve este input en esta receta? (opcional)"
                    />

                    {suggestions.length > 0 && !row.existingItemId && (
                      <div className="badge-row">
                        {suggestions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="chip-btn"
                            onClick={() =>
                              updateRow(idx, { name: s.name, existingItemId: s.id })
                            }
                          >
                            <Link2 size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                            Conectar con {s.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {ingredients.every((r) => !r.name.trim()) && (
              <label className="inline-row" style={{ marginTop: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={isBaseResource}
                  onChange={(e) => setIsBaseResource(e.target.checked)}
                />
                <span className="dim">
                  Es un recurso base / loot (sin receta ni ingredientes por ahora)
                </span>
              </label>
            )}
          </div>

          <div className="inline-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Guardando...' : 'Crear y abrir en Mapa de Ramas'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
