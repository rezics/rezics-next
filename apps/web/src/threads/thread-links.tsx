import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import type { DiscussionLinksPage } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ChevronDown, Link2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useClassificationVisit } from '../community/realm-community/classification-visit';
import { readDiscussionLinks } from '../community/realm-community/public-discussion-transport';
import { useDiscussionVisit } from '../community/realm-discussion-return';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { useSparseNavigation } from '../search/use-sparse-navigation';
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
  opening: DocumentSnapshot;
  publicRealm: boolean;
  origin?: string | undefined;
  isCurrent: () => boolean;
};

function reviewKey(link: Link) {
  return JSON.stringify([link.linkId, link.id, link.openingRevisionId]);
}

const start = { cursor: undefined as string | undefined, trail: startTrail(undefined) };

export function ThreadLinks({
  realmId,
  threadId,
  title,
  opening,
  openingRevisionId,
  publicRealm,
  origin,
  isCurrent,
}: Context) {
  const [position, move] = useState(start);
  const [expanded, expand] = useState(false);
  const [message, report] = useState<string>();
  const reviewing = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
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
    publicRealm,
    target: JSON.stringify([threadId, openingRevisionId, cursor]),
    isCurrent,
    read: ({ subject, locale, signal }) => read(false, subject, locale, signal),
    readPublic: ({ subject, locale, signal }) => read(true, subject, locale, signal),
  });
  const follow = useDiscussionVisit('thread');
  const find = useOperationAdmission('realm.discussion_classifications', undefined, true);
  const write = useOperationAdmission('realm.discussion_links_set', undefined, true);
  const { loaded, result, session, viewer, locale, router, current, resultCurrent } = visit;
  const active = visit.enabled && !loaded.isFetching && resultCurrent();
  const sparse = useSparseNavigation({
    cursor: cursor ?? null,
    next: active && expanded && result?.kind === 'ready' && !result.page.links.length ? result.page.nextCursor : null,
    prior: trail.prior,
    replace(next) {
      if (resultCurrent()) move({ cursor: next, trail });
    },
  });
  useLayoutEffect(() => {
    if (!active || sparse.pending) return;
    // A changed row has already unmounted its dialog. Return keyboard users
    // to the updated list without selecting the new target for them.
    if (
      reviewing.current &&
      result?.kind === 'ready' &&
      !result.page.links.some((link) => reviewKey(link) === reviewing.current)
    ) {
      reviewing.current = null;
      focus.current = 'notice';
      report(m.tlink_failed());
      return;
    }
    if (!focus.current) return;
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
          opening,
          openingRevisionId,
          locale,
          current: resultCurrent,
          sameReader: current,
          active,
          onReview(open: boolean, link?: Link) {
            reviewing.current = open && link ? reviewKey(link) : null;
            // Wait for activation. Clearing a multi-line notice on blur can
            // move the pressed control out from under the pointer.
            if (open) report(undefined);
          },
          async observe(target: string, revision: string, relation: Link['relation']) {
            const fresh = await visit.observePrivate();
            if (!current() || fresh?.kind !== 'ready' || !fresh.page.canManage) return false;
            const match = fresh.page.links.find((link) => link.id === target);
            if (!match || match.relation !== relation || match.openingRevisionId !== revision) return false;
            if (relation !== 'duplicateOf') expand(true);
            report(m.tlink_exists());
            focus.current = 'notice';
            return true;
          },
          async compare(target: string, remove?: Link) {
            if (!current()) return false;
            const fresh = await loaded.refetch();
            if (!current() || fresh.isError || fresh.fetchStatus !== 'idle' || fresh.data?.kind !== 'ready')
              return false;
            const next = fresh.data.page;
            const match = next.links.find((link) => link.id === target);
            // A different edge needs its own review. Do not lend a
            // previous removal decision to the replacement.
            if (next.canManage && (remove ? match && reviewKey(match) === reviewKey(remove) : !match)) return true;
            if (match && match.relation !== 'duplicateOf') expand(true);
            report(match && !remove ? m.tlink_exists() : m.tlink_failed());
            focus.current = 'notice';
            return false;
          },
          onFinish(outcome: 'added' | 'removed' | 'reload' | 'denied') {
            if (!current()) return;
            if (outcome === 'denied') {
              report(m.tlink_denied());
              focus.current = 'notice';
            } else if (outcome !== 'reload') {
              report(outcome === 'added' ? m.tlink_saved() : m.tlink_removed());
              focus.current = 'notice';
            }
            if (outcome === 'added') expand(true);
            reload();
          },
        }
      : null;
  if (!canonical && !more && !manager && !message) return null;
  const feedback = message && (
    <p ref={notice} role="status" tabIndex={-1} className="text-muted-foreground">
      {message}
    </p>
  );
  function row(link: Link) {
    const href = threadLocation(locale, link, undefined, undefined, undefined, origin);
    const label =
      link.relation === 'duplicateOf'
        ? m.tlink_main()
        : link.relation === 'duplicate'
          ? m.tlink_duplicate()
          : m.tlink_related();
    return (
      <div key={reviewKey(link)} className="flex min-h-11 min-w-0 items-center gap-2">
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
          <Dialog
            open={expanded && active}
            onOpenChange={(next) => {
              if (next && !resultCurrent()) return;
              if (!next && cursor) move(start);
              expand(next);
            }}
          >
            <DialogTrigger className="ui-control inline-flex items-center gap-1.5 font-medium hover:underline">
              <Link2 className="size-4" aria-hidden />
              {m.tlink_list()}
              <ChevronDown aria-hidden className="size-4" />
            </DialogTrigger>
            <DialogContent
              className="min-w-0 max-h-[90dvh] overflow-y-auto text-sm"
              initialFocus={() => notice.current ?? heading.current ?? true}
            >
              <DialogTitle ref={heading} tabIndex={-1} className="pe-8">
                {m.tlink_list()}
              </DialogTitle>
              {feedback}
              {sparse.pending ? (
                <p role="status">{m.realm_shelf_loading()}</p>
              ) : others.length ? (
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
                offered={sparse.pending || sparse.cycle ? null : page.nextCursor}
                onSelect={(target, direction) => {
                  if (!resultCurrent()) return;
                  focus.current = 'heading';
                  report(undefined);
                  move({ cursor: target, trail: advanceTrail(trail, cursor, target, direction) });
                }}
              />
            </DialogContent>
          </Dialog>
        )}
        {manager && find === 'available' && <ThreadLinkEditor {...manager} />}
      </div>
      {(!more || !expanded) && feedback}
    </div>
  );
}
