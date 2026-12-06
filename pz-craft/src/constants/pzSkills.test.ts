import { describe, expect, it } from 'vitest';
import {
  ALL_PZ_SKILL_NAMES,
  getSkillLevelFromList,
  isStandardPzSkill,
  PZ_SKILL_CATEGORIES,
  setSkillLevelInList,
} from './pzSkills';

describe('pzSkills catalog (Build 42 EN)', () => {
  it('incluye las 6 categorías oficiales B42 y las 35 habilidades con sus nombres en inglés', () => {
    expect(PZ_SKILL_CATEGORIES).toHaveLength(6);
    expect(PZ_SKILL_CATEGORIES.map((c) => c.label)).toEqual([
      'Physical',
      'Combat - Melee',
      'Combat - Firearms',
      'Crafting',
      'Farming',
      'Survival',
    ]);
    expect(ALL_PZ_SKILL_NAMES).toHaveLength(35);
    expect(ALL_PZ_SKILL_NAMES).toContain('Running');
    expect(ALL_PZ_SKILL_NAMES).toContain('Welding');
    expect(ALL_PZ_SKILL_NAMES).toContain('Animal Care');
    expect(ALL_PZ_SKILL_NAMES).not.toContain('Sprinting');
    expect(ALL_PZ_SKILL_NAMES).not.toContain('Metalworking');
  });

  it('migra alias heredados (Sprinting -> Running, Metalworking -> Welding) sin duplicar', () => {
    const running = PZ_SKILL_CATEGORIES[0].skills.find((s) => s.name === 'Running')!;
    const welding = PZ_SKILL_CATEGORIES[3].skills.find((s) => s.name === 'Welding')!;

    expect(
      getSkillLevelFromList([{ id: 'pz_sprinting', name: 'Sprinting', level: 3 }], running)
    ).toBe(3);
    expect(
      getSkillLevelFromList([{ id: 'old', name: 'Metalworking', level: 5 }], welding)
    ).toBe(5);
    expect(isStandardPzSkill({ id: 'old', name: 'Sprinting', level: 2 })).toBe(true);
    expect(isStandardPzSkill({ id: 'mod', name: 'Music', level: 1 })).toBe(false);
  });

  it('lee y actualiza niveles entre 0 y 10 sin duplicar habilidades', () => {
    const carpentry = PZ_SKILL_CATEGORIES[3].skills.find((s) => s.name === 'Carpentry')!;
    let list = setSkillLevelInList([], carpentry, 4);
    expect(getSkillLevelFromList(list, carpentry)).toBe(4);

    list = setSkillLevelInList(list, carpentry, 15);
    expect(getSkillLevelFromList(list, carpentry)).toBe(10);
    expect(list).toHaveLength(1);

    list = setSkillLevelInList(list, carpentry, -2);
    expect(getSkillLevelFromList(list, carpentry)).toBe(0);
  });
});
