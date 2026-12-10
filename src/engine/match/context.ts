// Contexto do jogo (árbitro, clima, piso, tensão e público) e o seu efeito no motor.

import type { MatchContext, Pitch, Weather } from './types';

export const WEATHER_LABELS: Record<Weather, string> = { sun: 'Sol', clouds: 'Nublado', rain: 'Chuva', wind: 'Vento' };
export const PITCH_LABELS: Record<Pitch, string> = { grass: 'Relvado natural', synthetic: 'Relvado sintético', dirt: 'Pelado' };

export function strictnessLabel(s: number): string {
  return s >= 1.2 ? 'rigoroso' : s <= 0.8 ? 'permissivo' : 'equilibrado';
}

export interface ContextEffect {
  /** Soma-se à probabilidade de acertar passes e dribles (negativo = mais erros). */
  control: number;
  /** Soma-se à probabilidade de acertar cruzamentos. */
  cross: number;
  fatigue: number;
  injuries: number;
  fouls: number;
  cards: number;
  /** Soma-se à probabilidade de golo de um remate à baliza (bola escorregadia). */
  slip: number;
  /** Peso da vantagem de jogar em casa (1 = normal). */
  home: number;
}

export function contextEffect(c: MatchContext | undefined): ContextEffect {
  const e: ContextEffect = { control: 0, cross: 0, fatigue: 1, injuries: 1, fouls: 1, cards: 1, slip: 0, home: 1 };
  if (!c) return e;
  if (c.weather === 'rain') {
    e.control -= 0.015;
    e.slip += 0.015;
    e.fatigue *= 1.05;
  } else if (c.weather === 'wind') {
    e.cross -= 0.04;
    e.control -= 0.005;
  }
  if (c.pitch === 'synthetic') {
    e.control += 0.006;
    e.fatigue *= 1.03;
    e.injuries *= 1.1;
  } else if (c.pitch === 'dirt') {
    e.control -= 0.02;
    e.injuries *= 1.25;
    if (c.weather === 'rain') {
      // Lama.
      e.control -= 0.012;
      e.fatigue *= 1.07;
    }
  }
  e.cards = c.strictness * (1 + 0.15 * c.tension);
  e.fouls = (0.85 + 0.15 * c.strictness) * (1 + 0.1 * c.tension);
  // Casa cheia empurra; bancada vazia quase não conta.
  e.home = 0.6 + 0.4 * Math.min(2, Math.max(0, c.crowd));
  return e;
}
