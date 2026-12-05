import { useMemo } from 'react';
import { ArrowRight, Edit3, GitBranch, Hammer, Package, Plus, Trash2 } from 'lucide-react';
import { getItemMap, getItemUsageSummary, getPrimaryOutput } from '../engine/craftGraph';
import type { Item, Recipe } from '../types/models';

interface ItemDetailPanelProps {
  item: Item;
  items: Item[];
  recipes: Recipe[];
  onEditItem: (item: Item) => void;
  onDeleteItem: (itemId: string) => void;
  onQuickUpdateStock: (item: Item, nextStock: number) => void;
  onCreateRecipeForItem: (itemId: string) => void;
  onOpenRecipe: (recipeId: string) => void;
}

export function ItemDetailPanel({
  item,
  items,
  recipes,
  onEditItem,
  onDeleteItem,
  onQuickUpdateStock,
  onCreateRecipeForItem,
  onOpenRecipe,
}: ItemDetailPanelProps) {
  const itemMap = useMemo(() => getItemMap(items), [items]);
  const summary = useMemo(() => getItemUsageSummary(items, recipes, item.id), [items, recipes, item.id]);

  if (!summary) return null;

  const hasReferences =
    summary.producedBy.length > 0 ||
    summary.usedAsConsumableIn.length > 0 ||
    summary.usedAsToolIn.length > 0;

  return (
    <div className="panel">
      <div className="panel-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <div className="badge-row" style={{ marginBottom: 4 }}>
            <span className="badge">{item.category}</span>
            {item.isBaseResource && <span className="badge badge-lime">Material base / Loot</span>}
          </div>
          <h2 className="panel-title" style={{ fontSize: '1.2rem' }}>
            <Package size={18} style={{ color: 'var(--lime)' }} />
            {item.name}
          </h2>
        </div>

        <div className="inline-row">
          <button type="button" className="btn btn-sm" onClick={() => onEditItem(item)}>
            <Edit3 size={14} /> Editar
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={hasReferences}
            title={
              hasReferences
                ? 'Primero quita o edita las recetas que referencian este objeto'
                : 'Eliminar objeto'
            }
            onClick={() => onDeleteItem(item.id)}
          >
            <Trash2 size={14} /> Eliminar
          </button>
        </div>
      </div>

      {/* Para qué sirve este Input / Objeto */}
      <div className="purpose-callout input-callout">
        <div className="section-label" style={{ color: 'var(--lime)' }}>
          Para qué sirve este objeto (Input / Uso directo)
        </div>
        {item.inputUses.length > 0 ? (
          <div className="badge-row">
            {item.inputUses.map((u) => (
              <span key={u} className="badge badge-lime">
                {u}
              </span>
            ))}
          </div>
        ) : (
          <span className="dim">
            No has indicado usos directos todavía. Pulsa Editar para anotar para qué sirve.
          </span>
        )}
        {item.notes && (
          <div className="muted" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>
            {item.notes}
          </div>
        )}
      </div>

      {/* Control rápido de stock en base */}
      <div className="section-box inline-row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div className="field-label" style={{ color: 'var(--text-main)' }}>
            Stock en la base (Coop)
          </div>
          <div className="dim">Opcional para saber cuánto tenéis guardado</div>
        </div>
        <div className="stepper">
          <button
            type="button"
            onClick={() => onQuickUpdateStock(item, Math.max(0, (item.stockCount ?? 0) - 1))}
          >
            -
          </button>
          <span>{item.stockCount ?? 0}</span>
          <button
            type="button"
            onClick={() => onQuickUpdateStock(item, (item.stockCount ?? 0) + 1)}
          >
            +
          </button>
        </div>
      </div>

      {/* Cómo se fabrica (Outputs) */}
      <div className="section-box">
        <div className="panel-header" style={{ marginBottom: 8 }}>
          <div className="section-label" style={{ color: 'var(--amber)', marginBottom: 0 }}>
            <GitBranch size={13} /> Cómo se fabrica ({summary.producedBy.length})
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onCreateRecipeForItem(item.id)}
          >
            <Plus size={13} /> Añadir receta
          </button>
        </div>

        {summary.producedBy.length === 0 ? (
          <div className="dim">
            No hay recetas que produzcan este objeto (puedes añadir una o marcarlo como material base).
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {summary.producedBy.map((rec) => {
              const out = getPrimaryOutput(rec);
              return (
                <div
                  key={rec.id}
                  className="list-card"
                  style={{ cursor: 'pointer' }}
                  onClick={() => onOpenRecipe(rec.id)}
                >
                  <div className="list-card-top">
                    <span className="list-card-title">{rec.title}</span>
                    <span className="badge badge-amber">Produce {out?.quantity ?? 1}×</span>
                  </div>
                  {rec.outputPurpose && <div className="muted">{rec.outputPurpose}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dónde se usa como Input consumible */}
      <div className="section-box">
        <div className="section-label" style={{ color: 'var(--lime)' }}>
          Se usa como ingrediente en ({summary.usedAsConsumableIn.length})
        </div>
        {summary.usedAsConsumableIn.length === 0 ? (
          <div className="dim">Ninguna receta lo pide como ingrediente todavía.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {summary.usedAsConsumableIn.map(({ recipe, ingredient, isAlternative }) => {
              const out = getPrimaryOutput(recipe);
              const outItem = out ? itemMap.get(out.itemId) : undefined;
              return (
                <button
                  key={`${recipe.id}_${ingredient.id}`}
                  type="button"
                  className="list-card"
                  onClick={() => onOpenRecipe(recipe.id)}
                >
                  <div className="list-card-top">
                    <span className="list-card-title">{recipe.title}</span>
                    <span className="badge">
                      {ingredient.quantity}× {isAlternative ? '(alternativa)' : ''}
                    </span>
                  </div>
                  <div className="dim">
                    Output: {outItem?.name ?? 'objeto'}
                    {recipe.outputPurpose ? ` — ${recipe.outputPurpose}` : ''}
                  </div>
                  {ingredient.purposeNote && (
                    <div className="dim" style={{ color: '#bef264' }}>
                      <ArrowRight size={11} style={{ verticalAlign: 'middle' }} /> Uso:{' '}
                      {ingredient.purposeNote}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Dónde se usa como Herramienta */}
      <div className="section-box">
        <div className="section-label" style={{ color: 'var(--cyan)' }}>
          <Hammer size={13} /> Se usa como herramienta en ({summary.usedAsToolIn.length})
        </div>
        {summary.usedAsToolIn.length === 0 ? (
          <div className="dim">Ninguna receta lo pide como herramienta todavía.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {summary.usedAsToolIn.map(({ recipe, ingredient }) => (
              <button
                key={`${recipe.id}_${ingredient.id}`}
                type="button"
                className="list-card"
                onClick={() => onOpenRecipe(recipe.id)}
              >
                <div className="list-card-top">
                  <span className="list-card-title">{recipe.title}</span>
                  <span className="badge badge-cyan">Herramienta</span>
                </div>
                {ingredient.purposeNote && <div className="dim">{ingredient.purposeNote}</div>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Qué desbloquea en cadena */}
      {summary.downstreamProducts.length > 0 && (
        <div className="section-box" style={{ marginBottom: 0 }}>
          <div className="section-label">
            Impacto en cadena (qué acaba fabricando en 1–N pasos)
          </div>
          <div className="badge-row">
            {summary.downstreamProducts.map((down) => (
              <button
                key={down.item.id}
                type="button"
                className="chip-btn"
                onClick={() => onOpenRecipe(recipes.find((r) => r.outputs.some((o) => o.itemId === down.item.id))?.id ?? '')}
              >
                Nv.{down.depth}: {down.item.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
