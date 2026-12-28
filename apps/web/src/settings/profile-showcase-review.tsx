import type { ReactNode } from 'react';
import { ArrowUpRight, BookOpen, MessagesSquare } from 'lucide-react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { ProfileLink } from './profile-model';
import { showcaseIdentifier } from './profile-showcase';
import { ProfileAddress, seriesCount } from './profile-series';
import { availableLink, kindName, LinkCheck, type useProfileShowcase } from './profile-showcase-view';

export function LinkList({
  title,
  links,
  action,
  showcase,
}: {
  title: string;
  links: ProfileLink[];
  action?: (index: number) => ReactNode;
  showcase?: ReturnType<typeof useProfileShowcase>;
}) {
  return (
    <section className="min-w-0 text-sm">
      <h4 className="font-semibold">
        {title} · {links.length}/5
      </h4>
      <ol className="divide-y">
        {links.map(({ label, url }, i) => (
          <li key={i} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1 wrap-anywhere">
              {i + 1}.{' '}
              <bdi className="font-medium">{label.trim() || m.settings_profile_link_row({ number: i + 1 })}</bdi>
              <ProfileAddress url={url} />
              {showcase && <LinkCheck addressShown row={showcase.rows[i]} retry={showcase.retry} />}
            </div>
            {action?.(i)}
          </li>
        ))}
      </ol>
      {showcase?.rows.some(
        (row) => row && row !== 'invalid' && row.target.kind !== 'series' && row.result?.state === 'hidden',
      ) && (
        <Button type="button" variant="outline" className="ui-control" onClick={showcase.retry}>
          {m.changes_retry()}
        </Button>
      )}
      {!links.length && <p className="text-muted-foreground">{m.profile_showdraft_empty()}</p>}
    </section>
  );
}

/** A private simulation. Never hand a draft to the visitor route or turn it into navigation. */
export function GuestLinks({
  links,
  showcase,
  errors,
}: {
  links: ProfileLink[];
  showcase: ReturnType<typeof useProfileShowcase>;
  errors: Record<string, string>;
}) {
  const visible = links.flatMap((link, index) => {
    const row = showcase.rows[index];
    if (
      errors['label-' + index] ||
      errors['url-' + index] ||
      row === 'invalid' ||
      (row?.target.kind !== 'series' && !availableLink(row))
    )
      return [];
    const title =
      row?.target.kind === 'series'
        ? seriesCount(row.target.id)
        : row?.result?.state === 'public'
          ? row.result.title
          : new URL(link.url).host;
    const Icon = !row ? ArrowUpRight : row.target.kind === 'threads' ? MessagesSquare : BookOpen;
    return [{ link, title, Icon, target: row?.target }];
  });
  return (
    <section className="min-w-0 text-sm">
      <h4 className="font-semibold">{m.profile_showdraft_guest()}</h4>
      <ol className="divide-y">
        {visible.map(({ link, title, Icon, target }, index) => {
          const same = visible.some(
            (other) => other.link.label === link.label && other.title === title && other.link.url !== link.url,
          );
          return (
            <li key={index} className="flex min-h-11 items-center gap-3 py-2 wrap-anywhere">
              <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <bdi className="block font-medium">{link.label}</bdi>
                <span className="block text-muted-foreground">
                  {target && kindName(target) + ' · '}
                  <bdi>{title}</bdi>
                </span>
                {same && (
                  <bdi className="block text-xs text-muted-foreground">
                    {target
                      ? shortenIdentifier(
                          showcaseIdentifier(target),
                          visible.flatMap(({ target }) => (target ? [showcaseIdentifier(target)] : [])),
                        )
                      : link.url}
                  </bdi>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {!visible.length && <p>{m.profile_showdraft_empty()}</p>}
      {visible.length < links.length && (
        <div className="flex flex-wrap items-center gap-2 text-muted-foreground" role="status">
          {m.profile_showdraft_omitted()}
          <Button type="button" variant="outline" className="ui-control" onClick={showcase.retry}>
            {m.changes_retry()}
          </Button>
        </div>
      )}
    </section>
  );
}
