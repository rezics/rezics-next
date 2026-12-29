import type { Cursors, Inventory } from './data';
import { ManagedAccountsPage } from './pages';
import { useDirectoryReviewer } from './reviewer';
import { useRoutedManagementWindow, type WindowRead } from './window-route';

/** Only an admitted directory page can select the viewer for the optional review link. */
export function ManagedAccountsDirectory({ cursors, read }: { cursors: Cursors; read: WindowRead<Inventory> }) {
  const window = useRoutedManagementWindow(read, cursors, 'inventory');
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
