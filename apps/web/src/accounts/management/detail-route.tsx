import type { Detail, ManagementSearch } from './data';
import { AccountManagementPage } from './pages';
import { useRoutedManagementWindow, type WindowRead } from './window-route';

type DetailRoute = {
  cursors: ManagementSearch;
  read: WindowRead<Detail>;
} & ({ accountId: string } | { organizationId: string });

export function ManagedAccountDetail(props: DetailRoute) {
  const organization = 'organizationId' in props;
  const target = organization ? props.organizationId : props.accountId;
  const window = useRoutedManagementWindow(props.read, props.cursors, target);
  const { page } = window;
  const current =
    organization &&
    page.state === 'ready' &&
    (page.value.account.kind !== 'organization' || page.value.account.id !== target || !page.value.role)
      ? { state: 'missing' as const }
      : page;
  return (
    <AccountManagementPage
      page={current}
      organizationViewerId={organization ? window.viewerId : undefined}
      cursors={props.cursors}
      navigation={window.navigation}
      retry={window.retry}
    />
  );
}
