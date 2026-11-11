import { wcagContrast } from 'culori';
import { describe, expect, test } from 'vitest';
import { readThemeVars } from './css-vars';

const themes = readThemeVars('src/app/globals.css');
const textPairs: [string, string][] = [
  ['--foreground', '--background'],
  ['--card-foreground', '--card'],
  ['--muted-foreground', '--background'],
  ['--muted-foreground', '--card'],
  ['--primary-foreground', '--primary'],
  ...['--income', '--expense', '--pending', '--transfer'].flatMap(
    (t) =>
      [
        [t, '--background'],
        [t, '--card'],
      ] as [string, string][],
  ),
];

describe.each(['light', 'dark'] as const)('tema %s', (name) => {
  const v = themes[name];

  test.each(textPairs)('%s sobre %s ≥ 4,5:1', (fg, bg) => {
    expect(v[fg], `${fg} definido`).toBeDefined();
    expect(v[bg], `${bg} definido`).toBeDefined();
    expect(wcagContrast(v[fg]!, v[bg]!)).toBeGreaterThanOrEqual(4.5);
  });

  test('cores de categoria ≥ 3:1 sobre o card e todas diferentes', () => {
    const cats = Array.from({ length: 12 }, (_, i) => v[`--cat-${i + 1}`]);
    cats.forEach((c, i) => {
      expect(c, `--cat-${i + 1} definido`).toBeDefined();
      expect(wcagContrast(c!, v['--card']!)).toBeGreaterThanOrEqual(3);
    });
    expect(new Set(cats).size).toBe(12);
  });
});
