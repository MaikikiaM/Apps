import { useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { OUTPUT_PURPOSE_TAGS, RECIPE_CATEGORIES } from '../constants/presets';
import { createId } from '../engine/craftGraph';
import type { IngredientRole, Item, Recipe, RecipeIngredient, RecipeOutput } from '../types/models';
import { ItemPickerOrCreate } from './ItemPickerOrCreate';

interface RecipeEditorModalProps {
  existingRecipe?: Recipe;
  initialOutputItemId?: string;
  items: Item[];
  onQuickCreateItem: (name: string) => Promise<Item>;
  onSave: (recipe: Recipe) => Promise<void>;
  onClose: () => void;
}

export function RecipeEditorModal({
  existingRecipe,
  initialOutputItemId,
  items,
  onQuickCreateItem,
  onSave,
  onClose,
}: RecipeEditorModalProps) {
  const existingPrimary =
    existingRecipe?.outputs.find((o) => o.isPrimary) ?? existingRecipe?.outputs[0];

  const [title, setTitle] = useState(existingRecipe?.title ?? '');
  const [category, setCategory] = useState(existingRecipe?.category ?? 'Crafting');
  const [primaryOutputItemId, setPrimaryOutputItemId] = useState(
    existingPrimary?.itemId ?? initialOutputItemId ?? ''
  );
  const [primaryOutputQty, setPrimaryOutputQty] = useState(
    String(existingPrimary?.quantity ?? 1)
  );
  const [extraOutputs, setExtraOutputs] = useState<RecipeOutput[]>(
    existingRecipe?.outputs.filter((o) => o !== existingPrimary) ?? []
  );

  const [outputPurpose, setOutputPurpose] = useState(existingRecipe?.outputPurpose ?? '');
  const [outputTags, setOutputTags] = useState<string[]>(existingRecipe?.outputTags ?? []);
  const [customTag, setCustomTag] = useState('');

  const [ingredients, setIngredients] = useState<RecipeIngredient[]>(
    existingRecipe?.ingredients.length
      ? existingRecipe.ingredients
      : [
          {
            id: createId('ing'),
            role: 'consumable',
            itemId: '',
            alternativeItemIds: [],
            quantity: 1,
            purposeNote: '',
          },
        ]
  );

  const [station, setStation] = useState(existingRecipe?.station ?? '');
  const [skillRequirement, setSkillRequirement] = useState(
    existingRecipe?.skillRequirement ?? ''
  );
  const [magazineOrBook, setMagazineOrBook] = useState(existingRecipe?.magazineOrBook ?? '');
  const [notes, setNotes] = useState(existingRecipe?.notes ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function toggleTag(tag: string) {
    setOutputTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  function addCustomTag() {
    const trimmed = customTag.trim();
    if (!trimmed) return;
    if (!outputTags.includes(trimmed)) {
      setOutputTags((prev) => [...prev, trimmed]);
    }
    setCustomTag('');
  }

  function addIngredientRow(role: IngredientRole) {
    setIngredients((prev) => [
      ...prev,
      {
        id: createId('ing'),
        role,
        itemId: '',
        alternativeItemIds: [],
        quantity: 1,
        purposeNote: '',
      },
    ]);
  }

  function updateIngredient(index: number, patch: Partial<RecipeIngredient>) {
    setIngredients((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  function removeIngredient(index: number) {
    setIngredients((prev) => prev.filter((_, idx) => idx !== index));
  }

  function addExtraOutput() {
    setExtraOutputs((prev) => [...prev, { itemId: '', quantity: 1, isPrimary: false }]);
  }

  function updateExtraOutput(index: number, patch: Partial<RecipeOutput>) {
    setExtraOutputs((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  function removeExtraOutput(index: number) {
    setExtraOutputs((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!primaryOutputItemId) {
      setError('Debes indicar qué objeto produce esta receta (Output principal).');
      return;
    }

    const validIngredients = ingredients.filter((ing) => ing.itemId);

    const primaryItem = items.find((i) => i.id === primaryOutputItemId);
    const finalTitle = title.trim() || `Fabricar ${primaryItem?.name ?? 'objeto'}`;

    const outputs: RecipeOutput[] = [
      {
        itemId: primaryOutputItemId,
        quantity: Math.max(1, Math.floor(Number(primaryOutputQty) || 1)),
        isPrimary: true,
      },
      ...extraOutputs
        .filter((o) => o.itemId)
        .map((o) => ({
          itemId: o.itemId,
          quantity: Math.max(1, Math.floor(Number(o.quantity) || 1)),
          isPrimary: false,
        })),
    ];

    const now = Date.now();
    const recipe: Recipe = {
      id: existingRecipe?.id ?? createId('rec'),
      title: finalTitle,
      category: category.trim() || 'Crafting',
      outputs,
      outputPurpose: outputPurpose.trim(),
      outputTags,
      ingredients: validIngredients.map((ing) => ({
        ...ing,
        quantity: Math.max(1, Math.floor(Number(ing.quantity) || 1)),
        alternativeItemIds: ing.alternativeItemIds.filter((id) => id && id !== ing.itemId),
        purposeNote: ing.purposeNote.trim(),
      })),
      station: station.trim(),
      skillRequirement: skillRequirement.trim(),
      magazineOrBook: magazineOrBook.trim(),
      notes: notes.trim(),
      createdBy: existingRecipe?.createdBy,
      createdAt: existingRecipe?.createdAt ?? now,
      updatedAt: now,
    };

    setSaving(true);
    try {
      await onSave(recipe);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la receta.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <h2 className="panel-title">
            {existingRecipe ? 'Editar receta' : 'Nueva receta (desde 0)'}
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* BLOQUE OUTPUT */}
          <div className="section-box">
            <div className="section-label" style={{ color: 'var(--amber)' }}>
              1. Output (Qué obtienes y para qué sirve)
            </div>
            <div className="form-grid">
              <div className="form-field">
                <label className="field-label">Nombre de la receta (opcional)</label>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Si lo dejas vacío, se nombra según el output"
                />
              </div>

              <div className="form-field">
                <label className="field-label">Categoría (estilo Project Zomboid)</label>
                <select
                  className="select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {RECIPE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {!(RECIPE_CATEGORIES as readonly string[]).includes(category) && (
                    <option value={category}>{category}</option>
                  )}
                </select>
              </div>

              <div className="form-field">
                <label className="field-label">Objeto producido (Output principal) *</label>
                <ItemPickerOrCreate
                  items={items}
                  selectedItemId={primaryOutputItemId}
                  onSelect={setPrimaryOutputItemId}
                  onQuickCreate={onQuickCreateItem}
                  placeholder="Buscar o crear output..."
                />
              </div>

              <div className="form-field">
                <label className="field-label">Cantidad por crafteo (lote)</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  value={primaryOutputQty}
                  onChange={(e) => setPrimaryOutputQty(e.target.value)}
                />
              </div>

              <div className="form-field full">
                <label className="field-label">¿Para qué sirve este Output?</label>
                <textarea
                  className="textarea"
                  value={outputPurpose}
                  onChange={(e) => setOutputPurpose(e.target.value)}
                  placeholder="Ej. Sirve como componente intermedio para fabricar X, o arma cuerpo a cuerpo ligera..."
                />
              </div>

              <div className="form-field full">
                <label className="field-label">Etiquetas de utilidad del Output</label>
                <div className="badge-row" style={{ marginBottom: 6 }}>
                  {OUTPUT_PURPOSE_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`chip-btn ${outputTags.includes(tag) ? 'active' : ''}`}
                      onClick={() => toggleTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                  {outputTags
                    .filter((t) => !(OUTPUT_PURPOSE_TAGS as readonly string[]).includes(t))
                    .map((custom) => (
                      <button
                        key={custom}
                        type="button"
                        className="chip-btn active"
                        onClick={() => toggleTag(custom)}
                      >
                        {custom} ×
                      </button>
                    ))}
                </div>
                <div className="inline-row">
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    value={customTag}
                    onChange={(e) => setCustomTag(e.target.value)}
                    placeholder="Otra etiqueta de utilidad..."
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomTag();
                      }
                    }}
                  />
                  <button type="button" className="btn btn-sm" onClick={addCustomTag}>
                    <Plus size={14} /> Añadir
                  </button>
                </div>
              </div>
            </div>

            {extraOutputs.length > 0 && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="field-label">Subproductos / Outputs secundarios</span>
                {extraOutputs.map((extra, idx) => (
                  <div key={idx} className="inline-row">
                    <div style={{ flex: 1 }}>
                      <ItemPickerOrCreate
                        items={items}
                        selectedItemId={extra.itemId}
                        onSelect={(id) => updateExtraOutput(idx, { itemId: id })}
                        onQuickCreate={onQuickCreateItem}
                      />
                    </div>
                    <input
                      className="input"
                      style={{ width: 80 }}
                      type="number"
                      min={1}
                      value={extra.quantity}
                      onChange={(e) =>
                        updateExtraOutput(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => removeExtraOutput(idx)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              className="btn btn-sm"
              style={{ marginTop: 8 }}
              onClick={addExtraOutput}
            >
              <Plus size={14} /> Añadir subproducto secundario
            </button>
          </div>

          {/* BLOQUE INPUTS */}
          <div className="section-box">
            <div className="panel-header" style={{ marginBottom: 8 }}>
              <div className="section-label" style={{ color: 'var(--lime)', marginBottom: 0 }}>
                2. Inputs (Ingredientes consumibles y herramientas)
              </div>
              <div className="inline-row">
                <button
                  type="button"
                  className="btn btn-lime btn-sm"
                  onClick={() => addIngredientRow('consumable')}
                >
                  <Plus size={14} /> Ingrediente
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => addIngredientRow('tool')}
                >
                  <Plus size={14} /> Herramienta
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {ingredients.map((ing, idx) => (
                <div
                  key={ing.id}
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    background: 'var(--bg-root)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div className="inline-row" style={{ justifyContent: 'space-between' }}>
                    <div className="inline-row">
                      <select
                        className="select"
                        style={{ width: 170 }}
                        value={ing.role}
                        onChange={(e) =>
                          updateIngredient(idx, { role: e.target.value as IngredientRole })
                        }
                      >
                        <option value="consumable">Consumible (se gasta)</option>
                        <option value="tool">Herramienta (no se gasta)</option>
                      </select>
                      <label className="dim">Cantidad:</label>
                      <input
                        className="input"
                        style={{ width: 76 }}
                        type="number"
                        min={1}
                        value={ing.quantity}
                        onChange={(e) =>
                          updateIngredient(idx, {
                            quantity: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                      />
                    </div>
                    {ingredients.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => removeIngredient(idx)}
                        aria-label="Eliminar input"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>

                  <ItemPickerOrCreate
                    items={items}
                    selectedItemId={ing.itemId}
                    onSelect={(itemId) => updateIngredient(idx, { itemId })}
                    onQuickCreate={onQuickCreateItem}
                    placeholder="Buscar o crear ingrediente/herramienta..."
                  />

                  <input
                    className="input"
                    value={ing.purposeNote}
                    onChange={(e) => updateIngredient(idx, { purposeNote: e.target.value })}
                    placeholder="¿Para qué sirve este input en la receta? (opcional, ej. Para atar, corte, combustible...)"
                  />

                  <div className="form-field">
                    <span className="dim">
                      Alternativas OR (opcional: objetos que sirven como sustituto en este hueco)
                    </span>
                    <div className="badge-row">
                      {ing.alternativeItemIds.map((altId) => {
                        const altItem = items.find((i) => i.id === altId);
                        return (
                          <button
                            key={altId}
                            type="button"
                            className="chip-btn active"
                            onClick={() =>
                              updateIngredient(idx, {
                                alternativeItemIds: ing.alternativeItemIds.filter(
                                  (id) => id !== altId
                                ),
                              })
                            }
                          >
                            o {altItem?.name ?? altId} ×
                          </button>
                        );
                      })}
                      <select
                        className="select"
                        style={{ width: 'auto', minWidth: 180, padding: '4px 8px', fontSize: '0.78rem' }}
                        value=""
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val && !ing.alternativeItemIds.includes(val) && val !== ing.itemId) {
                            updateIngredient(idx, {
                              alternativeItemIds: [...ing.alternativeItemIds, val],
                            });
                          }
                        }}
                      >
                        <option value="">+ Añadir alternativa OR...</option>
                        {items
                          .filter((i) => i.id !== ing.itemId && !ing.alternativeItemIds.includes(i.id))
                          .map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* BLOQUE CONTEXTO */}
          <div className="section-box">
            <div className="section-label">3. Requisitos y notas de partida (Opcional)</div>
            <div className="form-grid">
              <div className="form-field">
                <label className="field-label">Estación / Superficie</label>
                <input
                  className="input"
                  value={station}
                  onChange={(e) => setStation(e.target.value)}
                  placeholder="Ej. A mano / Mesa de trabajo / Hoguera"
                />
              </div>
              <div className="form-field">
                <label className="field-label">Habilidad y nivel</label>
                <input
                  className="input"
                  value={skillRequirement}
                  onChange={(e) => setSkillRequirement(e.target.value)}
                  placeholder="Ej. Carpintería Nv. 2"
                />
              </div>
              <div className="form-field">
                <label className="field-label">Revista / Libro / Profesión</label>
                <input
                  className="input"
                  value={magazineOrBook}
                  onChange={(e) => setMagazineOrBook(e.target.value)}
                  placeholder="Ej. Revista necesaria o Automática"
                />
              </div>
              <div className="form-field full">
                <label className="field-label">Notas adicionales</label>
                <textarea
                  className="textarea"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Consejos, trucos o detalles..."
                />
              </div>
            </div>
          </div>

          <div className="inline-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Guardando...' : existingRecipe ? 'Guardar receta' : 'Guardar receta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
