import { describe, expect, it } from 'vitest';
import { loadBundledLeague } from '../../data/bundled';
import { competitionOf, newGame, playDay, standings } from './game';
import { currentUserLineup } from './lineupEdit';
import { fold, searchPlayers } from './market';
import { matchReadiness } from './readiness';
import { positionHistory } from './stats';

const league = () => newGame({ world: loadBundledLeague(), userClubId: 'grandolense', managerName: 'Teste', seed: 1 });

describe('apoio aos ecrãs', () => {
  it('a evolução na tabela acaba no lugar atual', () => {
    const s = league();
    const comp = () => competitionOf(s, s.userClubId)!;
    expect(positionHistory(s, comp(), s.userClubId)).toEqual([]);
    for (let i = 0; i < 4; i++) playDay(s);
    const h = positionHistory(s, comp(), s.userClubId);
    expect(h).toHaveLength(4);
    expect(h.at(-1)).toBe(standings(s, comp().id).findIndex((r) => r.clubId === s.userClubId) + 1);
    expect(positionHistory(s, comp(), 'nao-existe')).toEqual([]);
  });

  it('avisa quando um titular está castigado ou cansado', () => {
    const s = league();
    expect(matchReadiness(s)).toEqual([]);
    s.userLineup = currentUserLineup(s);
    const [a, b] = [s.userLineup.slots[3]!, s.userLineup.slots[4]!];
    s.status[a] = { injury: 0, suspension: 1, yellows: 5 };
    s.players[b]!.fitness = 40;
    const texts = matchReadiness(s).map((i) => i.text);
    expect(texts.some((t) => t.includes('castigado'))).toBe(true);
    expect(texts.some((t) => t.includes('cansado'))).toBe(true);
  });

  it('procura no mercado pelo nome, sem ligar a acentos', () => {
    const s = league();
    const target = searchPlayers(s, {}, 500).find((r) => /[áéíóúãç]/i.test(r.player.name))!.player;
    expect(searchPlayers(s, { name: fold(target.name).toUpperCase() }, 500).some((r) => r.player.id === target.id)).toBe(true);
    expect(searchPlayers(s, { name: 'zzzzz' })).toEqual([]);
  });
});
