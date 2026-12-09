import { useEffect } from 'react';
import { useWorldStore } from '../store/useWorldStore';
import { ClubListScreen } from './screens/ClubListScreen';
import { SquadScreen } from './screens/SquadScreen';

export function App() {
  const selectedClubId = useWorldStore((s) => s.selectedClubId);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [selectedClubId]);

  return selectedClubId ? <SquadScreen clubId={selectedClubId} /> : <ClubListScreen />;
}
