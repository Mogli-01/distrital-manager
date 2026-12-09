// npm run season [épocas] [clube] [seed]
// Simula épocas seguidas no terminal e mostra classificações, subidas e descidas.
// Ex.: npm run season 3 grandolense 7

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { loadWorld } from '../src/data/loader';
import { validateSave } from '../src/data/saveFile';
import { divisionQuality, newGame, playRestOfSeason, seasonLabel, serializeGame, startNextSeason } from '../src/engine/season';
import { overallFor } from '../src/engine/overall';

const dataDir = join(import.meta.dirname, '..', 'src', 'data');
const league = JSON.parse(readFileSync(join(dataDir, 'leagues', 'af-setubal-1div-2026-27.json'), 'utf8'));
const squads: Record<string, unknown> = {};
for (const f of readdirSync(join(dataDir, 'squads')).filter((f) => f.endsWith('.json'))) {
  squads[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dataDir, 'squads', f), 'utf8'));
}

const [seasonsArg = '3', clubId = 'grandolense', seedArg = '2026'] = process.argv.slice(2);
const world = loadWorld(league, squads);
const state = newGame({ world, userClubId: clubId, managerName: 'Treinador', seed: Number(seedArg) });

const baseDivision = world.division.id;
const ages = () => {
  const ps = Object.values(state.players);
  return (ps.reduce((s, p) => s + p.age, 0) / ps.length).toFixed(1);
};
console.log(`Qualidade média da ${world.division.name}: ${divisionQuality(state, baseDivision)} (idade média ${ages()})`);

const t0 = performance.now();
for (let i = 0; i < Number(seasonsArg); i++) {
  const year = state.season.year;
  playRestOfSeason(state);
  const summary = startNextSeason(state);
  console.log(`\n=== Época ${seasonLabel(year)} ===`);
  for (const d of summary.divisions) {
    console.log(`\n${d.name}`);
    d.table.forEach((r, idx) => {
      const mark = d.promoted.includes(r.clubId) ? ' ↑' : d.relegated.includes(r.clubId) ? ' ↓' : '';
      const me = r.clubId === state.userClubId ? ' ◀' : '';
      console.log(
        `${String(idx + 1).padStart(3)}. ${r.name.padEnd(36)} ${String(r.points).padStart(3)} pts  ` +
          `${r.won}V ${r.drawn}E ${r.lost}D  ${r.goalsFor}-${r.goalsAgainst}${mark}${me}`,
      );
    });
  }
  console.log(`\nMelhores marcadores: ${summary.topScorers.slice(0, 3).map((s) => `${s.name} (${s.clubName}) ${s.goals}`).join(', ')}`);
  console.log(`O teu clube: ${summary.user.position}.º na ${summary.user.divisionName}`);
  const ups = Object.entries(state.progress).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([id, d]) => { const p = state.players[id] ?? state.juniors[id]; return p ? `${p.name} ${p.age - 1}a ${d > 0 ? '+' : ''}${d} (→${overallFor(p.attributes, p.position)})` : id; });
  const downs = Object.entries(state.progress).filter(([id]) => state.players[id]).sort((a, b) => a[1] - b[1]).slice(0, 3)
    .map(([id, d]) => { const p = state.players[id] ?? state.juniors[id]; return p ? `${p.name} ${p.age - 1}a ${d}` : id; });
  console.log(`Evolução: ${ups.join(', ')} | Quedas: ${downs.join(', ')}`);
  console.log(`Qualidade média da ${world.division.name}: ${divisionQuality(state, baseDivision)} (idade média ${ages()})`);
}

// A gravação tem de voltar igual depois de gravar e carregar.
const json = serializeGame(state);
const loaded = validateSave(JSON.parse(json));
console.log(`\nGravação: ${(json.length / 1024).toFixed(0)} KB, carregada ${isDeepStrictEqual(JSON.parse(JSON.stringify(loaded)), JSON.parse(json)) ? 'sem diferenças' : 'COM DIFERENÇAS'}.`);
console.log(`Tempo: ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
console.log('Mensagens recentes:');
for (const m of state.inbox.slice(0, 10)) console.log(` - [${m.from}] ${m.title}${m.body ? ` — ${m.body}` : ''}`);
