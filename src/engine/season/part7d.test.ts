import { describe, expect, it } from 'vitest';
import { loadBundledLeague, loadBundledWorld } from '../../data/bundled';
import { CoachProfileSchema } from '../../data/coachProfile';
import { parseSave } from '../../data/saveFile';
import { ACHIEVEMENTS, achievementPercent, unlockAchievements } from './achievements';
import { declineOffer, fire, resign, takeJob } from './board';
import { careerMatch, contractEnds, exportProfile, missingLicence, nextCourse, startCourse, tickCourse } from './career';
import { coachMarketMonth, coachName, createOffer, licensedFor, managerOffers, negotiateOffer, reachLevel } from './coachMarket';
import { changeReputation, coachTotals, createProfile, currentSpell, learn, requiredLicence } from './coachProfile';
import { levelOfClub } from './finance';
import { autoTakeJob, newGame, playDay, startNextSeason, waitForOffers } from './game';
import { migrateSave, serializeGame } from './save';
import { fireStaff, hireStaff, staffCandidates, staffCost, trainingQuality, injuryFactor } from './staff';
import type { GameState } from './types';

const league = (seed = 1) =>
  newGame({ world: loadBundledLeague(), userClubId: 'grandolense', managerName: 'Ana Reis', coach: { age: 41, nationality: 'CV', style: 'attacking' }, seed });
const pyramid = (seed = 1) => newGame({ world: loadBundledWorld(), userClubId: 'grandolense', managerName: 'T', seed });
const profile = () => createProfile({ name: 'T' }, 5, '2026-07-01', 600);
const match = { gf: 1, ga: 0, league: true, rivalry: 0 as const, atHome: true, full: false, output: null };

