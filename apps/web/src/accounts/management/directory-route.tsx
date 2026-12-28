import { useRouter } from '@tanstack/react-router';
import type { Cursors, Inventory } from './data';
import { ManagedAccountsPage } from './pages';
import { useDirectoryReviewer } from './reviewer';
import { useManagementWindow, type WindowRead } from './window-route';

/** Only an admitted directory page can select the viewer for the optional review link. */
export function ManagedAccountsDirectory({ cursors, read }: { cursors: Cursors; read: WindowRead<Inventory> }) {
  const router = useRouter();
  const window = useManagementWindow({
    read,
    cursors,
    target: 'inventory',
    navigate: (search) => {
      void router.navigate({ to: '.', search, resetScroll: false });
    },
    retry: () => {
      void router.invalidate();
    },
  });
  const viewerId = window.page.state === 'ready' ? window.page.value.viewer.account.id : null;
  const reviewer = useDirectoryReviewer(viewerId);
  return (
    <ManagedAccountsPage
      page={window.page}
      cursors={cursors}
      navigation={window.navigation}
      reviewer={reviewer.current}
      retry={(event) => {
        window.retry(event);
        reviewer.refresh();
      }}
    />
  );
}
