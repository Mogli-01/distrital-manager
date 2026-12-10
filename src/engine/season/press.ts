// Imprensa local: notícias depois dos jogos e conferência antes dos jogos grandes.
// Tudo determinístico: a seed do jogo escolhe as frases.

import type { MatchOutput } from '../match/types';
import { createRng, deriveSeed, hashString } from '../rng';
import { changeMood } from './fans';
import { addMessage } from './inbox';
import { formValue } from './matchday';
import type { FixtureSetup, GameState, PressState, RivalryLevel } from './types';

export const emptyPress = (): PressState => ({ run: [], lastKind: '', lastTitle: '', relations: {}, conference: null });

/** Jornais inventados: cada associação tem sempre o mesmo. */
const PAPERS = ['O Pelado', 'A Voz da Bancada', 'Folha de Domingo', 'O Apito', 'Gazeta do Pontapé', 'Terceira Parte'];
export const localPaper = (state: GameState): string =>
  PAPERS[hashString(`paper:${state.clubs[state.userClubId]?.association ?? ''}`) % PAPERS.length]!;

// ---------------------------------------------------------------- notícias

type Kind =
  | 'derbyWin' | 'derbyLoss' | 'derbyDraw' | 'thrash' | 'thrashed' | 'comeback' | 'collapse'
  | 'hatTrick' | 'winStreak' | 'crisis' | 'unbeaten' | 'hotPlayer' | 'shutout' | 'lateWinner';

