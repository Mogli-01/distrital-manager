import { describe, expect, it } from 'vitest';
import { buildRealSquad, generateSquad } from '../engine/playerGenerator';
import leagueJson from './leagues/af-setubal-1div-2026-27.json';
import { bundledFiles, loadBundledWorld } from './bundled';
import { JuniorsFileSchema } from './juniors';
import { loadWorld } from './loader';
import { editorDataFrom, exportPackage, juniorsOf, updateJuniors, worldFromEditor } from './packages';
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

describe('juniores reais', () => {
  it('carrega os plantéis das duas divisões de Setúbal sem repetir números', () => {
    const world = loadBundledWorld();
    const teams = Object.entries(world.juniorsByClub);
    expect(teams.length).toBe(19);
    expect(world.clubs.filter((c) => c.divisionId === 'af-setubal-2div')).toHaveLength(16);
    for (const id of ['fabril-barreiro', 'pinhalnovense', 'almada-2015', 'd-joao-i']) {
      expect(world.clubs.find((c) => c.id === id)?.divisionId).toBe('af-setubal-2div');
    }
    for (const [id, team] of teams) {
      expect(world.clubs.some((c) => c.id === id)).toBe(true);
      expect(new Set(team.map((p) => p.number)).size).toBe(team.length);
    }
  });

  it('aceita idades de 15 a 19 anos ou em falta, sem inventar dados no Editor', () => {
    const entry = { name: 'Teste', number: 9, position: 'PL' };
    const parsed = JuniorsFileSchema.parse({ montijo: [entry] }).montijo![0]!;
    expect(parsed.age).toBeUndefined();
    expect(parsed.nationality).toBe('Desconhecida');
    for (const age of [15, 17, 18, 19, 14, 20, 17.5]) {
      const result = JuniorsFileSchema.safeParse({ montijo: [{ ...entry, age }] });
      expect(result.success).toBe(Number.isInteger(age) && age >= 15 && age <= 19);
    }
  });

  it('preserva os homónimos dos Pescadores e os plantéis das 14 equipas', () => {
    const teams = loadBundledWorld().juniorsByClub;
    const namesakes = teams['pescadores-costa-caparica']!.filter((p) => p.name === 'Rodrigo Silva');
    expect(namesakes.map((p) => p.position).sort()).toEqual(['MC', 'PL']);
    // Inclui a formação anterior do Amora e do Comércio e Indústria.
    // Os cinco jogadores já nos seniores não voltam a entrar nos juniores.
    const counts = Object.fromEntries(Object.entries(teams).map(([id, team]) => [id, team.length]));
    expect(counts).toMatchObject({
      grandolense: 22, 'almada-2015': 35, 'amora-b': 46, barreirense: 23, 'cova-da-piedade': 29,
      'charneca-caparica': 31, 'comercio-industria': 54, 'fabril-barreiro': 29, 'd-joao-i': 27,
      sesimbra: 25, 'pescadores-costa-caparica': 32, pinhalnovense: 27, 'seixal-1925': 27,
      'vasco-da-gama-sines': 26,
    });
  });

  it('o Editor anonimiza um júnior e o pacote leva-o', () => {
    const data = editorDataFrom(bundledFiles());
    const team = juniorsOf(data).montijo!.map((p, i) => ({ ...p, anonymized: i === 0 }));
    const edited = updateJuniors(data, 'montijo', team);
    expect(worldFromEditor(edited).juniorsByClub.montijo![0]!.anonymized).toBe(true);
    expect(exportPackage(edited, { scope: 'division', id: 'af-setubal-1div' }).juniors.montijo![0]!.anonymized).toBe(true);
    // Dados do Editor guardados antes de haver juniores reais.
    const { juniors: _j, ...old } = data;
    expect(Object.keys(worldFromEditor(old).juniorsByClub).length).toBeGreaterThanOrEqual(15);
  });
});
