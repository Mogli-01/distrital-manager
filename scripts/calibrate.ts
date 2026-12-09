// npm run calibrate [jogos] — mostra as estatísticas do motor em muitos jogos.
import { runCalibration } from '../src/engine/match/calibrate';

const n = Number(process.argv[2] ?? 10_000);
const t0 = performance.now();
const r = runCalibration(n, Math.max(500, Math.round(n / 5)));
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

console.log(`Jogos: ${r.matches} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
console.log(`Golos por jogo:      ${r.goalsPerMatch.toFixed(2)}   (alvo 2,4-2,9)`);
console.log(`Vitórias em casa:    ${pct(r.homeWin)}   (alvo 42-48%)`);
console.log(`Empates:             ${pct(r.draw)}   (alvo 24-29%)`);
console.log(`Vitórias fora:       ${pct(r.awayWin)}`);
console.log(`Resultados comuns:   ${r.topScores.join(', ')}`);
console.log(`Remates por equipa:  ${r.shotsPerTeam.toFixed(1)} (${r.onTargetPerTeam.toFixed(1)} à baliza)`);
console.log(`Cantos por jogo:     ${r.cornersPerMatch.toFixed(1)}`);
console.log(`Faltas por jogo:     ${r.foulsPerMatch.toFixed(1)}`);
console.log(`Amarelos por jogo:   ${r.yellowsPerMatch.toFixed(2)}, vermelhos ${r.redsPerMatch.toFixed(2)}`);
console.log(`Penáltis por jogo:   ${r.penaltiesPerMatch.toFixed(2)}`);
console.log(`Forte vs fraca:      ${pct(r.strongWin)} vitórias, ${pct(r.strongDraw)} empates   (alvo 65-80%)`);
