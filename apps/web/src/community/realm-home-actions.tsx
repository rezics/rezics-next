import { managedAddress, managedHref, sharedManagedHref } from './realm-community/managed-address';
import { linkedSubjectAddress, classificationHref } from './realm-community/linked-subject-address';
import { useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Link } from '@tanstack/react-router';
import { BellIcon, MessageSquareIcon, PlusIcon, UserPlusIcon } from 'lucide-react';
import { dismissMenuForNavigation, Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import type { FollowActionPresentation } from '../library/follow-control';
import { m } from '../paraglide/messages.js';
import { useAdvancedSearch } from '../search/advanced-admission';
import { atlasListHref } from '../atlas/address';
import { useTemplateMode } from '../templates/api';
import { websiteSignInHref } from '../session/return-target';
import { AccountActionDialog } from '../session/account-action-dialog';
import { realmHomePath } from './realm-destination';
import { RealmHomeReference } from './realm-home-header';
import { realmReference } from './realm-place';
import type { NativeRealmHomeObservation } from './realm-home-native';
import type { CommunityVisitApplication } from './contract/visit';

export type RealmFollowSession = 'unknown' | 'unavailable' | 'signed-out' | 'signed-in';

const emptyFollow = { following: false, entry: null };

export function discussionStartReturn(returnTo: string, realmId: string, locale: string, privateVisit: boolean) {
  const home = `/${locale}${realmHomePath(realmId)}`;
  const { searchParams, hash } = new URL(returnTo, 'https://rezics.invalid');
  if (hash || searchParams.get('view') !== 'classification') return home;
  const managed = managedAddress(searchParams);
  if (managed) return privateVisit ? managedHref(home, managed) : sharedManagedHref(home, managed);
  if (searchParams.has('source')) return home;
  const linked = linkedSubjectAddress(searchParams);
  if (linked.expired) return home;
  const { directoryCursor, threadCursor, ...selection } = linked;
  return classificationHref(home, privateVisit ? linked : selection);
}

export function RealmHomeActions({
  targetId,
  panelTarget,
  Follow,
  returnTo,
  locale,
  session,
  membership,
  atlasHome,
  moreActions,
  discussion,
  discussionWatch,
}: {
  targetId: string;
  panelTarget?: string;
  Follow: CommunityVisitApplication['Follow'];
  returnTo: string;
  locale: string;
  session: RealmFollowSession;
  membership?: ReactNode;
  atlasHome: NativeRealmHomeObservation | null;
  moreActions: (follow: MenuEntry[]) => ReactNode;
  discussion?: { observation: NativeRealmHomeObservation; current: () => boolean } | null;
  discussionWatch?: ReactNode;
}) {
  const templateMode = useTemplateMode();
  const reference = useContext(RealmHomeReference);
  const searchAdmitted = useAdvancedSearch();
  const memberHome =
    session === 'signed-in' &&
    atlasHome?.viewer.state === 'member' &&
    (atlasHome.viewer.membership === 'member' || atlasHome.actions.manage === 'admitted');
  const more = useRef<HTMLDivElement>(null);

  function guardDiscussion(event: MouseEvent) {
    if (discussion?.current()) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function startDiscussion() {
    if (!discussion?.current()) return null;
    const { viewer, actions } = discussion.observation;
    const home = discussionStartReturn(returnTo, targetId, locale, session === 'signed-in');
    const label = (
      <>
        <PlusIcon aria-hidden="true" />
        {m.board_start_thread()}
      </>
    );
    const className = 'ui-control';
    if (session === 'signed-out' && viewer.state === 'anonymous' && actions.participate === 'sign-in') {
      return (
        <AccountActionDialog
          action={{
            label: m.board_start_thread(),
            target:
              reference?.id === targetId
                ? reference.label
                : [panelTarget, realmReference(targetId)].filter(Boolean).join(' · '),
          }}
          returnTo={`/${locale}/discussions/new/${targetId}?returnTo=${encodeURIComponent(home)}`}
          trigger={
            <Button variant="outline" className={className} onClickCapture={guardDiscussion}>
              {label}
            </Button>
          }
        />
      );
    }
    // Native participation is independent of Join and the account's membership episode.
    if (session !== 'signed-in' || viewer.state !== 'member' || actions.participate !== 'admitted') return null;
    return (
      <Link
        to="/discussions/new/$placeId"
        params={{ placeId: targetId }}
        search={{ returnTo: home }}
        preload={false}
        className={buttonVariants({ variant: 'outline', className })}
        onClick={guardDiscussion}
        onAuxClick={guardDiscussion}
        onContextMenu={guardDiscussion}
      >
        {label}
      </Link>
    );
  }

  const directoryLinkClass = buttonVariants({
    variant: 'ghost',
    className: 'ui-control',
  });

  function controls({ following, entry, visibility, openOptions }: FollowActionPresentation) {
    const actions: MenuEntry[] = [];
    if (!following && (entry?.type === 'item' || entry?.type === 'link')) {
      actions.push({ ...entry, icon: <UserPlusIcon /> });
      if (visibility?.type === 'item')
        actions.push({
          ...visibility,
          onSelect: () => openOptions?.(more.current?.querySelector('button') ?? undefined),
        });
    }
    return (
      <>
        {following ? (
          <RealmFollowNotifications
            locale={locale}
            more={more}
            entry={entry}
            visibility={visibility}
            openOptions={openOptions}
            discussionWatch={discussionWatch}
          />
        ) : null}
        {/* Leave copy and report feedback in flow when the trigger stays beside the title. */}
        <div
          ref={more}
          className="contents [&_[data-slot=content-action-trigger]]:absolute [&_[data-slot=content-action-trigger]]:end-0 [&_[data-slot=content-action-trigger]]:top-0"
        >
          {moreActions(actions)}
        </div>
      </>
    );
  }

  // A Follow read changes the menu host as it resolves. Keep the membership command,
  // focus and confirmation mounted through that independent transition.
  return (
    <>
      <div
        className="flex min-w-0 flex-wrap items-start justify-start gap-2 @3xl/realm:justify-end"
        data-slot="community-home-actions"
      >
        {startDiscussion()}
        {session === 'signed-in' && discussion?.current() && discussion.observation.viewer.state === 'member' && (
          <Link
            to="/search/realm-author"
            search={{ realm: targetId, scope: 'self' }}
            preload={false}
            className={directoryLinkClass}
            onClick={guardDiscussion}
            onAuxClick={guardDiscussion}
            onContextMenu={guardDiscussion}
          >
            {m.my_realms_contributions()}
          </Link>
        )}
        {templateMode !== 'off' ? (
          <Link
            to="/templates"
            search={{ scope: 'realm', realmId: targetId }}
            preload={false}
            className={directoryLinkClass}
          >
            {m.tpl_gallery_title()}
          </Link>
        ) : null}
        {memberHome && searchAdmitted && (
          <a
            href={`/${locale}/search?${new URLSearchParams({ sort: 'rating', ratingPopulation: targetId })}`}
            className={directoryLinkClass}
          >
            {m.search_realm_top_rated()}
          </a>
        )}
        {memberHome && (
          <a href={atlasListHref({ scope: 'realm', realmId: targetId })} className={directoryLinkClass}>
            {m.atlas_gallery_title()}
          </a>
        )}
        {session === 'signed-in' ? (
          <Follow targetId={targetId} {...(panelTarget ? { panelTarget } : {})} renderAction={controls} />
        ) : (
          controls(
            session === 'signed-out'
              ? {
                  following: false,
                  entry: { type: 'link', label: m.library_follow(), href: websiteSignInHref(returnTo) },
                }
              : emptyFollow,
          )
        )}
        {membership}
      </div>
      {session === 'unavailable' ? (
        <Button className="ui-control" type="button" variant="outline" onClick={() => window.location.reload()}>
          {m.shell_client_reload()}
        </Button>
      ) : null}
    </>
  );
}

function RealmFollowNotifications({
  more,
  discussionWatch,
  locale,
  entry,
  visibility,
  openOptions,
}: {
  more: RefObject<HTMLDivElement | null>;
  visibility: FollowActionPresentation['visibility'];
  openOptions: FollowActionPresentation['openOptions'];
  discussionWatch?: ReactNode;
  locale: string;
  entry: MenuEntry | null;
}) {
  const [open, setOpen] = useState(false);
  const bell = useRef<HTMLButtonElement>(null);
  const removing = useRef(false);
  useLayoutEffect(() => {
    const opener = bell.current;
    return () => {
      // A confirmed removal retires the bell before Menu can restore focus.
      if (!removing.current && document.activeElement !== opener) return;
      const fallback = more.current?.querySelector('button');
      requestAnimationFrame(() => {
        if (fallback?.isConnected && document.activeElement === document.body) fallback.focus();
      });
    };
  }, [more]);
  const watchEntry = useRef<HTMLSpanElement>(null);
  const entries: MenuEntry[] = [
    discussionWatch
      ? {
          type: 'item',
          label: m.realm_follow_discussion_notifications(),
          icon: (
            <span ref={watchEntry}>
              <MessageSquareIcon />
            </span>
          ),
          onSelect: () => {
            // The dialog takes focus even when selection precedes the sheet's opening animation.
            dismissMenuForNavigation(watchEntry.current);
            setOpen(true);
          },
        }
      : { type: 'link', label: m.settings_notifications_heading(), href: `/${locale}/settings#notifications` },
    { type: 'link', label: m.shell_manage_following(), href: `/${locale}/library/following?kind=realm` },
  ];
  if (visibility?.type === 'item')
    entries.push({ ...visibility, onSelect: () => openOptions?.(bell.current ?? undefined) });
  if (entry?.type === 'item') {
    entries.push({
      ...entry,
      onSelect: () => {
        removing.current = true;
        entry.onSelect();
      },
    });
  }
  return (
    <>
      <Menu
        title={m.realm_follow_notifications()}
        entries={entries}
        closeOnNavigation
        trigger={
          <Button
            ref={bell}
            type="button"
            variant="outline"
            size="icon"
            className="ui-touch-target"
            aria-label={m.realm_follow_notifications()}
          >
            <BellIcon aria-hidden="true" />
          </Button>
        }
      />
      {discussionWatch ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent finalFocus={() => bell.current}>
            <DialogTitle>{m.realm_follow_discussion_notifications()}</DialogTitle>
            {discussionWatch}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
