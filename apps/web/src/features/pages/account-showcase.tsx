import { useEffect, useRef } from 'react';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { ArrowUpRight, BookOpen, MessagesSquare } from 'lucide-react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useOperationAdmission } from '../../kernel/exposure';
import { shelfHref, shelfName } from '../../knowledge/series/address';
import { m } from '../../paraglide/messages.js';
import { kindName, showcaseIdentifier, targetPath, useProfileShowcase } from '../../settings/ports/profile-editor-view';
import type { AccountProfile } from './account-profile-reading';

function externalHost(url: string) {
  try {
    const address = new URL(url);
    if (address.protocol === 'https:' && !address.username && !address.password) return address.host;
  } catch {
    return;
  }
}

export function PublicShowcase({
  accountId,
  handle,
  links,
  locale,
}: {
  accountId: string;
  handle: string | null;
  links: AccountProfile['links'];
  locale: string;
}) {
  const { rows, retry } = useProfileShowcase(accountId, links, useOperationAdmission('collection.get'), 'visitor');
  const router = useRouter({ warn: false });
  const region = useRef<HTMLElement>(null);
  const ready = !rows.some((row) => row && row !== 'invalid' && !row.result);
  useEffect(() => {
    if (router && ready && region.current)
      restoreHistoryReturnFocus(router, 'profile-activity', region.current, accountId);
  }, [router, ready, accountId]);
  const failed = rows.some((row) => row && row !== 'invalid' && row.result?.state === 'failed');
  const visible = links.slice(0, 5).flatMap((link, index) => {
    const row = rows[index];
    if (row === 'invalid' || (row && row.result?.state !== 'public')) return [];
    const host = externalHost(link.url);
    if (!host) return [];
    const title = row?.result?.state === 'public' ? row.result.title : host;
    const shelf = '@' + handle + '/' + link.label;
    const named =
      handle &&
      row?.target.kind === 'series' &&
      shelfName(shelf) &&
      links.filter((other) => other.label === link.label).length === 1;
    const href = !row
      ? link.url
      : named
        ? shelfHref(locale, shelf)
        : row.target.kind === 'series' || row.target.kind === 'note' || row.target.kind === 'guide'
          ? row.target.id
          : '/' + encodeURIComponent(locale) + targetPath(row.target);
    const Icon = !row ? ArrowUpRight : row.target.kind === 'threads' ? MessagesSquare : BookOpen;
    return [{ link, href, Icon, title, row }];
  });
  if (!visible.length && !failed) return null;
  return (
    <nav ref={region} data-slot="agent-links" className="max-w-prose min-w-0" aria-label={m.agent_links()}>
      <ol className="divide-y divide-border">
        {visible.map(({ link, href, Icon, title, row }, index) => {
          const same = visible.some(
            (other, i) =>
              i !== index && other.link.label === link.label && other.title === title && other.href !== href,
          );
          return (
            <li key={index + ':' + href} className="min-w-0">
              <a
                href={href}
                data-history-return-key={row ? JSON.stringify([href, link.label, index]) : undefined}
                onClick={(event) => {
                  if (
                    !row ||
                    !router ||
                    event.currentTarget.closest('[role="dialog"]') ||
                    !rememberHistoryReturnFocus(router, 'profile-activity', event, accountId)
                  )
                    return;
                  event.preventDefault();
                  void router.navigate({ href });
                }}
                rel="nofollow noopener noreferrer ugc"
                className="group flex min-h-11 items-center gap-3 rounded-sm py-2 text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <bdi className="block font-medium underline-offset-4 group-hover:underline">{link.label}</bdi>
                  <span className="block text-muted-foreground">
                    {row && kindName(row.target) + ' · '}
                    <bdi>{title}</bdi>
                  </span>
                  {same && (
                    <bdi className="block text-xs text-muted-foreground">
                      {row
                        ? shortenIdentifier(
                            showcaseIdentifier(row.target),
                            visible.flatMap((item) => (item.row ? [showcaseIdentifier(item.row.target)] : [])),
                          )
                        : link.url}
                    </bdi>
                  )}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
      {failed && (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
          {m.profile_showcase_failed()}
          <Button type="button" variant="outline" className="ui-control" onClick={retry}>
            {m.changes_retry()}
          </Button>
        </div>
      )}
    </nav>
  );
}
