import { useRouter } from '@tanstack/react-router';
import { loadGameReader } from './actions';
import { GameDetail } from './view';
import type { GameReaderTransport } from './model';
const transport: GameReaderTransport = (data) => loadGameReader({ data });
export function GameOverview(props: Omit<Parameters<typeof GameDetail>[0], 'transport' | 'refresh'>) {
  const router = useRouter();
  return (
    <GameDetail
      {...props}
      transport={transport}
      refresh={async () => {
        await router.invalidate({ sync: true });
      }}
    />
  );
}
