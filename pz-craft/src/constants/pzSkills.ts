import { createId, normalizeName } from '../engine/craftGraph';
import type { CharacterSkill } from '../types/models';

export interface PzSkillDef {
  key: string;
  name: string;
  esName: string;
}

export interface PzSkillCategory {
  id: string;
  label: string;
  skills: PzSkillDef[];
}

export const PZ_SKILL_CATEGORIES: PzSkillCategory[] = [
  {
    id: 'passive',
    label: 'Pasivas (Passive)',
    skills: [
      { key: 'fitness', name: 'Fitness', esName: 'Estado físico' },
      { key: 'strength', name: 'Strength', esName: 'Fuerza' },
    ],
  },
  {
    id: 'agility',
    label: 'Agilidad (Agility)',
    skills: [
      { key: 'sprinting', name: 'Sprinting', esName: 'Carrera' },
      { key: 'lightfooted', name: 'Lightfooted', esName: 'Pies ligeros' },
      { key: 'nimble', name: 'Nimble', esName: 'Destreza' },
      { key: 'sneaking', name: 'Sneaking', esName: 'Sigilo' },
    ],
  },
  {
    id: 'combat',
    label: 'Combate (Combat)',
    skills: [
      { key: 'axe', name: 'Axe', esName: 'Hacha' },
      { key: 'long_blunt', name: 'Long Blunt', esName: 'Contundente larga' },
      { key: 'short_blunt', name: 'Short Blunt', esName: 'Contundente corta' },
      { key: 'long_blade', name: 'Long Blade', esName: 'Hoja larga' },
      { key: 'short_blade', name: 'Short Blade', esName: 'Hoja corta' },
      { key: 'spear', name: 'Spear', esName: 'Lanza' },
      { key: 'maintenance', name: 'Maintenance', esName: 'Mantenimiento' },
    ],
  },
  {
    id: 'crafting',
    label: 'Artesanía (Crafting)',
    skills: [
      { key: 'carpentry', name: 'Carpentry', esName: 'Carpintería' },
      { key: 'cooking', name: 'Cooking', esName: 'Cocina' },
      { key: 'farming', name: 'Agriculture', esName: 'Agricultura' },
      { key: 'first_aid', name: 'First Aid', esName: 'Primeros auxilios' },
      { key: 'electrical', name: 'Electrical', esName: 'Electricidad' },
      { key: 'metalworking', name: 'Metalworking', esName: 'Metalistería / Soldadura' },
      { key: 'mechanics', name: 'Mechanics', esName: 'Mecánica' },
      { key: 'tailoring', name: 'Tailoring', esName: 'Sastrería' },
      { key: 'blacksmithing', name: 'Blacksmithing', esName: 'Herrería' },
      { key: 'butchering', name: 'Butchering', esName: 'Carnicería' },
      { key: 'carving', name: 'Carving', esName: 'Tallado' },
      { key: 'glassmaking', name: 'Glassmaking', esName: 'Vidriería' },
      { key: 'knapping', name: 'Knapping', esName: 'Talla en piedra' },
      { key: 'masonry', name: 'Masonry', esName: 'Albañilería' },
      { key: 'pottery', name: 'Pottery', esName: 'Alfarería' },
    ],
  },
  {
    id: 'firearm',
    label: 'Armas de fuego (Firearm)',
    skills: [
      { key: 'aiming', name: 'Aiming', esName: 'Puntería' },
      { key: 'reloading', name: 'Reloading', esName: 'Recarga' },
    ],
  },
  {
    id: 'survivalist',
    label: 'Supervivencia (Survivalist)',
    skills: [
      { key: 'fishing', name: 'Fishing', esName: 'Pesca' },
      { key: 'trapping', name: 'Trapping', esName: 'Trampas' },
      { key: 'foraging', name: 'Foraging', esName: 'Rebuscar' },
      { key: 'tracking', name: 'Tracking', esName: 'Rastreo' },
      { key: 'animal_care', name: 'Animal Care', esName: 'Cuidado animal' },
    ],
  },
];

export const ALL_PZ_SKILL_NAMES = PZ_SKILL_CATEGORIES.flatMap((c) =>
  c.skills.map((s) => s.name)
);

function matchesSkillDef(skill: CharacterSkill, def: PzSkillDef): boolean {
  const n = normalizeName(skill.name);
  return (
    skill.id === `pz_${def.key}` ||
    n === normalizeName(def.name) ||
    n === normalizeName(def.esName)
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
