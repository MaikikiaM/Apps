import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { normalizeName } from '../engine/craftGraph';
import type { Item } from '../types/models';

interface ItemPickerOrCreateProps {
  items: Item[];
  selectedItemId: string;
  onSelect: (itemId: string) => void;
  onQuickCreate: (name: string) => Promise<Item>;
  placeholder?: string;
  excludeIds?: string[];
}

/**
 * Selector rápido con buscador y creación al vuelo para no interrumpir
 * la carga de una receta cuando aparece un ingrediente o output nuevo.
 */
export function ItemPickerOrCreate({
  items,
  selectedItemId,
  onSelect,
  onQuickCreate,
  placeholder = 'Buscar o escribir nombre nuevo...',
  excludeIds = [],
}: ItemPickerOrCreateProps) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId),
    [items, selectedItemId]
  );

  const filtered = useMemo(() => {
    const norm = normalizeName(query);
    return items
      .filter((i) => !excludeIds.includes(i.id))
      .filter((i) => !norm || i.normalizedName.includes(norm))
      .slice(0, 12);
  }, [items, query, excludeIds]);

  const exactMatch = useMemo(() => {
    const norm = normalizeName(query);
    if (!norm) return true;
    return items.some((i) => i.normalizedName === norm);
  }, [items, query]);

  async function handleQuickCreate() {
    const trimmed = query.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const created = await onQuickCreate(trimmed);
      onSelect(created.id);
      setQuery('');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="inline-row">
        <select
          className="select"
          style={{ flex: 1, minWidth: 160 }}
          value={selectedItemId}
          onChange={(e) => onSelect(e.target.value)}
        >
          <option value="">-- Selecciona objeto --</option>
          {items
            .filter((i) => !excludeIds.includes(i.id) || i.id === selectedItemId)
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.category})
              </option>
            ))}
        </select>
      </div>

      <div className="inline-row">
        <input
          className="input"
          style={{ flex: 1 }}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={selectedItem ? `Cambiar o crear nuevo (${selectedItem.name})...` : placeholder}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && query.trim() && !exactMatch) {
              e.preventDefault();
              void handleQuickCreate();
            }
          }}
        />
        {query.trim() && !exactMatch && (
          <button
            type="button"
            className="btn btn-lime btn-sm"
            onClick={() => void handleQuickCreate()}
            disabled={creating}
          >
            <Plus size={14} />
            Crear &ldquo;{query.trim()}&rdquo;
          </button>
        )}
      </div>

      {query.trim() && filtered.length > 0 && (
        <div className="badge-row">
          {filtered.slice(0, 6).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`chip-btn ${item.id === selectedItemId ? 'active' : ''}`}
              onClick={() => {
                onSelect(item.id);
                setQuery('');
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
