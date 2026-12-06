import { createId, normalizeName } from '../engine/craftGraph';
import type { CharacterSkill } from '../types/models';

export interface PzSkillDef {
  key: string;
  name: string;
  esName: string;
  aliases?: string[];
}

export interface PzSkillCategory {
  id: string;
  label: string;
  skills: PzSkillDef[];
}

/**
 * Catálogo oficial de Project Zomboid (Build 42, idioma inglés) extraído de PerkFactory + IG_UI.json.
 * Dentro de cada categoría las habilidades se ordenan alfabéticamente A-Z tal como en ISCharacterInfo.lua.
 */
export const PZ_SKILL_CATEGORIES: PzSkillCategory[] = [
  {
    id: 'physical',
    label: 'Physical',
    skills: [
      { key: 'fitness', name: 'Fitness', esName: 'Estado físico' },
      { key: 'lightfooted', name: 'Lightfooted', esName: 'Pies ligeros' },
      { key: 'nimble', name: 'Nimble', esName: 'Destreza' },
      { key: 'sprinting', name: 'Running', esName: 'Carrera', aliases: ['Sprinting'] },
      { key: 'sneaking', name: 'Sneaking', esName: 'Sigilo' },
      { key: 'strength', name: 'Strength', esName: 'Fuerza' },
    ],
  },
  {
    id: 'combat_melee',
    label: 'Combat - Melee',
    skills: [
      { key: 'axe', name: 'Axe', esName: 'Hacha' },
      {
        key: 'long_blade',
        name: 'Long Blade',
        esName: 'Arma de hoja larga',
        aliases: ['Hoja larga'],
      },
      {
        key: 'long_blunt',
        name: 'Long Blunt',
        esName: 'Arma larga contundente',
        aliases: ['Contundente larga'],
      },
      { key: 'maintenance', name: 'Maintenance', esName: 'Mantenimiento' },
      {
        key: 'short_blade',
        name: 'Short Blade',
        esName: 'Arma de hoja corta',
        aliases: ['Hoja corta'],
      },
      {
        key: 'short_blunt',
        name: 'Short Blunt',
        esName: 'Arma corta contundente',
        aliases: ['Contundente corta'],
      },
      { key: 'spear', name: 'Spear', esName: 'Lanza' },
    ],
  },
  {
    id: 'combat_firearms',
    label: 'Combat - Firearms',
    skills: [
      { key: 'aiming', name: 'Aiming', esName: 'Puntería' },
      { key: 'reloading', name: 'Reloading', esName: 'Recarga' },
    ],
  },
  {
    id: 'crafting',
    label: 'Crafting',
    skills: [
      { key: 'blacksmithing', name: 'Blacksmithing', esName: 'Herrería' },
      { key: 'carpentry', name: 'Carpentry', esName: 'Carpintería' },
      { key: 'carving', name: 'Carving', esName: 'Tallar', aliases: ['Tallado'] },
      { key: 'cooking', name: 'Cooking', esName: 'Cocina' },
      { key: 'electrical', name: 'Electrical', esName: 'Electrónica', aliases: ['Electricidad'] },
      { key: 'glassmaking', name: 'Glassmaking', esName: 'Cristalería', aliases: ['Vidriería'] },
      { key: 'knapping', name: 'Knapping', esName: 'Labrar piedra', aliases: ['Talla en piedra'] },
      { key: 'masonry', name: 'Masonry', esName: 'Albañilería' },
      { key: 'mechanics', name: 'Mechanics', esName: 'Mecánica' },
      { key: 'pottery', name: 'Pottery', esName: 'Alfarería' },
      { key: 'tailoring', name: 'Tailoring', esName: 'Sastrería' },
      {
        key: 'metalworking',
        name: 'Welding',
        esName: 'Metalistería',
        aliases: ['Metalworking', 'Metalistería / Soldadura'],
      },
    ],
  },
  {
    id: 'farming',
    label: 'Farming',
    skills: [
      { key: 'farming', name: 'Agriculture', esName: 'Agricultura', aliases: ['Farming'] },
      {
        key: 'animal_care',
        name: 'Animal Care',
        esName: 'Cuidado de animales',
        aliases: ['Cuidado animal', 'Husbandry'],
      },
      { key: 'butchering', name: 'Butchering', esName: 'Carnicería' },
    ],
  },
  {
    id: 'survival',
    label: 'Survival',
    skills: [
      { key: 'first_aid', name: 'First Aid', esName: 'Primeros auxilios' },
      { key: 'fishing', name: 'Fishing', esName: 'Pesca' },
      { key: 'foraging', name: 'Foraging', esName: 'Rebuscar' },
      { key: 'tracking', name: 'Tracking', esName: 'Rastreo' },
      { key: 'trapping', name: 'Trapping', esName: 'Trampas' },
    ],
  },
];

export const ALL_PZ_SKILL_NAMES = PZ_SKILL_CATEGORIES.flatMap((c) =>
  c.skills.map((s) => s.name)
);

function matchesSkillDef(skill: CharacterSkill, def: PzSkillDef): boolean {
  const n = normalizeName(skill.name);
  if (skill.id === `pz_${def.key}`) return true;
  if (n === normalizeName(def.name) || n === normalizeName(def.esName)) return true;
  return Boolean(def.aliases?.some((alias) => normalizeName(alias) === n));
}

export function isStandardPzSkill(skill: CharacterSkill): boolean {
  return PZ_SKILL_CATEGORIES.some((cat) =>
    cat.skills.some((def) => matchesSkillDef(skill, def))
  );
}

export function getSkillLevelFromList(skills: CharacterSkill[], def: PzSkillDef): number {
  const found = skills.find((s) => matchesSkillDef(s, def));
  return found ? Math.max(0, Math.min(10, found.level)) : 0;
}

export function setSkillLevelInList(
  skills: CharacterSkill[],
  def: PzSkillDef,
  nextLevel: number
): CharacterSkill[] {
  const clamped = Math.max(0, Math.min(10, Math.round(nextLevel)));
  const idx = skills.findIndex((s) => matchesSkillDef(s, def));
  if (idx >= 0) {
    const updated = [...skills];
    updated[idx] = { ...updated[idx], name: def.name, level: clamped };
    return updated;
  }
  return [
    ...skills,
    {
      id: `pz_${def.key}`,
      name: def.name,
      level: clamped,
    },
  ];
}

export function upsertCustomSkillInList(
  skills: CharacterSkill[],
  name: string,
  level: number
): CharacterSkill[] {
  const clean = name.trim();
  if (!clean) return skills;
  const clamped = Math.max(0, Math.min(10, Math.round(level)));
  const norm = normalizeName(clean);
  const idx = skills.findIndex((s) => normalizeName(s.name) === norm);
  if (idx >= 0) {
    const updated = [...skills];
    updated[idx] = { ...updated[idx], level: clamped };
    return updated;
  }
  return [...skills, { id: createId('skl'), name: clean, level: clamped }];
}
