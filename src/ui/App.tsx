import { useEffect } from 'react';
import { useNavStore } from '../store/useNavStore';
import { AboutScreen } from './screens/AboutScreen';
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

  switch (screen) {
    case 'newGame':
      return <NewGameScreen />;
    case 'load':
      return <LoadScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'about':
      return <AboutScreen />;
    case 'game':
      return <GameScreen />;
    default:
      return <StartScreen />;
  }
}
