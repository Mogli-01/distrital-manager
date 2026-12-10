// Conferência de imprensa antes dos jogos grandes: 3 perguntas, 3 respostas cada.

import { useState } from 'react';
import { answerConference, conferenceDone, conferenceQuestions, QUESTIONS, TONE_LABELS, TONES, type FixtureSetup } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';

export function Conference({ setup }: { setup: FixtureSetup }) {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const [outcome, setOutcome] = useState<string | null>(null);

  if (conferenceDone(game, setup)) {
    return outcome ? (
      <div className="card">
        <p className="muted small">🎙 Conferência de imprensa</p>
        <p>{outcome}</p>
      </div>
    ) : null;
  }

  const f = setup.fixture;
  const rival = game.clubs[f.homeClubId === game.userClubId ? f.awayClubId : f.homeClubId]!;
  const questions = conferenceQuestions(game, setup);
  const question = QUESTIONS[questions[answers.length] ?? -1];

  const choose = (i: number) => {
    const next = [...answers, i];
    setAnswers(next);
    if (next.length < questions.length) return;
    void act((g) => answerConference(g, setup, next)).then((text) => {
      if (text) setOutcome(text);
      else setAnswers([]);
    });
  };

  return (
    <div className="card">
      <p className="muted small">🎙 Conferência de imprensa{open ? ` · pergunta ${Math.min(answers.length + 1, questions.length)} de ${questions.length}` : ''}</p>
      {!open ? (
        <>
          <p>Os jornalistas querem ouvir-te antes deste jogo. O que disseres mexe com o balneário.</p>
          <div className="actions">
            <button className="btn" onClick={() => setOpen(true)}>
              Falar à imprensa
            </button>
          </div>
        </>
      ) : question ? (
        <>
          <strong>{question.text.replace('{r}', rival.shortName)}</strong>
          <div className="talk-options">
            {question.answers.map((text, i) => (
              <button key={i} className="btn wide answer" onClick={() => choose(i)}>
                <span>{text}</span>
                <span className="muted small">{TONE_LABELS[TONES[i]!]}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
