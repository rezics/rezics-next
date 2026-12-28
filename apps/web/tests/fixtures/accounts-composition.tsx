import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { SettingsAccounts } from '../../src/routes/-settings-accounts';

export function AccountsQueryProvider({ client, children }: { client: QueryClient; children?: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <SettingsAccounts>{children}</SettingsAccounts>
    </QueryClientProvider>
  );
}
