import { describe, expect, it } from 'vitest';
import {
  ALL_PZ_SKILL_NAMES,
  getSkillLevelFromList,
  PZ_SKILL_CATEGORIES,
  setSkillLevelInList,
} from './pzSkills';

describe('pzSkills catalog', () => {
  it('incluye las 6 categorías y todas las habilidades de Project Zomboid', () => {
    expect(PZ_SKILL_CATEGORIES).toHaveLength(6);
    expect(ALL_PZ_SKILL_NAMES.length).toBeGreaterThanOrEqual(34);
    expect(ALL_PZ_SKILL_NAMES).toContain('Carpentry');
    expect(ALL_PZ_SKILL_NAMES).toContain('Blacksmithing');
    expect(ALL_PZ_SKILL_NAMES).toContain('Animal Care');
  });

  it('lee y actualiza niveles entre 0 y 10 sin duplicar habilidades', () => {
    const carpentry = PZ_SKILL_CATEGORIES[3].skills[0];
    let list = setSkillLevelInList([], carpentry, 4);
    expect(getSkillLevelFromList(list, carpentry)).toBe(4);

    list = setSkillLevelInList(list, carpentry, 15);
    expect(getSkillLevelFromList(list, carpentry)).toBe(10);
    expect(list).toHaveLength(1);

    list = setSkillLevelInList(list, carpentry, -2);
    expect(getSkillLevelFromList(list, carpentry)).toBe(0);
  });
});