describe('perfil do treinador', () => {
  it('guarda a idade, a nacionalidade e o estilo, e valida sozinho (pronto para o servidor)', () => {
    const p = exportProfile(league());
    expect(p).toMatchObject({ name: 'Ana Reis', age: 41, nationality: 'CV', style: 'attacking', licence: 1 });
    expect(CoachProfileSchema.parse(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(p.attributes.motivation).toBeGreaterThan(p.attributes.tactics);
    expect(p.spells).toHaveLength(1);
  });

  it('os atributos sobem devagar e nunca passam de 20', () => {
    const p = profile();
    const before = p.attributes.tactics;
    for (let i = 0; i < 35; i++) learn(p, 'tactics', 0.014);
    expect(p.attributes.tactics - before).toBeGreaterThan(0.2);
    expect(p.attributes.tactics - before).toBeLessThan(1);
    for (let i = 0; i < 5000; i++) learn(p, 'tactics', 1);
    expect(p.attributes.tactics).toBeLessThanOrEqual(20);
  });

  it('a reputação tem teto por nível e muda no máximo 16 de cada vez', () => {
    const p = profile();
    for (let i = 0; i < 20; i++) changeReputation(p, 50, 5, '2027-06-30');
    expect(p.reputation).toBe(55);
    expect(reachLevel(p.reputation)).toBe(4);
    expect(p.reputationLog[1]!.value - p.reputationLog[0]!.value).toBe(16);
    changeReputation(p, -100, 5, '2027-06-30');
    expect(p.reputation).toBe(39);
  });
});

describe('licenças', () => {
  it('o curso custa dinheiro, demora semanas e dá a licença; entretanto manda o adjunto', () => {
    const s = league();
    expect(() => {
      s.career.profile.savings = 0;
      startCourse(s);
    }).toThrow(/dinheiro/);
    s.career.profile.savings = 1000;
    const normal = trainingQuality(s);
    const cost = nextCourse(s.career.profile)!.cost;
    startCourse(s);
    expect(s.career.profile.savings).toBe(1000 - cost);
    expect(trainingQuality(s)).toBeLessThan(normal);
    tickCourse(s, '2026-07-20');
    expect(s.career.profile.licence).toBe(1);
    tickCourse(s, '2026-08-20');
    expect(s.career.profile.licence).toBe(2);
    expect(s.career.course).toBeNull();
  });

  it('cada divisão exige um mínimo, e sem ele não há propostas', () => {
    expect([1, 2, 3, 4, 5, 7].map(requiredLicence)).toEqual([4, 4, 3, 2, 1, 1]);
    const s = pyramid();
    s.career.profile.reputation = 90;
    expect(managerOffers(s, 'up')).toEqual([]);
    s.career.profile.licence = 2;
    const offers = managerOffers(s, 'up');
    expect(offers.length).toBeGreaterThan(0);
    for (const c of offers) expect(licensedFor(s, c.id)).toBe(true);
    s.clubs[s.userClubId]!.divisionId = 'liga-3';
    expect(missingLicence(s)).toBe(3);
  });
});

describe('mercado de treinadores', () => {
  it('há despedimentos e contratações na IA, sempre iguais com a mesma seed', () => {
    const run = () => {
      const s = league(3);
      const first = { ...s.career.coaches };
      while (s.season.date < '2027-03-01') {
        s.board.confidence = 80;
        s.finance.negativeMonths = 0;
        playDay(s);
      }
      return { changed: Object.keys(first).filter((id) => s.career.coaches[id]?.name !== first[id]!.name), career: s.career };
    };
    const a = run();
    expect(a.changed.length).toBeGreaterThan(0);
    expect(a).toEqual(run());
  });

  it('um lugar vago acaba preenchido', () => {
    const s = league();
    delete s.career.coaches.montijo;
    s.career.vacancies.montijo = '2026-10-10';
    coachMarketMonth(s, '2026-10');
    expect(coachName(s, 'montijo')).toBeNull();
    coachMarketMonth(s, '2026-11');
    expect(coachName(s, 'montijo')).toBeTruthy();
  });

  it('negociar só se pode uma vez; recusar tira a proposta', () => {
    const s = league();
    s.board.offers = ['montijo', 'sesimbra'].map((id) => createOffer(s, s.clubs[id]!, '2026-08-31'));
    negotiateOffer(s, 'montijo', 'wage');
    if (s.board.offers.length === 2) expect(() => negotiateOffer(s, 'montijo', 'years')).toThrow(/Já negociaste/);
    declineOffer(s, 'sesimbra');
    expect(s.board.offers.some((o) => o.clubId === 'sesimbra')).toBe(false);
  });

  it('despedido, espera, muda de clube e a carreira continua com o histórico', () => {
    const s = pyramid(2);
    for (let i = 0; i < 6; i++) playDay(s);
    const old = s.userClubId;
    const played = coachTotals(s.career.profile).matches;
    expect(played).toBeGreaterThan(0);
    fire(s, 'Teste.');
    expect(s.career.profile.spells[0]).toMatchObject({ clubId: old, end: 'sacked' });
    expect(currentSpell(s.career.profile)).toBeUndefined();
    const date = s.season.date;
    waitForOffers(s);
    expect(s.season.date > date).toBe(true);
    expect(coachTotals(s.career.profile).matches).toBe(played);
    expect(s.board.offers.length).toBeGreaterThan(0);
    const offer = s.board.offers[0]!;
    takeJob(s, offer.clubId);
    expect(s.career.contract.wage).toBe(offer.wage);
    expect(coachName(s, old)).toBeTruthy();
    expect(s.career.coaches[offer.clubId]).toBeUndefined();
    while (coachTotals(s.career.profile).matches === played) playDay(s);
    expect(s.career.profile.spells).toHaveLength(2);
    expect(parseSave(serializeGame(s))).toEqual(JSON.parse(serializeGame(s)));
  });

  it('quem chega depois do último jogo não fica com os títulos nem a subida do clube novo', () => {
    const s = league(8);
    while (!s.season.finished) {
      s.board.confidence = 80;
      s.finance.negativeMonths = 0;
      playDay(s);
    }
    resign(s);
    const rep = s.career.profile.reputation;
    const champion = createOffer(s, s.clubs[Object.keys(s.clubs).find((id) => id !== s.userClubId)!]!, '2027-08-31');
    champion.years = 1;
    s.board.offers = [champion];
    takeJob(s, champion.clubId);
    expect(s.career.contract.until).toBe(2028);
    expect(s.inbox.some((m) => m.talk && m.talk.answer === null)).toBe(false);
    startNextSeason(s);
    expect(s.board.fired).toBe(false);
    expect(s.career.profile.reputation).toBe(rep);
    expect(currentSpell(s.career.profile)!.seasons).toBe(0);
    expect(coachTotals(s.career.profile).titles).toBe(0);
  });

  it('pode demitir-se, e pode esperar até à época seguinte', () => {
    const s = league();
    const rep = s.career.profile.reputation;
    resign(s);
    expect(s.career.profile.reputation).toBe(rep - 2);
    expect(() => resign(s)).toThrow();
    for (let i = 0; i < 14 && s.season.year === 2026; i++) waitForOffers(s);
    expect(s.season.year).toBe(2027);
    expect(s.history).toHaveLength(0);
    autoTakeJob(s);
    expect(() => playDay(s)).not.toThrow();
  });

  it('o contrato acaba: renova com a direção contente, senão sai', () => {
    const s = league();
    s.career.contract.until = 2027;
    s.board.confidence = 30;
    expect(contractEnds(s)).toBe(true);
    s.board.confidence = 80;
    expect(contractEnds(s)).toBe(false);
    expect(s.career.contract.until).toBe(2029);
  });
});

describe('equipa técnica', () => {
  it('contratar e dispensar mexe nos custos e nos efeitos', () => {
    const s = league();
    const cost = staffCost(s);
    const options = staffCandidates(s, 'fitness');
    expect(options).toEqual(staffCandidates(s, 'fitness'));
    hireStaff(s, 'fitness', options[0]!.id);
    expect(staffCost(s)).toBe(cost + options[0]!.wage);
    expect(injuryFactor(s)).toBeLessThan(1);
    fireStaff(s, 'fitness');
    expect(injuryFactor(s)).toBe(1);
    expect(() => hireStaff(s, 'fitness', 'nao-existe')).toThrow();
  });
});

describe('conquistas', () => {
  it('são cerca de 40, com ids diferentes, e começam todas por desbloquear', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(38);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    const p = league().career.profile;
    expect(unlockAchievements(p, '2026-07-01')).toEqual([]);
    expect(achievementPercent(p)).toBe(0);
  });

  it('desbloqueiam uma só vez e avisam', () => {
    const s = league();
    for (let i = 0; i < 5; i++) careerMatch(s, { ...match, rivalry: 2 });
    expect(Object.keys(s.career.profile.achievements)).toEqual(expect.arrayContaining(['first-win', 'streak-5', 'derby-1', 'derby-streak-5']));
    expect(s.inbox.filter((m) => m.title.includes('Primeira vitória'))).toHaveLength(1);
    s.career.profile.records.startLevel = 5;
    s.career.profile.records.bestLevel = 1;
    expect(unlockAchievements(s.career.profile, '2030-01-01').map((a) => a.id)).toContain('district-to-top');
  });
});

describe('gravações antigas', () => {
  it('uma gravação da versão 7 abre e o percurso vem do histórico', () => {
    const s = league(8);
    while (!s.season.finished) {
      s.board.confidence = 80;
      s.finance.negativeMonths = 0;
      playDay(s);
    }
    s.board.confidence = 80;
    startNextSeason(s);
    for (let i = 0; i < 4; i++) playDay(s);
    const { career: _c, ...rest } = JSON.parse(serializeGame(s));
    const old = { ...rest, version: 7, board: { confidence: 70, managerRep: 44, fired: false, offers: ['montijo'] } };
    expect(migrateSave(old).version).toBe(8);
    const loaded = parseSave(JSON.stringify(old));
    expect(loaded.career.profile.reputation).toBe(44);
    expect(loaded.career.profile.name).toBe('Ana Reis');
    expect(loaded.career.profile.spells[0]).toMatchObject({ clubId: 'grandolense', seasons: 1 });
    expect(coachTotals(loaded.career.profile).matches).toBeGreaterThan(30);
    expect(loaded.career.staff.assistant).not.toBeNull();
    expect(() => playDay(loaded)).not.toThrow();
  });
});

describe('15 épocas', () => {
  it('a reputação e as propostas fazem sentido e ninguém salta do distrital para a Liga', () => {
    const s: GameState = pyramid(5);
    const seen: string[] = [];
    for (let i = 0; i < 15; i++) {
      const level = levelOfClub(s, s.userClubId);
      const rep = s.career.profile.reputation;
      const course = nextCourse(s.career.profile);
      if (!s.career.course && course && s.career.profile.savings >= course.cost) startCourse(s);
      while (!s.season.finished) {
        autoTakeJob(s);
        playDay(s);
      }
      startNextSeason(s);
      const user = levelOfClub(s, s.userClubId);
      for (const o of s.board.offers) {
        const l = levelOfClub(s, o.clubId);
        expect(l, `época ${i}: proposta do nível ${l} para quem está no ${user}`).toBeGreaterThanOrEqual(user - 2);
        expect(licensedFor(s, o.clubId)).toBe(true);
        if (level >= 5) expect(l).toBeGreaterThanOrEqual(3);
      }
      expect(Math.abs(s.career.profile.reputation - rep)).toBeLessThanOrEqual(32);
      seen.push(`${level}:${Math.round(rep)}`);
      // Aceita sempre a melhor proposta de cima.
      const up = s.board.offers.find((o) => levelOfClub(s, o.clubId) < user);
      if (up) takeJob(s, up.clubId);
      expect(levelOfClub(s, s.userClubId)).toBeGreaterThanOrEqual(level - 3);
    }
    const p = s.career.profile;
    expect(p.age).toBe(53);
    expect(coachTotals(p).matches).toBeGreaterThan(300);
    expect(CoachProfileSchema.safeParse(p).success, seen.join(' ')).toBe(true);
    expect(parseSave(serializeGame(s))).toEqual(JSON.parse(serializeGame(s)));
  }, 120_000);
});
