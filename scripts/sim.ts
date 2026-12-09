// npm run sim [clubeCasa] [clubeFora] [seed]
// Simula um jogo entre dois clubes da liga de teste e imprime o relato.
// Ex.: npm run sim grandolense barreirense 42

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadWorld } from '../src/data/loader';
import { teamFromSquad } from '../src/engine/match/calibrate';
import { displayName, simulateMatch } from '../src/engine/match';

const dataDir = join(import.meta.dirname, '..', 'src', 'data');
const league = JSON.parse(readFileSync(join(dataDir, 'leagues', 'af-setubal-1div-2026-27.json'), 'utf8'));
const squads: Record<string, unknown> = {};
for (const f of readdirSync(join(dataDir, 'squads')).filter((f) => f.endsWith('.json'))) {
  squads[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dataDir, 'squads', f), 'utf8'));
}
const world = loadWorld(league, squads);

const [homeId = 'grandolense', awayId = 'barreirense', seedArg] = process.argv.slice(2);
const seed = seedArg ? Number(seedArg) : Date.now() % 1_000_000;
const club = (id: string) => {
  const c = world.clubs.find((x) => x.id === id);
  if (!c) {
    console.error(`Clube "${id}" não existe. Clubes: ${world.clubs.map((x) => x.id).join(', ')}`);
    process.exit(1);
  }
  return c;
};
const home = club(homeId);
const away = club(awayId);

const homeTeam = { ...teamFromSquad(home.shortName, world.playersByClub[home.id]!), clubId: home.id };
const awayTeam = { ...teamFromSquad(away.shortName, world.playersByClub[away.id]!), clubId: away.id };
const out = simulateMatch({ home: homeTeam, away: awayTeam }, seed);

const names = new Map(
  [...homeTeam.lineup.map((l) => l.player), ...homeTeam.bench, ...awayTeam.lineup.map((l) => l.player), ...awayTeam.bench].map(
    (p) => [p.id, displayName(p)],
  ),
);

console.log(`\n${home.name} vs ${away.name}  (seed ${seed})\n`);
let score = [0, 0];
for (const e of out.events) {
  if (e.type === 'goal') score = e.side === 'home' ? [score[0]! + 1, score[1]!] : [score[0]!, score[1]! + 1];
  const clock = `${e.minute}${e.extra ? `+${e.extra}` : ''}'`.padStart(6);
  const tag = e.type === 'goal' ? `  [${score[0]}-${score[1]}]` : '';
  if (e.type === 'foul') continue; // as faltas simples só enchem o relato
  console.log(`${clock}  ${e.text}${tag}`);
}

const s = out.stats;
const row = (label: string, h: number | string, a: number | string) =>
  console.log(`${String(h).padStart(8)}  ${label.padEnd(18)} ${a}`);
console.log(`\nResultado final: ${home.shortName} ${out.homeGoals}-${out.awayGoals} ${away.shortName}\n`);
row('Posse (%)', s.home.possession, s.away.possession);
row('Remates', s.home.shots, s.away.shots);
row('Remates à baliza', s.home.shotsOnTarget, s.away.shotsOnTarget);
row('Cantos', s.home.corners, s.away.corners);
row('Faltas', s.home.fouls, s.away.fouls);
row('Amarelos', s.home.yellows, s.away.yellows);
row('Vermelhos', s.home.reds, s.away.reds);

const best = Object.entries(out.ratings).sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(`\nMelhores em campo: ${best.map(([id, r]) => `${names.get(id)} (${r})`).join(', ')}\n`);
