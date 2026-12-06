import { describe, expect, it } from 'vitest';
import { APP_CHANGELOG } from './changelog';

describe('APP_CHANGELOG', () => {
  it('solo registra versiones mayores o de décima (x.x.0) y nunca centésimas', () => {
    expect(APP_CHANGELOG.length).toBeGreaterThan(0);
    for (const entry of APP_CHANGELOG) {
      expect(entry.version).toMatch(/^\d+\.\d+\.0$/);
      expect(entry.changes.length).toBeGreaterThan(0);
    }
  });
});
