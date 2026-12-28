import { useRouter } from '@tanstack/react-router';
import { LockKeyhole } from 'lucide-react';
import type { ReactNode } from 'react';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { websiteSignInHref } from '../session/return-target';
import { rememberHistoryReturnFocus } from '../shell/history-return-focus';
import { ShellPathLink } from '../shell/path-link';
import { directoryCopy } from './copy';
import { resolveShortcuts } from './shortcut-targets';
import { ShortcutMenuSync } from './shortcut-sync';

export default function ShortcutLinks({
  locale,
  selection,
  guest,
  related,
  owner,
}: {
  locale: Locale;
  selection: string[];
  guest: boolean;
  owner?: string | null;
  related?: (pinned: string[]) => ReactNode;
}) {
  const router = useRouter({ warn: false });
  const targets = resolveShortcuts(locale, selection);
  return (
    <>
      {owner && <ShortcutMenuSync key={owner} owner={owner} locale={locale} />}
      {targets.map(({ address, path, label, Icon, search, privateAction }) => {
        const signIn = guest && (privateAction ?? isSignedInPath(path));
        const href = localizeHref(address, { locale });
        return (
          <ShellPathLink
            key={address}
            path={signIn ? undefined : path}
            search={signIn ? undefined : search}
            href={signIn ? websiteSignInHref(href) : href}
            data-history-return-key={related ? undefined : 'shortcut:' + address}
            onClick={related || !router ? undefined : (event) => rememberHistoryReturnFocus(router, 'products', event)}
            className={
              related
                ? 'ui-menu-row'
                : 'ui-touch-target inline-flex min-w-0 items-center gap-2 rounded-md bg-muted px-3 py-1.5 text-sm font-medium hover:bg-accent hover:underline'
            }
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{label}</span>
            {signIn && (
              <>
                <LockKeyhole aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="sr-only">{directoryCopy[locale].signIn}</span>
              </>
            )}
          </ShellPathLink>
        );
      })}
      {related?.(targets.map(({ address }) => address))}
    </>
  );
}