/** {c} = clube, {r} = rival, {s} = resultado, {p} = jogador, {n} = número. */
const NEWS: Record<Kind, { titles: readonly string[]; bodies: readonly string[] }> = {
  derbyWin: {
    titles: ['O dérbi é nosso! {c} vence {r}', 'Festa até às tantas: {c} ganha o dérbi', '{c} manda na zona', 'Peito feito: dérbi para {c}'],
    bodies: [
      'Resultado final: {s}. Esta semana ninguém atura os adeptos de {c} no café.',
      'Com {s} no marcador, {c} pode gozar com os vizinhos até ao próximo encontro.',
      'Houve buzinas na rua e cachecóis nas varandas. {s} e uma semana inteira de conversa.',
    ],
  },
  derbyLoss: {
    titles: ['Dérbi amargo: {r} leva a melhor', 'Semana longa pela frente: {c} perde o dérbi', '{r} cala a bancada de {c}', 'Vizinhos em festa, {c} de cabeça baixa'],
    bodies: [
      'O {s} vai doer durante muito tempo. Os adeptos pedem resposta já no próximo jogo.',
      'Perder é mau, perder com {r} é pior. Ficou {s}.',
      'À saída ninguém queria falar. {s}, e o rival a cantar.',
    ],
  },
  derbyDraw: {
    titles: ['Dérbi sem dono', 'Ninguém se ri: {c} e {r} empatam', 'Faíscas, gritos e um ponto para cada lado'],
    bodies: [
      'Acabou {s}. Amanhã no trabalho, empate técnico.',
      'Muita garra, muitos nervos e {s} no fim. Fica tudo para a próxima.',
      'O {s} não serve a ninguém, mas ninguém perdeu a face.',
    ],
  },
  thrash: {
    titles: ['Vendaval de {c}!', '{c} passa por cima de {r}', 'Chuva de golos: {s}', 'Rolo compressor chamado {c}'],
    bodies: [
      'Foi {s}, e podia ter sido pior para {r}.',
      'Uma tarde para recordar: {s}. O guarda-redes adversário vai sonhar com isto.',
      '{c} jogou, marcou e encantou. {s} sem apelo nem agravo.',
    ],
  },
  thrashed: {
    titles: ['Tarde negra para {c}', '{c} de joelhos frente a {r}', 'Pesadelo: {s}', 'Desastre sem explicação em {c}'],
    bodies: [
      'O {s} deixa marcas. O treinador terá muito para explicar.',
      'Nada correu bem: {s}. A viagem para casa foi feita em silêncio.',
      'Os adeptos começaram a sair antes do fim. Ficou {s}.',
    ],
  },
  comeback: {
    titles: ['Reviravolta épica de {c}', 'Estava perdido e ganhou-se!', '{c} nunca desiste', 'De trás para a frente: {c} vira o jogo'],
    bodies: [
      'A perder, {c} foi buscar forças onde não havia e acabou a vencer: {s}.',
      'Quem saiu mais cedo arrependeu-se. {s} depois de estar em desvantagem.',
      'Coração, pulmão e golos. {s}, com a bancada em delírio.',
    ],
  },
  collapse: {
    titles: ['{c} deixa fugir o pássaro da mão', 'Na mão e perdido', 'Vantagem desperdiçada: {r} agradece'],
    bodies: [
      'Esteve a ganhar e acabou derrotado: {s}.',
      'Um apagão que custou caro. Ficou {s}.',
      'O jogo parecia controlado, mas {r} não concordou. {s}.',
    ],
  },
  hatTrick: {
    titles: ['{p} leva a bola para casa', '{n} vezes {p}!', 'Os golos de {p} fazem sonhar {c}', 'Tarde de gala para {p}'],
    bodies: [
      '{p} marcou {n} golos no {s}. Há quem já fale em estátua.',
      'Com {n} golos, {p} foi dono e senhor do jogo.',
      'Os defesas ainda andam à procura de {p}, que marcou {n}.',
    ],
  },
  winStreak: {
    titles: ['{n} vitórias seguidas: quem pára {c}?', '{c} não larga o acelerador', 'A máquina de {c} não abranda', 'Já são {n}! {c} só sabe ganhar'],
    bodies: [
      'São {n} triunfos consecutivos. Nos cafés já se fazem contas.',
      'O segredo? "Trabalho e sardinhas", diz um adepto. {n} vitórias seguidas.',
      '{c} vive um momento de graça: {n} jogos, {n} vitórias.',
    ],
  },
  crisis: {
    titles: ['Crise em {c}: {n} jogos sem ganhar', 'Contestação sobe de tom em {c}', 'Onde anda a equipa de {c}?', 'Nuvens negras sobre {c}'],
    bodies: [
      '{n} jogos sem vencer. Nas bancadas já se ouvem assobios.',
      'A paciência tem limites e os de {c} estão perto do seu: {n} jogos sem ganhar.',
      'Reuniões, conversas e caras fechadas. São {n} jogos sem o sabor da vitória.',
    ],
  },
  unbeaten: {
    titles: ['{c} há {n} jogos sem perder', 'Muralha chamada {c}', 'Ninguém derruba {c}'],
    bodies: [
      'São {n} jogos sem conhecer a derrota.',
      'Já lá vão {n}. Difícil de bater, {c} ganha respeito.',
      'Pontinho a pontinho, {c} soma {n} jogos sem perder.',
    ],
  },
  hotPlayer: {
    titles: ['Não há quem pare {p}', 'O momento de {p}', 'Toda a gente fala de {p}', '{p} em estado de graça'],
    bodies: [
      '{p} tem sido o melhor de {c} nas últimas semanas. Há olheiros a tirar apontamentos.',
      'Jogo após jogo, {p} faz a diferença.',
      'No balneário brincam: "deem a bola a {p} e saiam da frente".',
    ],
  },
  shutout: {
    titles: ['Baliza fechada: {c} não sofre', 'Cadeado na defesa de {c}', 'Nem um golo: {c} segura {r}'],
    bodies: [
      '{c} venceu por {s} e o guarda-redes quase não se sujou.',
      'Defesa de betão e {s} no fim.',
      'Sofrer? Nem pensar. {s} e a vitória no saco.',
    ],
  },
  lateWinner: {
    titles: ['Golo no fim leva a bancada à loucura', 'Até ao último suspiro: {c} vence {r}', 'Quem sai cedo perde o melhor'],
    bodies: [
      'O golo decisivo chegou já nos minutos finais: {s}.',
      'O jogo caminhava para o empate, mas {c} não deixou. {s}.',
      'Houve abraços a desconhecidos na bancada. {s} mesmo a acabar.',
    ],
  },
};

export interface PressMatch {
  setup: FixtureSetup;
  rivalId: string;
  rivalry: RivalryLevel;
  gf: number;
  ga: number;
  atHome: boolean;
  output: MatchOutput | null;
}

function trailing(run: readonly string[], ok: (r: string) => boolean): number {
  let n = 0;
  for (let i = run.length - 1; i >= 0 && ok(run[i]!); i--) n++;
  return n;
}

/** Guarda o resultado na série recente (V, E, D). */
export function pushRun(state: GameState, gf: number, ga: number): void {
  const letter: 'V' | 'E' | 'D' = gf > ga ? 'V' : gf < ga ? 'D' : 'E';
  state.press.run = [...state.press.run, letter].slice(-15);
}

interface Story {
  kind: Kind;
  p?: string;
  n?: number;
}

