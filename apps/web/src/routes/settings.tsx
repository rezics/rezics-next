import { ChevronDown } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import type { SettingsWorkspaceProps } from '../settings/sections-navigation';
import { NativeAccountsProvider } from '../settings/adapters/accounts-browser';
import { NativeVerificationProvider } from '../settings/adapters/verification-view.tsx';
import { accountProfileHref } from '../accounts/profile-editor/address';
import { requirePrivatePageAccess } from '../session/guard';
import { loadPrivatePage } from '../session/private-page';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { sessionQuery } from '../session';
import { createFileRoute } from '@tanstack/react-router';
import { BoundCollectionPrivacySection, BoundShelfPreferencesCard } from '../settings/adapters/library-view.tsx';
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
      <Button
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        aria-label={`${m.settings_sections_label()} · ${current}`}
        className="h-auto min-h-11 min-w-0 max-w-full whitespace-normal md:hidden"
        onClick={(event) => {
          // Reuse the shell's single Menu, including its Escape, Back and link dismissal.
          const shell = event.currentTarget.closest('[data-slot="sidebar-wrapper"]');
          shell?.querySelector<HTMLButtonElement>('[data-open-navigation]')?.click();
        }}
      >
        <span className="min-w-0 text-start wrap-anywhere">{current}</span>
        <ChevronDown aria-hidden="true" />
      </Button>
    </>
  );
}

function SettingsRoute() {
  const data = Route.useLoaderData();
  const { page, requestSession } = data;
  return (
    <NativeAccountsProvider profileHref={accountProfileHref}>
      <NativeVerificationProvider>
        <SettingsPageView
          Workspace={SettingsWorkspace}
          page={page}
          csrfToken={requestSession?.csrfToken ?? null}
          requestSession={requestSession}
          ShelfCard={BoundShelfPreferencesCard}
          PrivacySection={BoundCollectionPrivacySection}
          content={settingsContent}
        />
      </NativeVerificationProvider>
    </NativeAccountsProvider>
  );
}
