import { useState } from 'react';
import type { Club } from '../../data/schemas';
import { OBJECTIVE_LABELS, seasonLabel, standings } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { EmptyState, money, Segmented } from '../components/common';
import { BoardView, FinanceView } from './ClubFinance';
import { Emblem } from '../components/Emblem';

const EST = ' (estimado)';

export function ClubTab() {
  const game = useGameStore((s) => s.game)!;
  const slot = useGameStore((s) => s.slot);
  const saveNow = useGameStore((s) => s.saveNow);
  const exportFile = useGameStore((s) => s.exportFile);
  const quit = useGameStore((s) => s.quit);
  const go = useNavStore((s) => s.go);
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState<'club' | 'finance' | 'board'>('club');

  const club = game.clubs[game.userClubId]!;
  const division = game.divisions[club.divisionId]!;
  const est = (f: Club['estimated'][number]) => (club.estimated.includes(f) ? EST : '');
  const table = standings(game, club.divisionId);
  const position = table.findIndex((r) => r.clubId === club.id) + 1;

  return (
    <section>
      <div className="club-hero">
        <Emblem club={club} size={88} />
        <div>
          <h1>{club.name}</h1>
          <p className="muted">{division.name}</p>
          <p className="muted small">Treinador: {game.managerName}</p>
        </div>
      </div>

      <Segmented
        label="Clube"
        value={view}
        onChange={setView}
        options={[
          { value: 'club', label: 'Resumo' },
          { value: 'finance', label: 'Finanças' },
          { value: 'board', label: game.board.offers.length > 0 ? 'Direção •' : 'Direção' },
        ]}
      />
      {view === 'finance' && <FinanceView />}
      {view === 'board' && <BoardView />}
      {view === 'club' && (
        <>
      <h2>Objetivo da época</h2>
      <div className="card">
        <strong className="accent">{OBJECTIVE_LABELS[game.season.objective]}</strong>
        <p className="muted small">
          Agora em {position}.º lugar · {seasonLabel(game.season.year)}
        </p>
      </div>

      <h2>Clube</h2>
      <dl className="info">
        <dt>Localidade</dt>
        <dd>{club.town}</dd>
        <dt>Estádio</dt>
        <dd>
          {club.stadium}
          {est('stadium')}
        </dd>
        <dt>Lotação</dt>
        <dd>
          {club.capacity.toLocaleString('pt-PT')}
          {est('capacity')}
        </dd>
        <dt>Saldo</dt>
        <dd>{money(game.finance.balances[club.id] ?? 0)} (estimado)</dd>
        <dt>Reputação</dt>
        <dd>
          {club.reputation}
          {est('reputation')}
        </dd>
      </dl>

      <h2>Histórico</h2>
      {game.history.length === 0 ? (
        <EmptyState icon="📖" title="A tua história começa agora">
          No fim de cada época fica aqui o lugar em que acabaste.
        </EmptyState>
      ) : (
        <ul className="list">
          {[...game.history].reverse().map((h) => (
            <li key={h.year} className="row static">
              <span className="shirt small">{seasonLabel(h.year)}</span>
              <span className="row-main">
                <span className="row-title">
                  {h.user.position}.º · {h.user.divisionName}
                </span>
                {h.user.objective && (
                  <span className="muted small">
                    {OBJECTIVE_LABELS[h.user.objective]}: {h.user.objectiveMet ? 'cumprido' : 'falhado'}
                  </span>
                )}
              </span>
              {h.user.objectiveMet !== undefined && <span className={`result-badge ${h.user.objectiveMet ? 'f-V' : 'f-D'}`}>{h.user.objectiveMet ? '✓' : '✕'}</span>}
            </li>
          ))}
        </ul>
      )}

      <h2>Gravação</h2>
      <div className="card">
        <p className="muted small">Gravação {slot}. O jogo grava sozinho depois de cada jornada.</p>
        <div className="actions">
          <button className="btn primary" onClick={() => void saveNow().then(() => setSaved(true))}>
            {saved ? 'Gravado ✓' : 'Gravar agora'}
          </button>
          <button className="btn" onClick={exportFile}>
            Exportar .json
          </button>
        </div>
        <p className="muted small">O ficheiro exportado é uma cópia de segurança que podes importar noutro browser.</p>
      </div>
      <button
        className="btn wide"
        onClick={() => {
          quit();
          go('start');
        }}
      >
        Sair para o menu
      </button>
        </>
      )}
    </section>
  );
}
