// Frases de relato em PT-PT. {p} = jogador, {a} = segundo jogador, {t} = equipa.

import type { Rng } from '../rng';

export type CommentaryKey =
  | 'kickoff' | 'halftime' | 'fulltime'
  | 'extraTime' | 'shootoutStart' | 'shootoutScored' | 'shootoutMissed' | 'shootoutSaved' | 'shootoutWin'
  | 'goal' | 'goalAssisted' | 'goalHeader' | 'goalPenalty' | 'goalFreeKick'
  | 'miss' | 'missHeader' | 'missFreeKick' | 'save' | 'saveHeader' | 'saveFreeKick'
  | 'corner' | 'foul' | 'yellow' | 'secondYellow' | 'red'
  | 'injury' | 'penalty' | 'penaltyMiss' | 'penaltySaved'
  | 'substitution' | 'tactic'
  | 'goalCounter' | 'ownGoal' | 'missLong' | 'coachAttack' | 'coachDefend';

const LINES: Record<CommentaryKey, readonly string[]> = {
  kickoff: [
    'Apita o árbitro, começa o jogo!',
    'Bola a rolar! Arranca a partida.',
  ],
  halftime: [
    'Intervalo. As equipas recolhem aos balneários.',
    'Fim da primeira parte.',
  ],
  extraTime: [
    'Empate no fim dos 90 minutos. Vamos para prolongamento!',
    'Tudo igual! O jogo segue para o prolongamento.',
  ],
  shootoutStart: [
    'Continua empatado. Vai decidir-se nos penáltis!',
    'Fim do prolongamento sem vencedor: desempate por grandes penalidades.',
  ],
  shootoutScored: [
    '{p} marca no desempate.',
    '{p} não falha: golo.',
  ],
  shootoutMissed: [
    '{p} atira para fora no desempate!',
    '{p} falha! A bola vai por cima.',
  ],
  shootoutSaved: [
    '{a} defende o penálti de {p}!',
    'Que defesa de {a} ao remate de {p}!',
  ],
  shootoutWin: [
    'O {t} vence nos penáltis e segue em frente!',
    'Acabou! O {t} ganha o desempate!',
  ],
  fulltime: [
    'Apito final! Acabou o jogo.',
    'Terminou! O árbitro dá o jogo por encerrado.',
  ],
  goal: [
    'GOLO! Remate cruzado de {p}, sem hipótese para o guarda-redes!',
    'GOLO do {t}! {p} aparece sozinho e não perdoa!',
    'GOLO! {p} dispara de fora da área e a bola só para no fundo da baliza!',
    'GOLO! Que confusão na área e {p} empurra para dentro!',
  ],
  goalAssisted: [
    'GOLO! Grande passe de {a} e {p} finaliza com classe!',
    'GOLO do {t}! {a} serve {p}, que remata para o fundo das redes!',
    'GOLO! Jogada de entendimento entre {a} e {p}, que encosta para golo!',
    'GOLO! {a} rasga a defesa e {p} faz o resto!',
  ],
  goalHeader: [
    'GOLO! {p} sobe mais alto que todos e cabeceia para o golo!',
    'GOLO de cabeça! Cruzamento de {a} e {p} desvia para dentro!',
  ],
  goalPenalty: [
    'GOLO! {p} não falha da marca dos onze metros!',
    'GOLO! {p} engana o guarda-redes e converte o penálti!',
  ],
  miss: [
    '{p} remata, mas a bola sai por cima da barra.',
    'Remate de {p} ao lado do poste!',
    '{p} tenta a sorte de longe, sem perigo.',
    'Oportunidade para {p}, mas o remate sai torto.',
  ],
  missHeader: [
    'Cabeceamento de {p} para fora.',
    '{p} chega ao cruzamento, mas cabeceia por cima.',
  ],
  save: [
    'Remate de {p}, grande defesa de {a}!',
    '{a} voa e evita o golo a {p}!',
    '{p} remata forte, {a} segura sem problemas.',
  ],
  goalFreeKick: [
    'GOLO! Livre direto de {p}, a bola contorna a barreira e entra!',
    'GOLO de livre! {p} coloca a bola no ângulo!',
  ],
  missFreeKick: [
    'Livre direto de {p}, a bola passa por cima da barra.',
    '{p} bate o livre contra a barreira.',
  ],
  saveFreeKick: [
    'Livre de {p}, {a} voa e defende!',
    '{p} tenta o livre direto, mas {a} encaixa.',
  ],
  saveHeader: [
    'Cabeceamento de {p}, {a} defende com segurança.',
    '{p} cabeceia à baliza, mas {a} está atento!',
  ],
  corner: [
    'Canto para o {t}.',
    'A bola sai pela linha de fundo: pontapé de canto para o {t}.',
  ],
  foul: [
    'Falta de {p}.',
    '{p} derruba o adversário. Falta.',
    'O árbitro assinala falta de {p}.',
  ],
  yellow: [
    'Cartão amarelo para {p}.',
    '{p} vê o amarelo por entrada dura.',
  ],
  secondYellow: [
    'Segundo amarelo para {p}! Está expulso!',
    '{p} vê o segundo amarelo e vai mais cedo para o balneário.',
  ],
  red: [
    'Vermelho direto para {p}! O {t} fica reduzido a dez!',
    'Expulsão! {p} vê o cartão vermelho direto.',
  ],
  injury: [
    '{p} fica no relvado com queixas. Parece lesionado.',
    'Lesão de {p}, que não pode continuar.',
  ],
  penalty: [
    'PENÁLTI! Falta de {p} dentro da área!',
    'O árbitro aponta para a marca de penálti! {p} derrubou o adversário.',
  ],
  penaltyMiss: [
    '{p} falha o penálti! A bola sai ao lado!',
    'Penálti desperdiçado! {p} atira por cima.',
  ],
  penaltySaved: [
    '{a} defende o penálti de {p}!',
    'Que defesa! {a} adivinha o lado e trava o penálti de {p}.',
  ],
  substitution: [
    'Substituição no {t}: sai {p}, entra {a}.',
    'Mexida no {t}: {a} rende {p}.',
  ],
  goalCounter: [
    'GOLO! Contra-ataque fulminante do {t} e {p} não perdoa!',
    'GOLO! Recuperação, três toques e {p} aparece na cara do guarda-redes!',
    'GOLO do {t}! Apanhou a defesa descompensada e {p} fez o resto!',
  ],
  ownGoal: [
    'AUTOGOLO! {p} desvia para a própria baliza! Golo do {t}.',
    'Que infelicidade! {p} tenta cortar e marca na própria baliza. Golo do {t}.',
  ],
  missLong: [
    '{p} tenta de longe, mas a bola sai muito por cima.',
    'Remate de meia distância de {p}, ao lado.',
  ],
  coachAttack: [
    'O treinador do {t} arrisca e manda a equipa para a frente.',
    'O {t} sobe as linhas à procura do golo.',
  ],
  coachDefend: [
    'O {t} recua e protege-se.',
    'O treinador do {t} fecha a equipa atrás.',
  ],
  tactic: [
    'O treinador do {t} muda a tática.',
    'Alterações táticas no {t}.',
  ],
};

export function comment(
  rng: Rng,
  key: CommentaryKey,
  vars: { p?: string; a?: string; t?: string } = {},
): string {
  return rng
    .pick(LINES[key])
    .replace(/\{p\}/g, vars.p ?? '')
    .replace(/\{a\}/g, vars.a ?? '')
    .replace(/\{t\}/g, vars.t ?? '');
}
