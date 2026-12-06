export type ItemRoleKind = 'base' | 'intermediate' | 'final' | 'tool';

export interface Item {
  id: string;
  name: string;
  normalizedName: string;
  category: string;
  /** Si es true, representa un recurso recolectable/loot y frena la expansión recursiva por defecto. */
  isBaseResource: boolean;
  /** Lista de utilidades directas de este objeto cuando actúa como input o recurso independiente. */
  inputUses: string[];
  notes: string;
  /** Inventario aproximado en base (opcional, útil en coop). */
  stockCount?: number;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
}

export type IngredientRole = 'consumable' | 'tool';

export interface RecipeIngredient {
  id: string;
  role: IngredientRole;
  itemId: string;
  /** Alternativas OR válidas para este hueco (p. ej. Trapo O Venda). */
  alternativeItemIds: string[];
  quantity: number;
  /** Para qué sirve este input dentro de esta receta en concreto. */
  purposeNote: string;
}

export interface RecipeOutput {
  itemId: string;
  quantity: number;
  isPrimary: boolean;
}

export interface Recipe {
  id: string;
  title: string;
  /** Categoría equivalente a los menús de PZ (Building, Crafting, Blacksmithing, etc.). */
  category: string;
  outputs: RecipeOutput[];
  /** Descripción clara de para qué sirve el output resultante. */
  outputPurpose: string;
  /** Etiquetas cortas de utilidad del output (ej. Arma, Construcción, Curación). */
  outputTags: string[];
  ingredients: RecipeIngredient[];
  station: string;
  skillRequirement: string;
  magazineOrBook: string;
  notes: string;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface NotebookMeta {
  id: string;
  name: string;
  mode: 'local' | 'cloud';
  ownerUid?: string;
  memberUids?: string[];
  memberNames?: Record<string, string>;
  inviteCode?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ObjectiveManualCheck {
  id: string;
  label: string;
  targetQty: number;
  collectedQty: number;
}

export interface CraftObjective {
  id: string;
  title: string;
  /** Si apunta a una receta/ítem, expande recursivamente los materiales base y herramientas. */
  recipeId?: string;
  targetQty: number;
  /** Progreso recolectado por itemId (para objetivos de receta). */
  collectedByItem: Record<string, number>;
  /** Ítems manuales adicionales o cuando el objetivo no está ligado a una receta. */
  manualChecks: ObjectiveManualCheck[];
  completed: boolean;
  notes: string;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SkillBook {
  id: string;
  skillName: string;
  normalizedSkillName: string;
  /** Números / volúmenes disponibles en base (ej. [1, 2, 4]). */
  ownedVolumes: number[];
  /** Volúmenes extra/especiales en texto libre (ej. "Revista Metalúrgico"). */
  extraNotes: string;
  updatedAt: number;
}

export interface CharacterSkill {
  id: string;
  name: string;
  level: number;
}

export interface SurvivorCharacter {
  id: string;
  ownerUid: string;
  ownerName: string;
  name: string;
  occupation: string;
  status: 'alive' | 'dead';
  survivalTime: string;
  causeOfDeath: string;
  skills: CharacterSkill[];
  notes: string;
  createdAt: number;
  diedAt?: number;
  updatedAt: number;
}

export interface NotebookExport {
  version: 1;
  exportedAt: number;
  notebookName: string;
  items: Item[];
  recipes: Recipe[];
  objectives?: CraftObjective[];
  skillBooks?: SkillBook[];
  characters?: SurvivorCharacter[];
}

export interface CraftIngredientNode {
  ingredient: RecipeIngredient;
  item: Item | undefined;
  alternatives: Item[];
  neededQty: number;
  availableRecipes: Recipe[];
  chosenRecipe: Recipe | null;
  cycleDetected: boolean;
  isLeafBase: boolean;
  subTree: CraftTreeNode | null;
}

export interface CraftTreeNode {
  recipe: Recipe;
  primaryOutputItem: Item | undefined;
  yieldPerBatch: number;
  requestedQty: number;
  batchesNeeded: number;
  totalProduced: number;
  surplusQty: number;
  ingredients: CraftIngredientNode[];
}

export interface AggregatedMaterial {
  itemId: string;
  item: Item | undefined;
  totalQuantity: number;
  hasRecipeButStoppedAsBase: boolean;
  hasNoRecipeYet: boolean;
}

export interface AggregatedTool {
  itemId: string;
  item: Item | undefined;
  minQuantity: number;
  usedInRecipeTitles: string[];
}

export interface CraftPlanSummary {
  root: CraftTreeNode;
  baseMaterials: AggregatedMaterial[];
  requiredTools: AggregatedTool[];
  undocumentedIngredients: Item[];
  totalStepsCount: number;
}

export interface ItemUsageSummary {
  item: Item;
  producedBy: Recipe[];
  usedAsConsumableIn: Array<{ recipe: Recipe; ingredient: RecipeIngredient; isAlternative: boolean }>;
  usedAsToolIn: Array<{ recipe: Recipe; ingredient: RecipeIngredient; isAlternative: boolean }>;
  downstreamProducts: Array<{ item: Item; depth: number; viaRecipeTitle: string }>;
}
