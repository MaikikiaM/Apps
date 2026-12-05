import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Edit3,
  GitBranch,
  Hammer,
  Layers,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { buildCraftPlan, getItemMap, getPrimaryOutput } from '../engine/craftGraph';
import type { CraftIngredientNode, CraftTreeNode, Item, Recipe } from '../types/models';

interface CraftTreeViewProps {
  recipe: Recipe;
  items: Item[];
  recipes: Recipe[];
  onEditRecipe: (recipe: Recipe) => void;
  onDeleteRecipe: (recipeId: string) => void;
  onCreateRecipeForItem: (itemId: string) => void;
  onInspectItem: (itemId: string) => void;
}

export function CraftTreeView({
  recipe,
  items,
  recipes,
  onEditRecipe,
  onDeleteRecipe,
  onCreateRecipeForItem,
  onInspectItem,
}: CraftTreeViewProps) {
  const [targetQty, setTargetQty] = useState(1);
  const [recipeOverrides, setRecipeOverrides] = useState<Record<string, string | 'BASE'>>({});

  const itemMap = useMemo(() => getItemMap(items), [items]);
  const primaryOut = getPrimaryOutput(recipe);
  const primaryOutItem = primaryOut ? itemMap.get(primaryOut.itemId) : undefined;

  const plan = useMemo(
    () =>
      buildCraftPlan({
        rootRecipeId: recipe.id,
        targetQuantity: targetQty,
        recipeOverridesByItem: recipeOverrides,
        items,
        recipes,
      }),
    [recipe.id, targetQty, recipeOverrides, items, recipes]
  );

  if (!plan) return null;

  function setOverride(itemId: string, value: string) {
    setRecipeOverrides((prev) => {
      const next = { ...prev };
      if (value === 'AUTO') {
        delete next[itemId];
      } else {
        next[itemId] = value;
      }
      return next;
    });
  }

  return (
    <div className="panel">
      {/* Cabecera de receta y acciones */}
      <div className="panel-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <div className="badge-row" style={{ marginBottom: 4 }}>
            <span className="badge badge-lime">{recipe.category || 'Crafting'}</span>
            <span className="badge badge-amber">
              Output: {primaryOut?.quantity ?? 1}× {primaryOutItem?.name ?? 'Desconocido'}
            </span>
            {recipe.station && <span className="badge badge-cyan">{recipe.station}</span>}
            {recipe.skillRequirement && <span className="badge">{recipe.skillRequirement}</span>}
            {recipe.magazineOrBook && (
              <span className="badge">
                <BookOpen size={11} /> {recipe.magazineOrBook}
              </span>
            )}
          </div>
          <h2 className="panel-title" style={{ fontSize: '1.2rem' }}>
            {recipe.title}
          </h2>
        </div>

        <div className="inline-row">
          <button type="button" className="btn btn-sm" onClick={() => onEditRecipe(recipe)}>
            <Edit3 size={14} /> Editar
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => onDeleteRecipe(recipe.id)}
          >
            <Trash2 size={14} /> Eliminar
          </button>
        </div>
      </div>

      {/* Para qué sirve el Output */}
      <div className="purpose-callout">
        <div className="section-label" style={{ color: 'var(--amber)' }}>
          Para qué sirve el Output
        </div>
        <div>
          {recipe.outputPurpose ? (
            <span>{recipe.outputPurpose}</span>
          ) : (
            <span className="dim">Sin descripción de utilidad todavía. Pulsa Editar para añadirla.</span>
          )}
        </div>
        {recipe.outputTags.length > 0 && (
          <div className="badge-row" style={{ marginTop: 8 }}>
            {recipe.outputTags.map((tag) => (
              <span key={tag} className="badge badge-amber">
                {tag}
              </span>
            ))}
          </div>
        )}
        {recipe.outputs.length > 1 && (
          <div className="dim" style={{ marginTop: 8 }}>
            Subproductos por lote:{' '}
            {recipe.outputs
              .filter((o) => !o.isPrimary)
              .map((o) => `${o.quantity}× ${itemMap.get(o.itemId)?.name ?? o.itemId}`)
              .join(', ')}
          </div>
        )}
      </div>

      {/* Selector de cantidad a fabricar */}
      <div
        className="section-box inline-row"
        style={{ justifyContent: 'space-between', alignItems: 'center' }}
      >
        <div>
          <div className="field-label" style={{ color: 'var(--text-main)' }}>
            Calculadora recursiva de materiales
          </div>
          <div className="dim">
            {plan.root.batchesNeeded} lote(s) · Produce {plan.root.totalProduced} ud.
            {plan.root.surplusQty > 0 ? ` (${plan.root.surplusQty} sobrante)` : ''}
          </div>
        </div>
        <div className="inline-row">
          <span className="muted">Quiero fabricar:</span>
          <div className="stepper">
            <button type="button" onClick={() => setTargetQty((q) => Math.max(1, q - 1))}>
              -
            </button>
            <span>{targetQty}</span>
            <button type="button" onClick={() => setTargetQty((q) => q + 1)}>
              +
            </button>
          </div>
        </div>
      </div>

      {/* Resumen de materiales base totales y herramientas */}
      <div className="summary-grid">
        <div className="section-box" style={{ marginBottom: 0 }}>
          <div className="section-label" style={{ color: 'var(--lime)' }}>
            <Layers size={13} /> Materiales base totales ({plan.baseMaterials.length})
          </div>
          {plan.baseMaterials.length === 0 ? (
            <div className="dim">No hay consumibles base calculados.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {plan.baseMaterials.map((mat) => (
                <div
                  key={mat.itemId}
                  className="inline-row"
                  style={{ justifyContent: 'space-between', fontSize: '0.86rem' }}
                >
                  <div className="inline-row">
                    <span className="qty-pill">{mat.totalQuantity}×</span>
                    <button
                      type="button"
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        fontWeight: 500,
                      }}
                      onClick={() => onInspectItem(mat.itemId)}
                    >
                      {mat.item?.name ?? mat.itemId}
                    </button>
                    {mat.item?.stockCount !== undefined && (
                      <span className="dim">(En base: {mat.item.stockCount})</span>
                    )}
                  </div>
                  {mat.hasNoRecipeYet && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="Este ingrediente no tiene receta propia todavía"
                      onClick={() => onCreateRecipeForItem(mat.itemId)}
                    >
                      <Plus size={12} /> Receta
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="section-box" style={{ marginBottom: 0 }}>
          <div className="section-label" style={{ color: 'var(--cyan)' }}>
            <Wrench size={13} /> Herramientas en toda la cadena ({plan.requiredTools.length})
          </div>
          {plan.requiredTools.length === 0 ? (
            <div className="dim">No requiere herramientas registradas.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {plan.requiredTools.map((tool) => (
                <div key={tool.itemId} style={{ fontSize: '0.86rem' }}>
                  <div className="inline-row">
                    <span className="qty-pill" style={{ color: '#7dd3fc' }}>
                      {tool.minQuantity}×
                    </span>
                    <button
                      type="button"
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        fontWeight: 500,
                      }}
                      onClick={() => onInspectItem(tool.itemId)}
                    >
                      {tool.item?.name ?? tool.itemId}
                    </button>
                  </div>
                  <div className="dim">Para: {tool.usedInRecipeTitles.join(' · ')}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Árbol recursivo paso a paso */}
      <div className="section-box">
        <div className="section-label">
          <GitBranch size={13} /> Árbol recursivo de ingredientes ({plan.totalStepsCount} paso/s)
        </div>
        <TreeNodeView
          node={plan.root}
          recipeOverrides={recipeOverrides}
          onChangeOverride={setOverride}
          onCreateRecipeForItem={onCreateRecipeForItem}
          onInspectItem={onInspectItem}
        />
      </div>

      {recipe.notes && (
        <div className="section-box" style={{ marginBottom: 0 }}>
          <div className="section-label">Notas de la receta</div>
          <div className="muted" style={{ whiteSpace: 'pre-wrap' }}>
            {recipe.notes}
          </div>
        </div>
      )}
    </div>
  );
}

interface TreeNodeViewProps {
  node: CraftTreeNode;
  recipeOverrides: Record<string, string | 'BASE'>;
  onChangeOverride: (itemId: string, value: string) => void;
  onCreateRecipeForItem: (itemId: string) => void;
  onInspectItem: (itemId: string) => void;
}

function TreeNodeView({
  node,
  recipeOverrides,
  onChangeOverride,
  onCreateRecipeForItem,
  onInspectItem,
}: TreeNodeViewProps) {
  return (
    <div className="tree-branch" style={{ marginTop: 4 }}>
      {node.ingredients.map((ingNode) => (
        <IngredientBranch
          key={ingNode.ingredient.id}
          ingNode={ingNode}
          recipeOverrides={recipeOverrides}
          onChangeOverride={onChangeOverride}
          onCreateRecipeForItem={onCreateRecipeForItem}
          onInspectItem={onInspectItem}
        />
      ))}
    </div>
  );
}

interface IngredientBranchProps {
  ingNode: CraftIngredientNode;
  recipeOverrides: Record<string, string | 'BASE'>;
  onChangeOverride: (itemId: string, value: string) => void;
  onCreateRecipeForItem: (itemId: string) => void;
  onInspectItem: (itemId: string) => void;
}

function IngredientBranch({
  ingNode,
  recipeOverrides,
  onChangeOverride,
  onCreateRecipeForItem,
  onInspectItem,
}: IngredientBranchProps) {
  const { ingredient, item, alternatives, neededQty, availableRecipes, chosenRecipe, cycleDetected, subTree } =
    ingNode;

  const isTool = ingredient.role === 'tool';
  const currentOverride = recipeOverrides[ingredient.itemId] ?? 'AUTO';

  return (
    <div className={`tree-node ${isTool ? 'tool-node' : ''}`}>
      <div className="tree-node-header">
        <div className="tree-node-main">
          <span className="qty-pill" style={isTool ? { color: '#7dd3fc' } : undefined}>
            {neededQty}×
          </span>
          <button
            type="button"
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              fontWeight: 600,
              fontSize: '0.92rem',
              textDecoration: 'underline',
              textDecorationColor: 'var(--border-strong)',
              textUnderlineOffset: 3,
            }}
            onClick={() => item && onInspectItem(item.id)}
          >
            {item?.name ?? ingredient.itemId}
          </button>

          {isTool ? (
            <span className="badge badge-cyan">
              <Hammer size={11} /> Herramienta
            </span>
          ) : (
            <span className="badge badge-lime">Consumible</span>
          )}

          {alternatives.length > 0 && (
            <span className="dim">o {alternatives.map((a) => a.name).join(' / ')}</span>
          )}

          {cycleDetected && (
            <span className="badge badge-rose">
              <AlertTriangle size={11} /> Ciclo detectado
            </span>
          )}
        </div>

        <div className="inline-row">
          {!isTool && availableRecipes.length > 0 && (
            <select
              className="select"
              style={{ width: 'auto', padding: '3px 8px', fontSize: '0.76rem' }}
              value={currentOverride}
              onChange={(e) => onChangeOverride(ingredient.itemId, e.target.value)}
            >
              <option value="AUTO">
                Auto ({availableRecipes[0]?.title ?? 'receta'})
              </option>
              {availableRecipes.map((r) => (
                <option key={r.id} value={r.id}>
                  Receta: {r.title}
                </option>
              ))}
              <option value="BASE">Parar aquí (tratar como base)</option>
            </select>
          )}

          {!isTool && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onCreateRecipeForItem(ingredient.itemId)}
              title="Añadir receta para fabricar este ingrediente"
            >
              <Plus size={12} /> {availableRecipes.length > 0 ? 'Otra receta' : 'Meter receta'}
            </button>
          )}
        </div>
      </div>

      {/* Utilidad del input en esta receta y usos del objeto */}
      {(ingredient.purposeNote || (item && item.inputUses.length > 0)) && (
        <div className="dim" style={{ marginTop: 5, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ingredient.purposeNote && (
            <span style={{ color: '#bef264' }}>
              <ArrowRight size={11} style={{ verticalAlign: 'middle' }} /> Uso en receta:{' '}
              {ingredient.purposeNote}
            </span>
          )}
          {item?.inputUses.map((u) => (
            <span key={u} className="badge">
              {u}
            </span>
          ))}
        </div>
      )}

      {chosenRecipe && subTree && (
        <div style={{ marginTop: 6 }}>
          <div className="dim" style={{ marginBottom: 4 }}>
            Se fabrica con: <strong style={{ color: 'var(--amber)' }}>{chosenRecipe.title}</strong> (
            {subTree.batchesNeeded} lote/s → {subTree.totalProduced} ud.)
          </div>
          <TreeNodeView
            node={subTree}
            recipeOverrides={recipeOverrides}
            onChangeOverride={onChangeOverride}
            onCreateRecipeForItem={onCreateRecipeForItem}
            onInspectItem={onInspectItem}
          />
        </div>
      )}
    </div>
  );
}
