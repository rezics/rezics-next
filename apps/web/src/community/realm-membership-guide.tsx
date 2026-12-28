import { useNavigate } from '@tanstack/react-router';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState, type SyntheticEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { StartDiscussion } from '../threads/discussion-start';
import { threadLocation } from '../threads/thread-href';
import { RealmPageLink, type RealmPageNavigation } from './realm-community/view-navigation';
import { realmViewHref } from './realm-community/views';
import { realmHomePath, realmRulesAnchor } from './realm-destination';
import type { RealmHome } from './realm-page-model';

export type RealmMemberGuideSource = {
  realm: RealmHome;
  navigation: RealmPageNavigation;
  reader: string;
  locale: string;
};

const linkClass =
  'ui-touch-target inline-flex min-h-9 min-w-0 max-w-full items-center rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2';

/** Membership is settled by the host. Each destination still owns its read or posting decision. */
export function RealmMemberGuide({
  source: { realm, navigation, locale },
  initiallyOpen,
  current,
  checkMembership,
}: {
  source: RealmMemberGuideSource;
  initiallyOpen: boolean;
  current: () => boolean;
  checkMembership: (() => Promise<unknown>) | undefined;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(initiallyOpen);
  const [check, setCheck] = useState<'idle' | 'checking' | 'failed'>('idle');
  const pending = useRef(false);
  const participation = realm.nativeObservation?.actions.participate;
  if (participation !== 'admitted') {
    if (!checkMembership || (participation !== 'denied' && participation !== 'unavailable')) return null;
    return (
      <div className="space-y-1 text-sm">
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={check === 'checking'}
          onClick={async () => {
            if (pending.current || !current()) return;
            pending.current = true;
            setCheck('checking');
            try {
              await checkMembership();
              if (current()) setCheck('idle');
            } catch {
              if (current()) setCheck('failed');
            } finally {
              pending.current = false;
            }
          }}
        >
          {check === 'checking' ? m.realm_membership_loading() : m.realm_membership_retry()}
        </Button>
        {check === 'failed' ? <p role="status">{m.realm_membership_unavailable()}</p> : null}
      </div>
    );
  }

  const community = realm.presentation?.state === 'available' ? realm.presentation.value : null;
  const introduction = (community ? community.description : realm.summary)?.trim();
  const about = realmViewHref(navigation.path, 'about');
  const home = `/${locale}${realmHomePath(realm.id)}`;
  const discussion =
    realm.discussions?.state === 'current'
      ? realm.discussions.threads.find((item) => item.sourceRevisionId && item.title?.trim())
      : undefined;
  const discussionHref = discussion && threadLocation(locale, discussion, undefined, undefined, undefined, home);
  function guard(event: SyntheticEvent) {
    if (current()) return;
    event.preventDefault();
    event.stopPropagation();
  }
  return (
    <NativeDisclosure
      label={m.gapwelcome_title()}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open && current())}
      className="basis-full [&>summary]:w-full"
      onClickCapture={guard}
      onAuxClickCapture={guard}
      onContextMenuCapture={guard}
      onDragStartCapture={guard}
    >
      {open ? (
        <div className="min-w-0 max-w-prose space-y-1">
          {discussion && discussionHref ? (
            <a
              href={discussionHref}
              className={linkClass}
              onClick={(event) => {
                if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
                  return;
                event.preventDefault();
                if (current()) void navigate({ href: discussionHref });
              }}
            >
              <span>
                <span className="block text-xs text-muted-foreground">{m.gapwelcome_discussion()}</span>
                <bdi className="line-clamp-2">{discussion.title}</bdi>
              </span>
            </a>
          ) : (
            <StartDiscussion placeId={realm.id} returnTo={home} current={current} />
          )}
          {introduction && navigation.view !== 'home' && navigation.view !== 'about' ? (
            <p dir="auto" className="line-clamp-3 leading-relaxed whitespace-pre-wrap text-muted-foreground">
              {introduction}
            </p>
          ) : null}
          <div className="flex min-w-0 flex-wrap items-center gap-x-4">
            {introduction ? (
              <a href={`${about}#realm-about-heading`} className={linkClass}>
                {m.gapwelcome_intro()}
              </a>
            ) : null}
            {community?.rules.state === 'available' ? (
              <a href={`${about}#${realmRulesAnchor}`} className={linkClass}>
                {m.board_community_rules()}
              </a>
            ) : (
              <span className="text-muted-foreground">
                {community?.rules.state === 'none'
                  ? m.board_community_rules_none()
                  : m.board_community_rules_unavailable()}
              </span>
            )}
            {navigation.hasCatalogue ? (
              <RealmPageLink navigation={navigation} to="catalogue" className={linkClass}>
                {m.realm_view_catalogue()}
              </RealmPageLink>
            ) : null}
          </div>
        </div>
      ) : null}
    </NativeDisclosure>
  );
}
