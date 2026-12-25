import { WorkspaceSectionButton } from '../shell/workspace-section';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import type { SettingsWorkspaceProps } from '../settings/sections-navigation';
import { NativeAccountsProvider } from '../settings/adapters/accounts-browser';
import { NativeVerificationProvider } from '../settings/adapters/verification-view.tsx';
import { PublishedProfile } from '../accounts/public-profile/reader-presentation/published-profile';
import { accountProfileHref } from '../accounts/profile-editor/address';
import { requirePrivatePageAccess } from '../session/guard';
import { loadPrivatePage } from '../session/private-page';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { sessionQuery } from '../session';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { BoundCollectionPrivacySection, BoundShelfPreferencesCard } from '../settings/adapters/library-view.tsx';
import { RecordReviewNavigation } from '../settings/record-defaults';
import type { CollectionNavigation } from '../settings/collection-privacy';
import { SettingsPageView } from '../settings/settings-page';
import { settingsContent } from '../settings/adapters/presentation';
import { m } from '../paraglide/messages.js';

export const Route = createFileRoute('/settings')({
  // Keep the loader inline so the code splitter preserves its reload mode.
  codeSplitGroupings: [['component']],
  beforeLoad: async (context) => {
    const sessionAccess = await requirePrivatePageAccess(context);
    // Settings hashes choose a job. Its composition owns deliberate heading focus;
    // initial links and reloads must not trigger the router's fragment scroll.
    context.location.state.__hashScrollIntoViewOptions = false;
    return { sessionAccess };
  },
  loader: {
    // Editors seed their drafts when they mount. Read current preferences on re-entry before mounting them.
    staleReloadMode: 'blocking',
    handler: async ({ context }) =>
      loadPrivatePage(context.sessionAccess, async () => {
        const { readSettingsPage } = await import('../settings/actions');
        return {
          page: await readSettingsPage(),
          requestSession: context.queryClient.getQueryData(sessionQuery.queryKey) ?? null,
        };
      }),
  },
  head: ({ match }) =>
    pageHead({ title: m.settings_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: SettingsRoute,
});

function SettingsWorkspace({ current, children }: SettingsWorkspaceProps) {
  return (
    <>
      <ShellContextNavigation workspace label={m.settings_sections_label()}>
        {children}
      </ShellContextNavigation>
      <WorkspaceSectionButton label={m.settings_sections_label()} current={current} />
    </>
  );
}

function usePrivacyNavigation(scope: 'settings-collections' | 'settings-records'): CollectionNavigation {
  const router = useRouter();
  return {
    open(event, viewer) {
      if (!rememberHistoryReturnFocus(router, scope, event, viewer)) return;
      event.preventDefault();
      void router.navigate({ href: event.currentTarget.getAttribute('href')! });
    },
    restore(region, viewer) {
      restoreHistoryReturnFocus(router, scope, region, viewer);
    },
  };
}

function RoutedCollectionPrivacy() {
  return <BoundCollectionPrivacySection navigation={usePrivacyNavigation('settings-collections')} />;
}

function SettingsRoute() {
  const review = usePrivacyNavigation('settings-records');
  const data = Route.useLoaderData();
  const { page, requestSession } = data;
  return (
    <NativeAccountsProvider PublishedProfile={PublishedProfile} profileHref={accountProfileHref}>
      <NativeVerificationProvider>
        <RecordReviewNavigation.Provider value={review}>
          <SettingsPageView
            Workspace={SettingsWorkspace}
            page={page}
            csrfToken={requestSession?.csrfToken ?? null}
            requestSession={requestSession}
            ShelfCard={BoundShelfPreferencesCard}
            PrivacySection={RoutedCollectionPrivacy}
            content={settingsContent}
          />
        </RecordReviewNavigation.Provider>
      </NativeVerificationProvider>
    </NativeAccountsProvider>
  );
}
