import { useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { INPUT_USE_SUGGESTIONS, ITEM_CATEGORIES } from '../constants/presets';
import { createId, normalizeName } from '../engine/craftGraph';
import type { Item } from '../types/models';

interface ItemEditorModalProps {
  existingItem?: Item;
  allItems: Item[];
  onSave: (item: Item) => Promise<void>;
  onClose: () => void;
}

export function ItemEditorModal({
  existingItem,
  allItems,
  onSave,
  onClose,
}: ItemEditorModalProps) {
  const [name, setName] = useState(existingItem?.name ?? '');
  const [category, setCategory] = useState(existingItem?.category ?? 'Recurso base');
  const [isBaseResource, setIsBaseResource] = useState(existingItem?.isBaseResource ?? false);
  const [inputUses, setInputUses] = useState<string[]>(existingItem?.inputUses ?? []);
  const [customUse, setCustomUse] = useState('');
  const [notes, setNotes] = useState(existingItem?.notes ?? '');
  const [stockCount, setStockCount] = useState(
    existingItem?.stockCount !== undefined ? String(existingItem.stockCount) : ''
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function toggleUse(useLabel: string) {
    setInputUses((prev) =>
      prev.includes(useLabel) ? prev.filter((u) => u !== useLabel) : [...prev, useLabel]
    );
  }

  function addCustomUse() {
    const trimmed = customUse.trim();
    if (!trimmed) return;
    if (!inputUses.includes(trimmed)) {
      setInputUses((prev) => [...prev, trimmed]);
    }
    setCustomUse('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('El nombre del objeto es obligatorio.');
      return;
    }

    const norm = normalizeName(trimmedName);
    const duplicate = allItems.find(
      (i) => i.normalizedName === norm && i.id !== existingItem?.id
    );
    if (duplicate) {
      setError(`Ya existe un objeto llamado "${duplicate.name}".`);
      return;
    }

    const parsedStock =
      stockCount.trim() === '' ? undefined : Math.max(0, Math.floor(Number(stockCount) || 0));

    const now = Date.now();
    const nextItem: Item = {
      id: existingItem?.id ?? createId('itm'),
      name: trimmedName,
      normalizedName: norm,
      category: category.trim() || 'Otro',
      isBaseResource,
      inputUses,
      notes: notes.trim(),
      stockCount: parsedStock,
      createdBy: existingItem?.createdBy,
      createdAt: existingItem?.createdAt ?? now,
      updatedAt: now,
    };

    setSaving(true);
    try {
      await onSave(nextItem);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el objeto.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <h2 className="panel-title">{existingItem ? 'Editar objeto' : 'Nuevo objeto / ingrediente'}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={(e) => void handleSubmit(e)} className="form-grid">
          <div className="form-field">
            <label className="field-label">Nombre del objeto *</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Tablón / Martillo / Trapo..."
              autoFocus
            />
          </div>

          <div className="form-field">
            <label className="field-label">Categoría</label>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field full">
            <label className="inline-row" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isBaseResource}
                onChange={(e) => setIsBaseResource(e.target.checked)}
              />
              <span className="field-label" style={{ color: 'var(--text-main)' }}>
                Marcar como material base / loot (detiene la expansión automática del árbol en este ítem)
              </span>
            </label>
          </div>

          <div className="form-field full">
            <label className="field-label">
              ¿Para qué sirve este objeto / input? (usos directos o como ingrediente)
            </label>
            <div className="badge-row" style={{ marginBottom: 6 }}>
              {INPUT_USE_SUGGESTIONS.map((use) => (
                <button
                  key={use}
                  type="button"
                  className={`chip-btn ${inputUses.includes(use) ? 'active' : ''}`}
                  onClick={() => toggleUse(use)}
                >
                  {use}
                </button>
              ))}
              {inputUses
                .filter((u) => !(INPUT_USE_SUGGESTIONS as readonly string[]).includes(u))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    className="chip-btn active"
                    onClick={() => toggleUse(custom)}
                  >
                    {custom} ×
                  </button>
                ))}
            </div>
            <div className="inline-row">
              <input
                className="input"
                style={{ flex: 1 }}
                value={customUse}
                onChange={(e) => setCustomUse(e.target.value)}
                placeholder="Añadir uso personalizado (ej. Combustible 2h, Cura cortes...)"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomUse();
                  }
                }}
              />
              <button type="button" className="btn btn-sm" onClick={addCustomUse}>
                <Plus size={14} /> Añadir uso
              </button>
            </div>
          </div>

          <div className="form-field">
            <label className="field-label">Stock en base (opcional, para coop)</label>
            <input
              className="input"
              type="number"
              min={0}
              value={stockCount}
              onChange={(e) => setStockCount(e.target.value)}
              placeholder="Ej. 12"
            />
          </div>

          <div className="form-field full">
            <label className="field-label">Notas personales (dónde aparece, peso, detalles)</label>
            <textarea
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anotaciones de tu partida..."
            />
          </div>

          <div className="form-field full inline-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Guardando...' : existingItem ? 'Guardar cambios' : 'Crear objeto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
