import { useEffect } from 'react';
import { useNavStore } from '../store/useNavStore';
import { useWorldStore } from '../store/useWorldStore';
import { AboutScreen } from './screens/AboutScreen';
import { EditorScreen } from './screens/EditorScreen';
import { GameScreen } from './screens/GameScreen';
import { LoadScreen } from './screens/LoadScreen';
import { NewGameScreen } from './screens/NewGameScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StartScreen } from './screens/StartScreen';

export function App() {
  const screen = useNavStore((s) => s.screen);
  const overlay = useNavStore((s) => (s.screen === 'game' ? !!s.playerId || s.inbox : s.screen !== 'start'));

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  // Alterações do Editor e pacotes importados (para os jogos novos).
  useEffect(() => {
    void useWorldStore.getState().init();
  }, []);

  // O "atrás" do telemóvel fecha o que está aberto em vez de sair do jogo.
  useEffect(() => {
    const marked = (history.state as { overlay?: boolean } | null)?.overlay;
    if (overlay && !marked) history.pushState({ overlay: true }, '');
    else if (!overlay && marked) history.back();
  }, [overlay]);

  useEffect(() => {
    const onBack = () => {
      const nav = useNavStore.getState();
      if (nav.screen !== 'game') {
        if (nav.screen === 'settings' && nav.back === 'game') nav.go('game');
        else if (nav.screen !== 'start') nav.go('start');
      } else if (nav.playerId) nav.openPlayer(null);
      else if (nav.inbox) nav.openInbox(false);
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

  switch (screen) {
    case 'newGame':
      return <NewGameScreen />;
    case 'load':
      return <LoadScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'about':
      return <AboutScreen />;
    case 'editor':
      return <EditorScreen />;
    case 'game':
      return <GameScreen />;
    default:
      return <StartScreen />;
  }
}
