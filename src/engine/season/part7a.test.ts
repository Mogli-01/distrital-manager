import { beforeAll, describe, expect, it } from 'vitest';
import { loadBundledLeague } from '../../data/bundled';
import { validateSave } from '../../data/saveFile';
import { buildMatchInput, newGame, playDay, userFixture } from './game';
import { addFormRating, FORM_MATCHES, formValue, matchContext, pitchOf, plannedTactic, refereeOf, tensionOf, weatherOf } from './matchday';
import { municipality } from './rivalry';
import { SAVE_VERSION, serializeGame } from './save';
import type { GameState } from './types';

const league = () => newGame({ world: loadBundledLeague(), userClubId: 'grandolense', managerName: 'Teste', seed: 1 });

describe('contexto do jogo', () => {
  const state = league();
  const setup = userFixture(state)!;

  it('é igual sempre que se calcula, e o público cabe no estádio', () => {
    const c = matchContext(state, setup);
    expect(matchContext(state, setup)).toEqual(c);
    expect(c.attendance).toBeLessThanOrEqual(state.clubs[setup.fixture.homeClubId]!.capacity);
    expect(c.strictness).toBeGreaterThanOrEqual(0.7);
    expect(c.strictness).toBeLessThanOrEqual(1.3);
  });

  it('o mesmo árbitro tem sempre o mesmo rigor', () => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 400; i++) {
      const r = refereeOf(7, i);
      expect(seen.get(r.referee) ?? r.strictness).toBe(r.strictness);
      seen.set(r.referee, r.strictness);
    }
    expect(new Set(seen.values()).size).toBeGreaterThan(5);
  });

  it('chove mais no inverno', () => {
    const rain = (date: string) => Array.from({ length: 500 }, (_, i) => weatherOf(date, i)).filter((w) => w === 'rain').length;
    expect(rain('2026-12-10')).toBeGreaterThan(rain('2026-05-10') * 2);
  });

  it('o piso indicado no clube vale mais do que a estimativa', () => {
    const s = league();
    expect(['grass', 'synthetic', 'dirt']).toContain(pitchOf(s, 'grandolense'));
    s.clubs.grandolense!.pitch = 'dirt';
    expect(pitchOf(s, 'grandolense')).toBe('dirt');
  });

  it('clubes do mesmo concelho fazem um dérbi', () => {
    const s = league();
    const clubs = Object.values(s.clubs);
    const pair = clubs.flatMap((a) => clubs.filter((b) => a.id < b.id && municipality(a) === municipality(b)).map((b) => [a, b] as const))[0]!;
    const fixture = { ...setup.fixture, homeClubId: pair[0].id, awayClubId: pair[1].id };
    expect(tensionOf(s, { ...setup, fixture })).toBe(2);
  });
});

describe('adversários e forma', () => {
  let state: GameState;
  beforeAll(() => {
    state = league();
  });

  it('a IA adapta-se e o jogador mantém a tática dele', () => {
    const input = buildMatchInput(state, userFixture(state)!);
    const mine = input.home.clubId === state.userClubId ? input.home : input.away;
    const other = mine === input.home ? input.away : input.home;
    expect(mine.aiCoach).toBe(false);
    expect(other.aiCoach).toBe(true);
    expect(mine.tactic).toEqual(state.tactics[state.userClubId]);
    const weak = league();
    for (const p of Object.values(weak.players)) {
      if (p.clubId === other.clubId) for (const k of Object.keys(p.attributes) as (keyof typeof p.attributes)[]) p.attributes[k] = 3;
    }
    expect(plannedTactic(weak, other.clubId, weak.userClubId, false).mentality).toBe(-1);
  });

  it('a forma guarda as últimas 5 notas', () => {
    for (let i = 0; i < 8; i++) playDay(state);
    expect(Object.values(state.form).every((f) => f.length <= FORM_MATCHES)).toBe(true);
    expect(Object.keys(state.form).length).toBeGreaterThan(100);
    const id = Object.keys(state.form)[0]!;
    for (let i = 0; i < 5; i++) addFormRating(state, id, 9);
    expect(formValue(state.form[id])).toBe(1);
    expect(formValue(undefined)).toBe(0);
    expect(formValue([9])).toBeLessThan(0.5);
  });

  it('uma gravação da versão 5 abre e ganha a forma e as formações', () => {
    const old = JSON.parse(serializeGame(league()));
    delete old.form;
    old.version = 5;
    for (const id of Object.keys(old.tactics)) old.tactics[id].formation = '4-4-2';
    const loaded = validateSave(old);
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.form).toEqual({});
    expect(new Set(Object.values(loaded.tactics).map((t) => t.formation)).size).toBeGreaterThan(1);
    expect(() => playDay(loaded)).not.toThrow();
  });
});
