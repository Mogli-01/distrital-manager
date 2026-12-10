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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  // Alterações do Editor e pacotes importados (para os jogos novos).
  useEffect(() => {
    void useWorldStore.getState().init();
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
