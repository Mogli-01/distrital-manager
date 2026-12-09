import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useWorldStore } from '../store/useWorldStore';
import { ClubListScreen } from './screens/ClubListScreen';
import { SeasonScreen } from './screens/SeasonScreen';
import { SquadScreen } from './screens/SquadScreen';

export function App() {
  const selectedClubId = useWorldStore((s) => s.selectedClubId);
  const hasGame = useGameStore((s) => s.game !== null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [selectedClubId, hasGame]);

  if (hasGame) return <SeasonScreen />;
  return selectedClubId ? <SquadScreen clubId={selectedClubId} /> : <ClubListScreen />;
}
