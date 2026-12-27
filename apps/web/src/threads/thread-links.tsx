import type { DiscussionLinksPage } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ChevronDown, Link2 } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useClassificationVisit } from '../community/realm-community/classification-visit';
import { readDiscussionLinks } from '../community/realm-community/public-discussion-transport';
import { useDiscussionVisit } from '../community/realm-discussion-return';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../search/visited-pages';
import { threadLocation } from './thread-href';
import { ThreadLinkEditor } from './thread-link-editor';

type Link = DiscussionLinksPage['links'][number];
type Context = {
  realmId: string;
  threadId: string;
  title: string | null;
  openingRevisionId: string;
  publicRealm: boolean;
  origin?: string | undefined;
  isCurrent: () => boolean;
};

const start = { cursor: undefined as string | undefined, trail: startTrail(undefined) };

export function ThreadLinks({ realmId, threadId, title, openingRevisionId, publicRealm, origin, isCurrent }: Context) {
  const [position, move] = useState(start);
  const [expanded, expand] = useState(false);
  const [message, report] = useState<string>();
  const section = useId();
  const heading = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const focus = useRef<'heading' | 'notice' | null>(null);
  const { cursor, trail } = position;
  const read = (directory: boolean, subject: string | null, locale: string, signal: AbortSignal) =>
    readDiscussionLinks({
      data: { realmId, threadId, openingRevisionId, subject, locale, directory, ...(cursor ? { cursor } : {}) },
      signal,
    });
  const visit = useClassificationVisit(realmId, {
    operation: 'realm.discussion_links',
    target: JSON.stringify([threadId, openingRevisionId, cursor]),
    isCurrent,
    read: ({ subject, locale, signal }) => read(false, subject, locale, signal),
    readPublic: async ({ subject, locale, signal }) =>
      publicRealm ? read(true, subject, locale, signal) : { kind: 'denied' as const },
  });
  const follow = useDiscussionVisit('thread');
  const write = useOperationAdmission('realm.discussion_links_set', undefined, true);
  const { loaded, result, session, viewer, locale, router, current, resultCurrent } = visit;
  const active = visit.enabled && !loaded.isFetching && resultCurrent();
  useLayoutEffect(() => {
    if (!active || !focus.current) return;
    const node = focus.current === 'heading' ? heading.current : notice.current;
    if (node) {
      node.focus();
      focus.current = null;
    }
  });
  const reload = () => {
    if (!current()) return;
    if (cursor) move(start);
    else void loaded.refetch();
  };
  if (!visit.enabled) return null;
  if (loaded.isError || result?.kind === 'unavailable' || result?.kind === 'stale') {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={reload}>
        {m.tlink_retry()}
      </Button>
    );
  }
  if (result?.kind !== 'ready') return null;
  const { page } = result;
  const canonical = page.links.find((link) => link.relation === 'duplicateOf');
  const others = page.links.filter((link) => link !== canonical);
  const peers = identityPeers(
    [...page.links, { id: threadId, title }],
    (link) => link.id,
    (link) => [link.title],
  );
  const more = !!(cursor || others.length || page.nextCursor);
  const manager =
    !visit.publicRead &&
    page.canManage &&
    viewer &&
    write === 'available' &&
    session.state === 'signed-in' &&
    session.csrfToken
      ? {
          subject: viewer.subject,
          owner: JSON.stringify([visit.owner, visit.state.__TSR_key, openingRevisionId]),
          csrfToken: session.csrfToken,
          realmId,
          threadId,
          title,
          openingRevisionId,
          locale,
          current: resultCurrent,
          sameReader: current,
          active,
          onFinish(outcome: 'added' | 'removed' | 'reload') {
            if (!current()) return;
            if (outcome !== 'reload') {
              report(outcome === 'added' ? m.tlink_saved() : m.tlink_removed());
              focus.current = 'notice';
            }
            if (outcome === 'added') expand(true);
            reload();
          },
        }
      : null;
  if (!canonical && !more && !manager && !message) return null;
  function row(link: Link) {
    const href = threadLocation(locale, link, undefined, undefined, undefined, origin);
    const label =
      link.relation === 'duplicateOf'
        ? m.tlink_main()
        : link.relation === 'duplicate'
          ? m.tlink_duplicate()
          : m.tlink_related();
    return (
      <div className="flex min-h-11 min-w-0 items-center gap-2">
        <div className="min-w-0 grow wrap-anywhere">
          <span className="me-1 text-muted-foreground">{label}</span>{' '}
          <a
            href={href}
            className="font-medium underline underline-offset-4"
            onClick={(event) => {
              if (!resultCurrent()) return event.preventDefault();
              if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              follow(event, link.id);
              event.preventDefault();
              void router.navigate({ href });
            }}
            onAuxClick={(event) => {
              if (!resultCurrent()) event.preventDefault();
            }}
            onContextMenu={(event) => {
              if (!resultCurrent()) event.preventDefault();
            }}
          >
            <bdi>{link.title || m.threads_untitled()}</bdi>
            {(!link.title || peers.has(link.id)) && (
              <bdi dir="ltr"> · {shortenIdentifier(link.id, peers.get(link.id))}</bdi>
            )}
          </a>
        </div>
        {manager && <ThreadLinkEditor {...manager} remove={link} />}
      </div>
    );
  }
  return (
    <div
      key={JSON.stringify([visit.owner, visit.state.__TSR_key])}
      data-slot="thread-links"
      className="min-w-0 text-sm"
      hidden={!active}
    >
      {canonical && row(canonical)}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
        {more && (
          <button
            ref={heading}
            type="button"
            aria-expanded={expanded}
            aria-controls={section}
            className="ui-control inline-flex items-center gap-1.5 font-medium hover:underline"
            onClick={() => {
              if (!resultCurrent()) return;
              if (expanded && cursor) {
                focus.current = 'heading';
                move(start);
              }
              expand(!expanded);
            }}
          >
            <Link2 className="size-4" aria-hidden />
            {m.tlink_list()}
            <ChevronDown aria-hidden className={expanded ? 'size-4 rotate-180' : 'size-4'} />
          </button>
        )}
        {manager && <ThreadLinkEditor {...manager} />}
      </div>
      {message && (
        <p ref={notice} role="status" tabIndex={-1} onBlur={() => report(undefined)} className="text-muted-foreground">
          {message}
        </p>
      )}
      {more && expanded && (
        <div id={section} className="min-w-0 border-s-2 ps-3">
          {others.length ? (
            <ul className="divide-y">
              {others.map((link) => (
                <li key={link.linkId} className="py-0.5">
                  {row(link)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{m.tlink_none()}</p>
          )}
          <VisitedPageNavigation
            section={m.tlink_list()}
            current={cursor}
            trail={trail}
            offered={page.nextCursor}
            onSelect={(target, direction) => {
              if (!resultCurrent()) return;
              focus.current = 'heading';
              report(undefined);
              move({ cursor: target, trail: advanceTrail(trail, cursor, target, direction) });
            }}
          />
        </div>
      )}
    </div>
  );
}
