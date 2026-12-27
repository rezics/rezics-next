import { ArrowUpRight, BookOpen, MessagesSquare } from 'lucide-react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { kindName, targetPath, useProfileShowcase } from '../../settings/ports/profile-editor-view';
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
  links,
  locale,
}: {
  accountId: string;
  links: AccountProfile['links'];
  locale: string;
}) {
  const { rows, retry } = useProfileShowcase(accountId, links, useOperationAdmission('collection.get'));
  const failed = rows.some((row) => row && row !== 'invalid' && row.result?.state === 'failed');
  const visible = links.slice(0, 5).flatMap((link, index) => {
    const row = rows[index];
    if (row === 'invalid' || (row && row.result?.state !== 'public')) return [];
    const host = externalHost(link.url);
    if (!host) return [];
    const title = row?.result?.state === 'public' ? row.result.title : host;
    const href = row ? '/' + encodeURIComponent(locale) + targetPath(row.target) : link.url;
    const Icon = !row ? ArrowUpRight : row.target.kind === 'collections' ? BookOpen : MessagesSquare;
    return [{ link, href, Icon, title, row }];
  });
  if (!visible.length && !failed) return null;
  return (
    <nav data-slot="agent-links" className="max-w-prose min-w-0" aria-label={m.agent_links()}>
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
                            row.target.id,
                            visible.flatMap((item) => (item.row ? [item.row.target.id] : [])),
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