/** O que se passou dentro do jogo: reviravoltas, golos no fim, três golos do mesmo. */
function matchStories(state: GameState, m: PressMatch): Story[] {
  const out: Story[] = [];
  const won = m.gf > m.ga;
  const lost = m.gf < m.ga;
  const side = m.atHome ? 'home' : 'away';
  const goals = m.output?.events.filter((e) => e.type === 'goal') ?? [];
  let mine = 0;
  let theirs = 0;
  let behind = false;
  let ahead = false;
  const scored = new Map<string, number>();
  for (const e of goals) {
    if (e.side === side) mine++;
    else theirs++;
    behind ||= mine < theirs;
    ahead ||= mine > theirs;
    if (e.side === side && e.playerId && e.goalType !== 'ownGoal') scored.set(e.playerId, (scored.get(e.playerId) ?? 0) + 1);
  }
  if (won && behind) out.push({ kind: 'comeback' });
  if (lost && ahead) out.push({ kind: 'collapse' });
  const hat = [...scored].find(([, n]) => n >= 3);
  if (hat && state.players[hat[0]]) out.push({ kind: 'hatTrick', p: state.players[hat[0]]!.name, n: hat[1] });
  const last = goals.at(-1);
  if (won && m.gf - m.ga === 1 && last?.side === side && last.minute >= 85) out.push({ kind: 'lateWinner' });
  return out;
}

/** Histórias possíveis depois do jogo, da mais importante para a menos. */
function stories(state: GameState, m: PressMatch): Story[] {
  const out: Story[] = [];
  const won = m.gf > m.ga;
  if (m.rivalry > 0) out.push({ kind: won ? 'derbyWin' : m.gf < m.ga ? 'derbyLoss' : 'derbyDraw' });
  if (m.gf - m.ga >= 4) out.push({ kind: 'thrash' });
  if (m.ga - m.gf >= 4) out.push({ kind: 'thrashed' });
  out.push(...matchStories(state, m));

  const wins = trailing(state.press.run, (r) => r === 'V');
  const winless = trailing(state.press.run, (r) => r !== 'V');
  const unbeaten = trailing(state.press.run, (r) => r !== 'D');
  if (wins >= 3 && wins % 2 === 1) out.push({ kind: 'winStreak', n: wins });
  if (winless >= 4 && winless % 2 === 0) out.push({ kind: 'crisis', n: winless });
  if (unbeaten >= 6 && unbeaten % 3 === 0 && wins < 3) out.push({ kind: 'unbeaten', n: unbeaten });
  const hot = Object.keys(m.output?.ratings ?? {})
    .filter((id) => state.players[id]?.clubId === state.userClubId && formValue(state.form[id]) >= 0.7)
    .sort((a, b) => formValue(state.form[b]) - formValue(state.form[a]) || a.localeCompare(b))[0];
  if (hot) out.push({ kind: 'hotPlayer', p: state.players[hot]!.name });
  if (won && m.ga === 0) out.push({ kind: 'shutout' });
  return out;
}

/** Notícia do jogo do clube do jogador: no máximo uma, e nunca do mesmo tipo duas jornadas seguidas. */
export function pressAfterMatch(state: GameState, m: PressMatch): void {
  const story = stories(state, m).find((s) => s.kind !== state.press.lastKind);
  if (!story) {
    state.press.lastKind = '';
    return;
  }
  const rng = createRng(deriveSeed(state.seed, `press:${m.setup.fixture.id}:${state.season.year}`));
  const score = m.atHome ? `${m.gf}-${m.ga}` : `${m.ga}-${m.gf}`;
  const fill = (t: string) =>
    t
      .replace(/\{c\}/g, state.clubs[state.userClubId]!.shortName)
      .replace(/\{r\}/g, state.clubs[m.rivalId]?.shortName ?? 'o adversário')
      .replace(/\{s\}/g, score)
      .replace(/\{p\}/g, story.p ?? '')
      .replace(/\{n\}/g, String(story.n ?? ''));
  const news = NEWS[story.kind];
  const title = rng.pick(news.titles.map(fill).filter((t) => t !== state.press.lastTitle));
  state.press.lastKind = story.kind;
  state.press.lastTitle = title;
  addMessage(state, 'press', title, { body: `${fill(rng.pick(news.bodies))} (${localPaper(state)})` });
}

// ---------------------------------------------------------------- conferência de imprensa

/** Tom de cada resposta, pela ordem em que aparecem. */
export const TONES = ['calm', 'confident', 'provocative'] as const;
export type Tone = (typeof TONES)[number];
export const TONE_LABELS: Record<Tone, string> = { calm: 'Calmo', confident: 'Confiante', provocative: 'Provocador' };
export const QUESTIONS_PER_CONFERENCE = 3;

