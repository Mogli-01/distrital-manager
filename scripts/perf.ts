// npm run perf: tempo de um dia de jogos inteiro.
import { loadDiskWorld } from './worldFiles';
import { newGame, playDay } from '../src/engine/season';

const state = newGame({ world: loadDiskWorld(), userClubId: 'grandolense', managerName: 'Treinador', seed: 2026 });
const times: number[] = [];
let full = 0;
for (let i = 0; i < 25 && !state.season.finished && !state.board.fired; i++) {
  const t = performance.now();
  const played = playDay(state);
  times.push(performance.now() - t);
  full = Math.max(full, played.filter((m) => m.output).length);
}
times.sort((a, b) => a - b);
console.log(`${times.length} dias: mediana ${times[times.length >> 1]!.toFixed(0)} ms, pior ${times.at(-1)!.toFixed(0)} ms (até ${full} jogos lance a lance por dia)`);
