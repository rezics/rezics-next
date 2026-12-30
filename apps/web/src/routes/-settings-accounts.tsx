import type { ReactNode } from 'react';
import { accountProfileHref } from '../accounts/profile-editor/address';
import { PresenceSettings } from '../accounts/presence';
import { PublishedProfile } from '../accounts/public-profile/reader-presentation/published-profile';
import { PublishingSettings } from '../accounts/publishing/settings';
import { AccountStaffLinks } from '../accounts/staff-navigation/links';
import { NativeAccountsProvider } from '../settings/adapters/accounts-browser';

/** The Settings route, connected examples and account fixtures install the same views. */
export function SettingsAccounts({ children }: { children: ReactNode }) {
  return (
    <NativeAccountsProvider
      PublishedProfile={PublishedProfile}
      profileHref={accountProfileHref}
      AccountStaffLinks={AccountStaffLinks}
      PublishingSettings={PublishingSettings}
      PresenceSettings={PresenceSettings}
    >
      {children}
    </NativeAccountsProvider>
  );
}
