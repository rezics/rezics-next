import type { MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useRef, type ReactNode, type RefObject } from 'react';
import { EyeIcon, FootprintsIcon, Share2Icon, UserMinusIcon, UserPlusIcon } from 'lucide-react';
import { BookShareDialog, type BookShareProps } from '../../media/book-share-dialog';
import { ReadingDomainContext, SubjectDetailContext } from './reading-overview';
import { PublicReactionRecovery } from './public-reaction-recovery';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { ResourceMoreActions, type ReportEntry } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import { ThreadReactions } from '../../threads/thread-reactions';
import type { SubjectReactions } from './subject-reactions';
import type { FollowActionPresentation } from '../../library/follow-control';
import { FollowTargetControl } from '../../library/follow-target-control';

type CoverReport = () => ReportEntry | undefined;

const actionRowClass =
  'flex min-w-0 w-full flex-wrap gap-2 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere [&_button]:wrap-anywhere';

export function SubjectMoreActions({
  id,
  canonicalHref,
  verification,
  getCoverReport,
  placement = 'row',
  showFollow = true,
  bookActions,
  extraEntries = [],
  triggerRef,
}: {
  extraEntries?: MenuEntry[];
  triggerRef?: RefObject<HTMLButtonElement | null>;
  id: string;
  canonicalHref: string;
  verification?: VerificationConfig | undefined;
  getCoverReport?: CoverReport | undefined;
  placement?: 'row' | 'detail-lead';
  showFollow?: boolean;
  bookActions?:
    | {
        title?: string | undefined;
        footprintHref?: string | undefined;
        share?: BookShareProps | undefined;
      }
    | undefined;
}) {
  const ownTrigger = useRef<HTMLButtonElement>(null);
  const opener = triggerRef ?? ownTrigger;
  const detail = useContext(SubjectDetailContext);
  if (detail && placement === 'row') return null;
  const reportEntry = verification?.sitekey ? getCoverReport?.() : undefined;
  const resource = {
    target: { kind: 'subject' as const, id },
    canonicalHref,
    verification,
    ...(reportEntry ? { reportEntry } : {}),
  };
  if (placement === 'row') return <ResourceMoreActions {...resource} />;

  const menu = (openShare?: () => void) => {
    const renderAction = ({ entry, following, visibility, openOptions }: FollowActionPresentation) => {
      const entries: MenuEntry[] = [...extraEntries];
      if (entry?.type === 'item' || entry?.type === 'link') {
        const showOptions = () => openOptions?.(opener.current ?? undefined);
        entries.push({
          ...entry,
          icon: following ? <UserMinusIcon /> : <UserPlusIcon />,
        });
        if (visibility?.type === 'item') entries.push({ ...visibility, icon: <EyeIcon />, onSelect: showOptions });
      }
      if (openShare)
        entries.push({ type: 'item', label: m.book_share_open(), icon: <Share2Icon />, onSelect: openShare });
      if (bookActions?.footprintHref)
        entries.push({
          type: 'link',
          label: m.footprint_add(),
          icon: <FootprintsIcon />,
          href: bookActions.footprintHref,
        });
      return (
        <ResourceMoreActions
          {...resource}
          shareTitle={openShare ? undefined : bookActions?.title}
          favoriteSource={bookActions?.title}
          extraEntries={entries}
          triggerRef={opener}
        />
      );
    };
    return showFollow ? (
      <FollowTargetControl
        targetId={id}
        {...(bookActions?.title ? { panelTarget: bookActions.title } : {})}
        renderAction={renderAction}
      />
    ) : (
      renderAction({ entry: null, following: false })
    );
  };
  return bookActions?.share ? (
    <BookShareDialog key={bookActions.share.href} {...bookActions.share} trigger={menu} />
  ) : (
    menu()
  );
}

/** Books give the resource menu its own place alongside the title. */
export function SubjectHeaderActions({
  id,
  panelTarget,
  reactions,
  signedIn,
  returnTo,
  canonicalHref,
  verification,
  getCoverReport,
  personalReady = true,
  reactionOrigin,
  reactionRecovery,
  publicRecovery,
  locale = 'en',
  children,
  secondaryActions,
}: {
  id: string;
  panelTarget?: string;
  reactions: SubjectReactions | null;
  signedIn: boolean;
  returnTo: string;
  canonicalHref?: string;
  verification: VerificationConfig;
  getCoverReport?: CoverReport | undefined;
  personalReady?: boolean;
  reactionOrigin?: { key: string; reader: string | null; isCurrent(): boolean };
  reactionRecovery?: { failed: boolean; pending: boolean; retry(): void };
  publicRecovery?: { pending: boolean; retry(): void };
  locale?: string;
  children?: ReactNode;
  secondaryActions?: ReactNode;
}) {
  const options = { locale: locales.find((item) => item === locale) ?? 'en' };
  const literary = useContext(ReadingDomainContext) === 'book';
  const detail = useContext(SubjectDetailContext);
  const library = children && (
    <div className={`${actionRowClass} items-center`} data-slot="subject-library-actions">
      {children}
    </div>
  );
  if (literary || (detail && children)) return library;

  return (
    <>
      {library}
      <div className={`${actionRowClass} items-start`} data-slot="subject-header-actions">
        <PublicReactionRecovery
          key={JSON.stringify([id, locale])}
          available={reactions !== null}
          pending={publicRecovery?.pending ?? false}
          retry={publicRecovery?.retry}
          labels={{
            group: m.subject_reaction_counts_group({}, options),
            pending: m.subject_reaction_counts_pending({}, options),
            unavailable: m.subject_reactions_unavailable({}, options),
            retry: m.subject_reaction_counts_retry({}, options),
          }}
        >
          {reactions && (
            <ThreadReactions
              counts={reactions.counts}
              returnTo={returnTo}
              signedIn={signedIn}
              target={{ kind: 'subject', id }}
              value={reactions.value}
              personalReady={personalReady}
              readOnly
              {...(reactionOrigin ? { reactionOrigin } : {})}
            />
          )}
        </PublicReactionRecovery>
        {reactionRecovery && (reactionRecovery.failed || reactionRecovery.pending) ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p className="text-sm text-muted-foreground" role="status">
              {reactionRecovery.pending ? m.subject_reaction_recovery_pending() : m.subject_reaction_recovery_failure()}
            </p>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ui-control-sm"
              disabled={reactionRecovery.pending}
              onClick={reactionRecovery.retry}
            >
              {m.subject_reaction_recovery_retry()}
            </Button>
          </div>
        ) : null}
        {!detail && <FollowTargetControl targetId={id} {...(panelTarget ? { panelTarget } : {})} />}
        {secondaryActions}
        {!detail && (
          <div className="min-w-0 max-w-full">
            <SubjectMoreActions
              id={id}
              canonicalHref={canonicalHref ?? returnTo.split(/[?#]/u, 1)[0]!}
              verification={verification}
              getCoverReport={getCoverReport}
            />
          </div>
        )}
      </div>
    </>
  );
}
