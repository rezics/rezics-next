import type { QueryClient } from '@tanstack/react-query';
import { readAccountManagement, readManagedAccounts } from './actions';
import type { ManagementSearch } from './data';
import { readManagementWindow } from './window-route';

type WindowRequest = {
  context: { queryClient: QueryClient };
  deps: ManagementSearch;
  abortController: AbortController;
};

export function loadManagedAccounts({ context, deps, abortController }: WindowRequest) {
  return readManagementWindow(context.queryClient, 'inventory', abortController.signal, (signal) =>
    readManagedAccounts({ data: deps, signal }),
  );
}

export function loadManagedAccount(accountId: string, { context, deps, abortController }: WindowRequest) {
  return readManagementWindow(context.queryClient, accountId, abortController.signal, (signal) =>
    readAccountManagement({ data: { accountId, ...deps }, signal }),
  );
}
