import { Popover } from '@base-ui/react/popover';
import { X } from 'lucide-react';
import { SidebarItemActions } from '../../shell/sidebar-controls';
import { ResourceDetails } from '../../resource-details';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { followingVisual } from './visual';
import type { FollowingSelection } from './current-selection';
import {
  currentRealmDestination,
  followedEntryLinks,
  suppliedRealmMembershipHref,
  type FollowingDestination,
} from './destinations';
import { FollowingReference } from './reference';
import { readFollowingRealm } from './realm-actions';
import type { RealmReading, RealmReadInput, RealmRead } from './realm-reader';
import { followingDestinationClick, type FollowingReturnFrontier } from './return-context';

export type FollowingRealmReader = (input: RealmReadInput) => Promise<RealmRead>;
const nativeRead: FollowingRealmReader = (data) => readFollowingRealm({ data });
type Reading = RealmReading | { state: 'preparing' };

/** One request identity, retired synchronously on close, replacement and retry. No private cache. */
export function useSelectedRealm(
  selection: FollowingSelection,
  subject: string | null,
  locale: string,
  read: FollowingRealmReader = nativeRead,
) {
  const [attempt, setAttempt] = useState(0);
  const [, render] = useState(0);
  const request = useRef<{ key: string; active: boolean; mounted: boolean; started: boolean; result: Reading } | null>(
    null,
  );
  const key = JSON.stringify([selection.id, subject, locale, attempt]);
  if (request.current?.key !== key) {
    if (request.current) request.current.active = false;
    request.current = { key, active: true, mounted: false, started: false, result: { state: 'preparing' } };
  }
  const observation = request.current;
  const current = () =>
    observation.active && observation.mounted && request.current === observation && selection.current();
  const { follow } = selection.row;
  useEffect(() => {
    observation.mounted = true;
    if (follow.targetType !== 'realm' || !follow.target || !subject || !current()) return;
    if (observation.started)
      return () => {
        observation.mounted = false;
      };
    observation.started = true;
    const input = { subject, locale, realmId: follow.targetId };
    void read(input).then(
      (response) => {
        if (!current()) return;
        observation.result =
          response.subject === subject && response.locale === locale && response.realmId === follow.targetId
            ? response.result
            : { state: 'unavailable' };
        render((n) => n + 1);
      },
      () => {
        if (!current()) return;
        observation.result = { state: 'unavailable' };
        render((n) => n + 1);
      },
    );
    return () => {
      observation.mounted = false;
    };
  }, [observation, read]);
  return {
    result: selection.current() ? observation.result : { state: 'retired' as const },
    retry: () => {
      if (current()) {
        observation.active = false;
        setAttempt((n) => n + 1);
      }
    },
    current,
  };
}

