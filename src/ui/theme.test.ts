import { describe, expect, it } from 'vitest';
import { clubAccent, contrast, inkOn, matchKits } from './theme';

const c = (primary: string, secondary: string) => ({ primary, secondary });

describe('cores', () => {
  it('a cor de destaque lê-se sempre bem', () => {
    for (const colors of [c('#000000', '#ffffff'), c('#0a1f5c', '#ffffff'), c('#7a0000', '#000000'), c('#ffffff', '#111111'), c('#1d7a3a', '#ffffff')]) {
      const accent = clubAccent(colors);
      expect(contrast(accent, '#0f1115')).toBeGreaterThan(4.5);
      expect(contrast(accent, inkOn(accent))).toBeGreaterThan(4.5);
    }
  });

  it('as duas equipas nunca jogam com cores parecidas', () => {
    const { home, away } = matchKits(c('#c8102e', '#ffffff'), c('#d01030', '#ffffff'));
    expect(away.shirt).not.toBe('#d01030');
    expect(home.shirt).toBe('#c8102e');
    expect(matchKits(c('#ffffff', '#000000'), c('#f0f0f0', '#ffffff')).away.shirt).toBe('#20242e');
  });
});
