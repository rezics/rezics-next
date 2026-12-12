import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { ReadingDomainContext } from './reading-overview';
import { PublicReactionRecovery } from './public-reaction-recovery';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { ResourceMoreActions, type ReportEntry } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/turnstile';
import { ThreadReactions } from '../../threads/thread-reactions';
import type { SubjectReactions } from './subject-reactions';
import { FollowTargetControl } from '../../library/follow-target-control';

const actionRowClass =
  'flex min-w-0 w-full flex-wrap gap-2 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere [&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:wrap-anywhere';

export function SubjectMoreActions({
  id,
  canonicalHref,
  verification,
  coverReport,
  placement = 'row',
}: {
  id: string;
  canonicalHref: string;
  verification?: VerificationConfig | undefined;
  coverReport?: ReportEntry | undefined;
  placement?: 'row' | 'book-lead';
}) {
  const literary = useContext(ReadingDomainContext) === 'book';
  if (literary && placement === 'row') return null;
  return (
    <ResourceMoreActions
      target={{ kind: 'subject', id }}
      canonicalHref={canonicalHref}
      verification={verification}
      {...(coverReport && verification?.sitekey ? { reportEntry: coverReport } : {})}
    />
  );
}

/** Books give the resource menu its own place alongside the title. */
export function SubjectHeaderActions({
  id,
  reactions,
  signedIn,
  returnTo,
  canonicalHref,
  verification,
  coverReport,
  personalReady = true,
  reactionOrigin,
  reactionRecovery,
  publicRecovery,
  locale = 'en',
  children,
  bookExtras,
}: {
  id: string;
  reactions: SubjectReactions | null;
  signedIn: boolean;
  returnTo: string;
  canonicalHref?: string;
  verification: VerificationConfig;
  coverReport?: ReportEntry;
  personalReady?: boolean;
  reactionOrigin?: { key: string; reader: string | null; isCurrent(): boolean };
  reactionRecovery?: { failed: boolean; pending: boolean; retry(): void };
  publicRecovery?: { pending: boolean; retry(): void };
  locale?: string;
  children?: ReactNode;
  bookExtras?: ReactNode;
}) {
  const options = { locale: locales.find((item) => item === locale) ?? 'en' };
  const literary = useContext(ReadingDomainContext) === 'book';
  const secondary = (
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
            className="h-auto min-h-6 whitespace-normal"
            disabled={reactionRecovery.pending}
            onClick={reactionRecovery.retry}
          >
            {m.subject_reaction_recovery_retry()}
          </Button>
        </div>
      ) : null}
      <FollowTargetControl targetId={id} />
      {bookExtras}
      {!literary && (
        <div className="min-w-0 max-w-full">
          <SubjectMoreActions
            id={id}
            canonicalHref={canonicalHref ?? returnTo.split(/[?#]/u, 1)[0]!}
            verification={verification}
            coverReport={coverReport}
          />
        </div>
      )}
    </div>
  );
  return (
    <>
      <div className={`${actionRowClass} items-center`} data-slot="subject-library-actions">
        {children}
      </div>
      {literary ? (
        <details
          className="group order-last min-w-0"
          onKeyDown={(event) => {
            const panel = event.currentTarget;
            const target = event.target;
            if (event.key !== 'Escape' || event.defaultPrevented || !panel.open || !(target instanceof Element)) return;
            if (!panel.contains(target)) return;
            const nested = target.closest(
              'details[open], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
            );
            if (nested && nested !== panel && panel.contains(nested)) return;
            event.preventDefault();
            panel.open = false;
            panel.querySelector<HTMLElement>(':scope > summary')?.focus();
          }}
        >
          <NativeDisclosureSummary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground marker:content-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            {m.subject_book_reading_actions({}, options)}
            <ChevronDown aria-hidden="true" className="size-3.5 group-open:rotate-180" />
          </NativeDisclosureSummary>
          <div className="pt-2">{secondary}</div>
        </details>
      ) : (
        secondary
      )}
    </>
  );
}