export function FollowingInspection({
  selection,
  subject,
  locale,
  canReadCollection,
  close,
  readRealm,
  returnFrontier = null,
}: {
  selection: FollowingSelection;
  subject: string | null;
  locale: string;
  canReadCollection: boolean;
  close: (focus?: boolean) => void;
  readRealm?: FollowingRealmReader | undefined;
  returnFrontier?: FollowingReturnFrontier | null;
}) {
  const container = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { follow, title, targetKind, kind, reason, destination: supplied } = selection.row;
  const realm = useSelectedRealm(selection, subject, locale, readRealm);
  if (!selection.current()) return null;
  const isRealm = follow.targetType === 'realm' && !!follow.target;
  const ready = isRealm && realm.result.state === 'ready' ? realm.result.realm : null;
  const destination: FollowingDestination | null = isRealm
    ? ready
      ? currentRealmDestination(follow, ready, locale)
      : null
    : supplied?.kind === 'collection' && !canReadCollection
      ? null
      : supplied;
  const entry = followedEntryLinks(follow, destination);
  const actionHref = ready ? suppliedRealmMembershipHref(follow, ready, locale) : null;
  const stateText = !follow.target
    ? m.following_reading_identity_unavailable()
    : !isRealm
      ? null
      : realm.result.state === 'preparing'
        ? m.following_reading_preparing()
        : realm.result.state === 'denied'
          ? m.following_reading_denied()
          : realm.result.state === 'retired'
            ? m.following_reading_retired()
            : realm.result.state === 'unavailable'
              ? m.following_reading_unavailable()
              : null;
  const collectionWithdrawn = supplied?.kind === 'collection' && !canReadCollection;
  const contents = (
    <>
      <header className="space-y-4">
        <div className="flex min-w-0 items-start gap-4">
          {followingVisual(follow, true)}
          <div className="min-w-0 flex-1 space-y-2">
            <h2
              ref={heading}
              tabIndex={-1}
              id="following-inspection-title"
              aria-label={selection.row.handle ? selection.row.actionTitle : undefined}
              lang={title.lang}
              className="scroll-mt-[calc(var(--shell-header-height,4rem)+5rem)] text-xl leading-snug font-semibold wrap-anywhere outline-offset-4 sm:text-2xl"
            >
              {title.text}
              {selection.row.handle && (
                <bdi className="mt-1 block text-sm font-normal text-muted-foreground">{selection.row.handle}</bdi>
              )}
              {selection.row.reference && (
                <bdi className="ms-2 inline-block max-w-[calc(100%-0.5rem)] font-mono text-sm text-muted-foreground">
                  {selection.row.reference}
                </bdi>
              )}
            </h2>
            <p className="flex flex-wrap gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span id="following-inspection-kind" className="font-medium">
                {kind}
              </span>
              <span>{reason}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end">
            <ResourceDetails label={m.following_reading_details()} locale={locale} className="text-sm">
              <div className="min-w-0 space-y-5 pt-3">
                <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                  <p>{targetKind}</p>
                  <p>
                    {follow.targetType === 'page'
                      ? m.blog_reading_library_remove_meaning()
                      : m.following_reading_remove_meaning()}
                  </p>
                </div>
                <dl className="min-w-0 space-y-4">
                  <FollowingReference
                    label={
                      {
                        realm: m.following_reading_realm_id,
                        collection: m.following_reading_collection_id,
                        zone: m.following_reading_zone_id,
                        page: m.blog_reading_library_page_id,
                        realm_category: m.library_follow_count_context_id_label,
                        subject: m.following_reading_subject_id,
                      }[follow.targetType]()
                    }
                    value={follow.targetId}
                    current={selection.current}
                  />
                  {ready?.address ? (
                    <FollowingReference
                      label={m.following_reading_realm_address()}
                      value={ready.address}
                      current={realm.current}
                    />
                  ) : null}
                </dl>
              </div>
            </ResourceDetails>
            <Button
              size="icon-sm"
              className="ui-touch-target"
              variant="ghost"
              aria-label={m.following_reading_close()}
              title={m.following_reading_close()}
              onClick={() => close()}
            >
              <X aria-hidden />
            </Button>
          </div>
        </div>
      </header>
      {ready && (ready.title !== title.text || ready.summary) ? (
        <div className="min-w-0 space-y-2" data-following-current-identity="">
          <h3 className="text-sm font-medium text-muted-foreground">{m.following_reading_current_identity()}</h3>
          {ready.title !== title.text ? (
            <p className="text-lg leading-snug font-semibold wrap-anywhere">{ready.title}</p>
          ) : null}
          {ready.summary ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere">{ready.summary}</p>
          ) : null}
        </div>
      ) : null}
      {stateText ? (
        <p role="status" className="text-sm leading-relaxed">
          {stateText}
        </p>
      ) : null}
      {collectionWithdrawn ? (
        <p role="status" className="text-sm leading-relaxed">
          {m.following_reading_collection_withdrawn()}
        </p>
      ) : null}
      {isRealm &&
      (realm.result.state === 'unavailable' || realm.result.state === 'denied' || realm.result.state === 'retired') ? (
        <Button
          className="ui-control"
          variant="outline"
          onClick={() => {
            if (!realm.current()) return;
            heading.current?.focus();
            realm.retry();
          }}
        >
          {m.library_follow_retry()}
        </Button>
      ) : null}
      <div className="space-y-3">
        {destination ? (
          <div className="flex flex-wrap items-center gap-2">
            <a
              className={buttonVariants({
                variant: 'default',
                className: 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere',
              })}
              href={destination.href}
              onClick={(event) => {
                followingDestinationClick(
                  event,
                  () => selection.current() && (!isRealm || realm.current()),
                  returnFrontier,
                );
              }}
            >
              {destination.kind === 'realm'
                ? m.following_reading_open_realm()
                : m.following_reading_open({ title: ready?.title ?? selection.row.linkTitle })}
            </a>
            {follow.target && follow.target.id === follow.targetId && (
              <SidebarItemActions kind={follow.target.accountKind ?? follow.targetType} id={follow.targetId} />
            )}
          </div>
        ) : follow.target && (!isRealm || ready) && !collectionWithdrawn ? (
          <p role="status" className="text-sm leading-relaxed">
            {m.following_reading_no_destination()}
          </p>
        ) : null}
        {entry && (
          <nav
            aria-label={m.rwfollowdesk_links({ title: title.text })}
            className="grid min-w-0 gap-1 border-t pt-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))]"
          >
            {[
              [entry.history, m.changes_title()],
              [entry.discussion, m.subject_discussion()],
              [entry.sources, m.subject_sources()],
              [entry.proposals, m.candidate_entry()],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                referrerPolicy="no-referrer"
                onClick={(event) => {
                  followingDestinationClick(event, () => selection.current(), returnFrontier);
                }}
                className="ui-control-sm inline-flex min-w-0 items-center rounded-sm py-1 text-sm font-medium underline underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
              >
                {label}
              </a>
            ))}
          </nav>
        )}
        {actionHref && actionHref !== destination?.href ? (
          <a
            className={buttonVariants({
              variant: 'outline',
              className: 'ui-control',
            })}
            href={actionHref}
            onClick={(event) => {
              followingDestinationClick(event, () => selection.current() && realm.current(), returnFrontier);
            }}
          >
            {m.realm_membership_label()}
          </a>
        ) : null}
      </div>
    </>
  );
  return (
    <aside ref={container}>
      <Popover.Root
        open
        onOpenChange={(open, details) => {
          if (open || !selection.current()) return;
          const target = details.event.target;
          if (target instanceof Node && selection.trigger.contains(target)) return;
          close(details.reason === 'escape-key');
        }}
      >
        <Popover.Portal container={container}>
          <Popover.Positioner anchor={selection.trigger} positionMethod="fixed" sideOffset={6} className="isolate z-50">
            <Popover.Popup
              id="following-inspection"
              role="dialog"
              aria-labelledby={
                supplied?.kind === 'realm_category'
                  ? 'following-inspection-title following-inspection-kind'
                  : 'following-inspection-title'
              }
              initialFocus={heading}
              finalFocus={false}
              className="max-h-[var(--available-height)] w-96 max-w-[var(--available-width)] space-y-4 overflow-y-auto overscroll-contain rounded-2xl border bg-popover p-4 text-popover-foreground shadow-lg wrap-anywhere"
            >
              {contents}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </aside>
  );
}
