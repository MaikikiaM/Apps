export const RECIPE_CATEGORIES = [
  'Building',
  'Crafting',
  'Carpentry',
  'Blacksmithing',
  'Pottery',
  'Masonry',
  'Carving',
  'Cooking',
  'Agriculture',
  'Tailoring',
  'Electrical',
  'Mechanics',
  'Medical',
  'Survival',
  'Glassmaking',
  'Other',
] as const;

export function getRecipeCategoryColor(category: string): string {
  const norm = category.trim().toLowerCase();
  if (norm === 'building' || norm === 'construccion' || norm === 'construcción') return '#f59e0b';
  if (norm === 'crafting') return '#84cc16';
  if (norm === 'blacksmithing' || norm === 'metalisteria' || norm === 'metalistería') return '#fb923c';
  if (norm === 'pottery' || norm === 'masonry') return '#e879f9';
  if (norm === 'carpentry' || norm === 'carpinteria' || norm === 'carpintería' || norm === 'carving') return '#a3e635';
  if (norm === 'cooking' || norm === 'agriculture') return '#34d399';
  if (norm === 'electrical' || norm === 'mechanics') return '#38bdf8';
  if (norm === 'medical') return '#fb7185';
  return '#94a3b8';
}

export const ITEM_CATEGORIES = [
  'Recurso base',
  'Herramienta',
  'Carpintería',
  'Metalistería',
  'Supervivencia',
  'Cocina',
  'Medicina',
  'Electrónica',
  'Mecánica',
  'Agricultura',
  'Sastrería',
  'Contenedor',
  'Otro',
] as const;

export const OUTPUT_PURPOSE_TAGS = [
  'Arma',
  'Construcción',
  'Herramienta',
  'Componente intermedio',
  'Supervivencia',
  'Curación',
  'Comida / Agua',
  'Almacenamiento',
  'Energía / Luz',
  'Reparación',
] as const;

export const INPUT_USE_SUGGESTIONS = [
  'Material básico',
  'Para atar / unir',
  'Combustible',
  'Herramienta de corte',
  'Herramienta de golpe',
  'Recipiente',
  'Curación / desinfección',
  'Pieza de desguace',
] as const;