/** {r} = rival. */
export const QUESTIONS: readonly { text: string; answers: readonly [string, string, string] }[] = [
  {
    text: 'Este jogo com {r} é diferente dos outros?',
    answers: ['É um jogo como os outros.', 'É destes jogos que gostamos. Estamos prontos.', 'Para eles é o jogo do ano. Para nós é mais um.'],
  },
  {
    text: 'O que espera de {r}?',
    answers: ['Uma equipa bem organizada, que respeitamos.', 'Um jogo duro, mas somos melhores.', 'Muita conversa e pouco futebol, como sempre.'],
  },
  {
    text: 'A pressão está do vosso lado?',
    answers: ['A pressão faz parte. Temos de ter cabeça fria.', 'Gostamos de pressão. Joga-se melhor assim.', 'Pressão têm eles, que não dormem há uma semana.'],
  },
  {
    text: 'Uma mensagem para os adeptos?',
    answers: ['Que apareçam e apoiem com desportivismo.', 'Venham, que não vão sair desiludidos.', 'Tragam lenços, para emprestar aos do outro lado.'],
  },
  {
    text: 'Quem é o favorito?',
    answers: ['Nestes jogos não há favoritos.', 'Nós. Trabalhámos para isso.', 'Perguntem-lhes a eles, se tiverem coragem de responder.'],
  },
  {
    text: 'Já falou com o treinador adversário?',
    answers: ['É um bom colega. Desejo-lhe sorte nos outros jogos.', 'Falamos no fim, depois de ganharmos.', 'Não tenho nada para aprender com ele.'],
  },
];

/** Perguntas da conferência de um jogo (índices em QUESTIONS). */
export function conferenceQuestions(state: GameState, setup: FixtureSetup): number[] {
  const rng = createRng(deriveSeed(state.seed, `conference:${setup.fixture.id}`));
  const pool = QUESTIONS.map((_, i) => i);
  const picked: number[] = [];
  while (picked.length < QUESTIONS_PER_CONFERENCE) picked.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  return picked;
}

export const conferenceDone = (state: GameState, setup: FixtureSetup): boolean =>
  state.press.conference?.fixtureId === setup.fixture.id && state.press.conference.year === state.season.year;

function teamMorale(state: GameState, clubId: string, delta: (morale: number) => number) {
  for (const p of Object.values(state.players)) {
    if (p.clubId === clubId) p.morale = Math.round(Math.min(100, Math.max(0, p.morale + delta(p.morale))));
  }
}

/** Aplica as respostas (0 = calmo, 1 = confiante, 2 = provocador). Devolve o que mudou, em texto. */
export function answerConference(state: GameState, setup: FixtureSetup, answers: readonly number[]): string {
  const { fixture } = setup;
  if (conferenceDone(state, setup)) throw new Error('Já deste esta conferência de imprensa.');
  if (answers.length !== QUESTIONS_PER_CONFERENCE || answers.some((a) => !TONES[a])) throw new Error('Respostas inválidas.');
  const rivalId = fixture.homeClubId === state.userClubId ? fixture.awayClubId : fixture.homeClubId;
  const count = (t: Tone) => answers.filter((a) => TONES[a] === t).length;
  const calm = count('calm');
  const confident = count('confident');
  const provocative = count('provocative');
  const struggling = trailing(state.press.run, (r) => r !== 'V') >= 3;
  // Calmo: tranquiliza quem está em baixo. Confiante: anima, menos quando os resultados o desmentem.
  // Provocador: incendeia o balneário, mas também o do rival.
  teamMorale(state, state.userClubId, (m) => calm * (m < 60 ? 2 : 0.5) + confident * (struggling ? 0 : 1.5) + provocative * 2);
  teamMorale(state, rivalId, () => provocative * 1.5);
  state.press.relations[rivalId] = Math.min(100, Math.max(-100, (state.press.relations[rivalId] ?? 0) + calm * 3 - provocative * 12));
  state.press.conference = { fixtureId: fixture.id, year: state.season.year, provocative };
  const rival = state.clubs[rivalId]?.shortName ?? 'o rival';
  if (provocative >= 2) return `O balneário ferve, mas o de ${rival} também. Se perderes, vão cobrar-te estas palavras.`;
  if (confident >= 2) {
    return struggling
      ? 'Os jogadores ouviram, mas com estes resultados ninguém se deixou convencer.'
      : 'A equipa gostou de ouvir. O balneário está mais animado.';
  }
  if (calm >= 2) return 'Serenidade no balneário. Quem andava em baixo ficou mais tranquilo.';
  return 'Uma conferência equilibrada. O balneário está um pouco mais animado.';
}

/** Depois do jogo, as provocações cobram-se (ou celebram-se). */
export function conferenceAftermath(state: GameState, setup: FixtureSetup, gf: number, ga: number): void {
  const c = state.press.conference;
  if (!c || !conferenceDone(state, setup) || c.provocative === 0 || gf === ga) return;
  const sign = gf > ga ? 1 : -1;
  changeMood(state, sign * c.provocative * 1.5);
  if (sign < 0) teamMorale(state, state.userClubId, () => -c.provocative);
}
