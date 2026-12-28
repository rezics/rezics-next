import { useRouter } from '@tanstack/react-router';
import { LockKeyhole } from 'lucide-react';
import type { ReactNode } from 'react';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { websiteSignInHref } from '../session/return-target';
import { rememberHistoryReturnFocus } from '../shell/history-return-focus';
import { ShellPathLink } from '../shell/path-link';
import { productIcons } from '../shell/product-icons';
import { productIds, productName, productPaths } from '../shell/product-navigation';
import { directoryCopy } from './copy';
import { shortcutLimit } from './shortcut-store';
import { taskSections } from './tasks';

type Target = ReturnType<typeof taskSections>[number]['rows'][number];

export function shortcutTargets(locale: Locale, matches: Parameters<typeof taskSections>[1] = () => true) {
  const starts: Target[] = productIds
    .filter((id) => matches(productName(id, locale), productName(id, 'en'), directoryCopy[locale].tasks[id]))
    .map((id) => ({
      path: productPaths[id],
      address: productPaths[id],
      label: productName(id, locale),
      Icon: productIcons[id],
      privateAction: id !== 'dialogue' && isSignedInPath(productPaths[id]),
    }));
  const tasks = taskSections(locale, matches).flatMap(({ rows }) => rows);
  return [...starts, ...tasks];
}

// Only the current directory supplies links, query parameters and labels.
export function resolveShortcuts(locale: Locale, selection: string[]) {
  if (!selection.length) return [];
  const entries = new Map(shortcutTargets(locale).map((target) => [target.address, target]));
  return selection.flatMap((key) => entries.get(key) ?? []).slice(0, shortcutLimit);
}

export default function ShortcutLinks({
  locale,
  selection,
  guest,
  related,
}: {
  locale: Locale;
  selection: string[];
  guest: boolean;
  related?: (pinned: string[]) => ReactNode;
}) {
  const router = useRouter({ warn: false });
  const targets = resolveShortcuts(locale, selection);
  return (
    <>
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
