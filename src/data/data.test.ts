import { describe, expect, it } from 'vitest';
import { buildRealSquad, generateSquad } from '../engine/playerGenerator';
import leagueJson from './leagues/af-setubal-1div-2026-27.json';
import { bundledFiles, loadBundledWorld } from './bundled';
import { loadWorld } from './loader';
import { calculateOverall, LeagueFileSchema, PlayerSchema, SquadFileSchema } from './schemas';

const ctx = { clubId: 'grandolense', divisionLevel: 5, reputation: 32, seasonEndYear: 2027 };

describe('liga AF Setúbal 2026/27', () => {
  it('o ficheiro da liga passa no schema', () => {
    const result = LeagueFileSchema.safeParse(leagueJson);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it('tem 16 clubes, incluindo o Grandolense', () => {
    const league = LeagueFileSchema.parse(leagueJson);
    expect(league.clubs).toHaveLength(16);
    expect(league.clubs.map((c) => c.id)).toContain('grandolense');
  });

  it('todos os jogadores carregados passam no schema', () => {
    const world = loadBundledWorld();
    expect(Object.keys(world.playersByClub)).toHaveLength(16);
    for (const players of Object.values(world.playersByClub)) {
      for (const p of players) {
        const r = PlayerSchema.safeParse(p);
        expect(r.success, `${p.id}: ${JSON.stringify(r.error?.issues)}`).toBe(true);
      }
    }
  });

  it('carregar duas vezes dá o mesmo mundo', () => {
    expect(loadBundledWorld()).toEqual(loadBundledWorld());
  });
});

describe('plantéis', () => {
  it('o plantel gerado tem 22 jogadores, 2-3 GR e números únicos', () => {
    const squad = generateSquad(ctx);
    expect(squad).toHaveLength(22);
    const gks = squad.filter((p) => p.position === 'GR').length;
    expect(gks).toBeGreaterThanOrEqual(2);
    expect(gks).toBeLessThanOrEqual(3);
    expect(new Set(squad.map((p) => p.number)).size).toBe(22);
    expect(new Set(squad.map((p) => p.id)).size).toBe(22);
    expect(squad.every((p) => p.origin === 'generated')).toBe(true);
  });

  it('o plantel gerado é determinístico', () => {
    expect(generateSquad(ctx)).toEqual(generateSquad(ctx));
    expect(generateSquad(ctx)).not.toEqual(generateSquad({ ...ctx, clubId: 'montijo' }));
  });

  it('jogadores reais mantêm os dados do ficheiro e têm atributos estimados estáveis', () => {
    const file = SquadFileSchema.parse([
      { name: 'Tiago Matos', number: 9, position: 'PL', age: 24 },
      { name: 'Tiago Matos', number: 19, position: 'PL', age: 20, nationality: 'Brasil' },
    ]);
    const a = buildRealSquad(file, ctx);
    expect(a[0]).toMatchObject({ name: 'Tiago Matos', number: 9, nationality: 'Portugal', origin: 'real' });
    expect(a[0]!.id).not.toBe(a[1]!.id);
    expect(buildRealSquad(file, ctx)).toEqual(a);
    expect(calculateOverall(a[0]!)).toBeGreaterThan(0);
  });

  it('ficheiro de plantel com número repetido é rejeitado', () => {
    const r = SquadFileSchema.safeParse([
      { name: 'A', number: 1, position: 'GR', age: 20 },
      { name: 'B', number: 1, position: 'DC', age: 22 },
    ]);
    expect(r.success).toBe(false);
  });

  it('um plantel inválido não parte o carregamento: avisa e o plantel fica para gerar', () => {
    const world = loadWorld({ ...bundledFiles(), squadFiles: { grandolense: [{ name: 'Sem posição', number: 1, age: 20 }] } });
    expect(world.warnings.some((w) => w.includes('grandolense'))).toBe(true);
    expect(world.playersByClub.grandolense).toBeUndefined();
  });

  it('um plantel válido é usado em vez do gerado', () => {
    const world = loadWorld({
      ...bundledFiles(),
      squadFiles: { grandolense: [{ name: 'Rui Costa', number: 1, position: 'GR', age: 30 }] },
    });
    expect(world.warnings).toEqual([]);
    expect(world.playersByClub.grandolense).toHaveLength(1);
    expect(world.playersByClub.grandolense![0]!.origin).toBe('real');
  });
});
