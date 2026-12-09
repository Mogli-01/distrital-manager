// Funções por posição: mudam quanto o jogador contribui para defesa, meio e ataque,
// e quanto remata, cabeceia ou se cansa. A função por defeito de cada posição tem
// exatamente a contribuição de SECTOR_SHARE (a calibração do motor não muda).

import type { Position } from '../constants';
import { SECTOR_SHARE, type SectorShare } from './tactics';

export const ROLE_IDS = [
  'goalkeeper',
  'centreBack', 'ballPlayingDefender',
  'defensiveFullBack', 'fullBack', 'attackingFullBack',
  'anchor', 'deepPlaymaker',
  'centralMidfielder', 'boxToBox', 'playmaker',
  'wideMidfielder', 'wideAttacker',
  'attackingPlaymaker', 'shadowStriker',
  'winger', 'insideForward',
  'completeForward', 'targetMan', 'pressingForward',
] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export interface RoleDef {
  name: string;
  description: string;
  share: SectorShare;
  /** Peso a escolher quem remata (1 = normal). */
  shot?: number;
  /** Peso a escolher quem cabeceia. */
  header?: number;
  /** Cansaço (1 = normal). */
  fatigue?: number;
}

const s = (pos: Position) => SECTOR_SHARE[pos];

export const ROLES: Record<RoleId, RoleDef> = {
  goalkeeper: { name: 'Guarda-redes', description: 'Defende a baliza.', share: s('GR') },
  centreBack: { name: 'Defesa central', description: 'Fica atrás e defende.', share: s('DC') },
  ballPlayingDefender: {
    name: 'Central construtor',
    description: 'Sai a jogar e ajuda o meio-campo; defende um pouco menos.',
    share: { def: 0.85, mid: 0.15, att: 0 },
  },
  defensiveFullBack: {
    name: 'Lateral defensivo',
    description: 'Raramente passa do meio-campo.',
    share: { def: 0.85, mid: 0.15, att: 0 },
  },
  fullBack: { name: 'Lateral', description: 'Equilíbrio entre defender e subir.', share: s('DE') },
  attackingFullBack: {
    name: 'Lateral ofensivo',
    description: 'Sobe muito e cruza; deixa espaço atrás e cansa-se mais.',
    share: { def: 0.5, mid: 0.25, att: 0.25 },
    fatigue: 1.15,
  },
  anchor: { name: 'Trinco', description: 'Protege a defesa.', share: s('MDC') },
  deepPlaymaker: {
    name: 'Médio construtor',
    description: 'Organiza de trás; defende menos.',
    share: { def: 0.3, mid: 0.7, att: 0 },
  },
  centralMidfielder: { name: 'Médio centro', description: 'Equilíbrio no meio-campo.', share: s('MC') },
  boxToBox: {
    name: 'Médio de transporte',
    description: 'Área a área: defende e chega à frente. Cansa-se mais.',
    share: { def: 0.25, mid: 0.5, att: 0.25 },
    shot: 1.15,
    fatigue: 1.15,
  },
  playmaker: {
    name: 'Organizador',
    description: 'Dita o ritmo e faz assistências; pouco defensivo.',
    share: { def: 0.05, mid: 0.85, att: 0.1 },
  },
  wideMidfielder: { name: 'Médio ala', description: 'Ocupa a faixa e ajuda a defender.', share: s('ME') },
  wideAttacker: {
    name: 'Ala ofensivo',
    description: 'Joga mais perto da área adversária.',
    share: { def: 0, mid: 0.45, att: 0.55 },
  },
  attackingPlaymaker: { name: 'Médio ofensivo', description: 'Liga o meio-campo ao ataque.', share: s('MO') },
  shadowStriker: {
    name: 'Segundo avançado',
    description: 'Aparece na área para finalizar.',
    share: { def: 0, mid: 0.3, att: 0.7 },
    shot: 1.3,
  },
  winger: { name: 'Extremo', description: 'Abre o jogo e cruza.', share: s('EE') },
  insideForward: {
    name: 'Avançado interior',
    description: 'Entra em diagonal para rematar.',
    share: { def: 0, mid: 0.2, att: 0.8 },
    shot: 1.3,
  },
  completeForward: { name: 'Avançado completo', description: 'Finaliza, segura a bola e combina.', share: s('PL') },
  targetMan: {
    name: 'Ponta de lança de área',
    description: 'Vive na área: remata e cabeceia mais.',
    share: { def: 0, mid: 0, att: 1 },
    shot: 1.2,
    header: 1.6,
  },
  pressingForward: {
    name: 'Avançado pressionante',
    description: 'Pressiona os defesas; ajuda atrás mas finaliza menos.',
    share: { def: 0.1, mid: 0.15, att: 0.75 },
    fatigue: 1.2,
  },
};

/** Funções possíveis em cada posição; a primeira é a por defeito. */
export const ROLES_BY_POSITION: Record<Position, readonly RoleId[]> = {
  GR: ['goalkeeper'],
  DC: ['centreBack', 'ballPlayingDefender'],
  DE: ['fullBack', 'defensiveFullBack', 'attackingFullBack'],
  DD: ['fullBack', 'defensiveFullBack', 'attackingFullBack'],
  MDC: ['anchor', 'deepPlaymaker'],
  MC: ['centralMidfielder', 'boxToBox', 'playmaker'],
  ME: ['wideMidfielder', 'wideAttacker'],
  MD: ['wideMidfielder', 'wideAttacker'],
  MO: ['attackingPlaymaker', 'shadowStriker'],
  EE: ['winger', 'insideForward'],
  ED: ['winger', 'insideForward'],
  PL: ['completeForward', 'targetMan', 'pressingForward'],
};

export const defaultRole = (pos: Position): RoleId => ROLES_BY_POSITION[pos][0]!;

/** A função pedida se servir para a posição; senão, a por defeito. */
export function validRole(pos: Position, role: RoleId | null | undefined): RoleId {
  return role && ROLES_BY_POSITION[pos].includes(role) ? role : defaultRole(pos);
}
