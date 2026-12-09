import { describe, expect, it } from 'vitest';
import { runCalibration } from './calibrate';

// 10 000 jogos entre equipas equilibradas + 2 000 entre uma muito mais forte e uma fraca.
// Se falhar depois de mexer no motor, ajusta PARAMS em engine.ts e corre `npm run calibrate`.
describe('calibração do motor', () => {
  const r = runCalibration(10_000, 2_000);

  it('média de 2,4 a 2,9 golos por jogo', () => {
    expect(r.goalsPerMatch).toBeGreaterThanOrEqual(2.4);
    expect(r.goalsPerMatch).toBeLessThanOrEqual(2.9);
  });

  it('vitórias em casa entre 42% e 48%', () => {
    expect(r.homeWin).toBeGreaterThanOrEqual(0.42);
    expect(r.homeWin).toBeLessThanOrEqual(0.48);
  });

  it('empates entre 24% e 29%', () => {
    expect(r.draw).toBeGreaterThanOrEqual(0.24);
    expect(r.draw).toBeLessThanOrEqual(0.29);
  });

  it('1-0, 1-1 e 2-1 estão entre os resultados mais comuns', () => {
    const top = r.topScores.map((s) => s.split(' ')[0]);
    for (const score of ['1-0', '1-1', '2-1']) expect(top).toContain(score);
  });

  it('uma equipa muito mais forte ganha 65-80% das vezes, não 100%', () => {
    expect(r.strongWin).toBeGreaterThanOrEqual(0.65);
    expect(r.strongWin).toBeLessThanOrEqual(0.8);
  });

  it('o resto das estatísticas é realista', () => {
    expect(r.shotsPerTeam).toBeGreaterThan(8);
    expect(r.shotsPerTeam).toBeLessThan(17);
    expect(r.cornersPerMatch).toBeGreaterThan(5);
    expect(r.cornersPerMatch).toBeLessThan(13);
    expect(r.foulsPerMatch).toBeGreaterThan(15);
    expect(r.foulsPerMatch).toBeLessThan(32);
    expect(r.redsPerMatch).toBeLessThan(0.3);
  });
});
