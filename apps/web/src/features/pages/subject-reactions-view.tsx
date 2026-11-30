import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Ellipsis } from 'lucide-react';
import { ReadingDomainContext } from './reading-overview';
import {
  WorkHeaderAliases,
  WorkLibraryHeaderContext,
  WorkLibraryOptionsContainer,
} from '../../library/subject-slot-presentation';
import { PublicReactionRecovery } from './public-reaction-recovery';
import { m } from '../../paraglide/messages.js';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { PostActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/turnstile';
import { ThreadReactions } from '../../threads/thread-reactions';
import type { SubjectReactionKind, SubjectReactions } from './subject-reactions';
import { FollowTargetControl } from '../../library/follow-target-control';

const actionRowClass =
  'flex min-w-0 w-full flex-wrap gap-2 [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:wrap-anywhere';

/** Native disclosure keeps secondary tools mounted across opening, including pending confirmations. */
function WorkHeaderActions({
  children,
  reactions,
  id,
  verification,
  label,
  returnTo,
  reactionLabel,
}: {
  children: ReactNode;
  reactions: ReactNode;
  id: string;
  verification: VerificationConfig;
  label: string;
  returnTo: string;
  reactionLabel: string;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [library, setLibrary] = useState<HTMLDivElement | null>(null);
  const aliases = useContext(WorkHeaderAliases);

  useEffect(() => {
    const panel = details.current;
    if (!open || !panel) return;
    const doc = panel.ownerDocument;
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        panel.contains(target) ||
        target.closest('[data-base-ui-portal], [role="dialog"], [role="menu"], [role="listbox"]')
      )
        return;
      panel.open = false;
    };
    const onFocus = (event: FocusEvent) => {
      const target = event.target;
      // A Library confirmation lives beside its state selector, outside this popup.
      if (
        target instanceof Element &&
        !panel.contains(target) &&
        target.closest('[data-slot="subject-primary-actions"]') ===
          panel.closest('[data-slot="subject-primary-actions"]')
      )
        panel.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        !(event.target instanceof Node) ||
        !panel.contains(event.target)
      )
        return;
      event.preventDefault();
      panel.open = false;
      trigger.current?.focus();
    };
    doc.addEventListener('pointerdown', dismiss);
    doc.addEventListener('focusin', onFocus);
    doc.addEventListener('keydown', onKey);
    return () => {
      doc.removeEventListener('pointerdown', dismiss);
      doc.removeEventListener('focusin', onFocus);
      doc.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <WorkLibraryHeaderContext.Provider value>
      <WorkLibraryOptionsContainer.Provider value={library}>
        <div data-slot="subject-library-actions" className="flex min-w-0 flex-wrap items-center gap-2">
          {children}
        </div>
        <details
          ref={details}
          data-slot="work-overflow"
          className="absolute end-0 top-0 z-40"
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary
            ref={trigger}
            aria-label={label}
            title={label}
            className="flex size-10 cursor-pointer list-none items-center justify-center rounded-full text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-11 marker:content-none [&::-webkit-details-marker]:hidden"
          >
            <Ellipsis className="size-5" aria-hidden />
          </summary>
          <div
            data-slot="work-overflow-panel"
            className="absolute end-0 top-full mt-1 max-h-[min(32rem,65dvh)] w-[min(22rem,calc(100vw-2rem))] space-y-3 overflow-y-auto overscroll-contain rounded-2xl border bg-popover p-4 text-popover-foreground shadow-lg"
          >
            <div className="flex flex-wrap items-center gap-1">
              <FollowTargetControl targetId={id} />
              <PostActions
                target={{ kind: 'subject', id }}
                verification={verification}
                canonicalHref={returnTo.split(/[?#]/, 1)[0] ?? returnTo}
                inlineActions
              />
            </div>
            <div ref={setLibrary} className="flex min-w-0 flex-col items-start gap-3 border-t pt-3 empty:hidden" />
            <details className="border-t pt-1">
              <summary className="w-fit cursor-pointer rounded-sm py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
                {reactionLabel}
              </summary>
              <div className="flex min-w-0 flex-wrap items-center gap-2 py-2">{reactions}</div>
            </details>
            {aliases}
          </div>
        </details>
      </WorkLibraryOptionsContainer.Provider>
    </WorkLibraryHeaderContext.Provider>
  );
}

export function SubjectHeaderActions({
  id,
  reactions,
  signedIn,
  returnTo,
  verification,
  personalReady = true,
  onPersonalChange,
  reactionOrigin,
  reactionRecovery,
  publicRecovery,
  locale = getLocale(),
  children,
}: {
  id: string;
  reactions: SubjectReactions | null;
  signedIn: boolean;
  returnTo: string;
  verification: VerificationConfig;
  personalReady?: boolean;
  onPersonalChange?: (kind: SubjectReactionKind | null) => Promise<void>;
  reactionOrigin?: { key: string; reader: string | null; isCurrent(): boolean };
  reactionRecovery?: { failed: boolean; pending: boolean; retry(): void };
  publicRecovery?: { pending: boolean; retry(): void };
  locale?: string;
  children?: ReactNode;
}) {
  const options = { locale: locales.find((item) => item === locale) ?? 'en' };
  const work = useContext(ReadingDomainContext);
  const reactionControls = (
    <>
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
            {...(reactionOrigin ? { reactionOrigin } : {})}
            {...(onPersonalChange
              ? { onMutation: (kind) => onPersonalChange(kind as SubjectReactionKind | null) }
              : {})}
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
            className="whitespace-normal"
            disabled={reactionRecovery.pending}
            onClick={reactionRecovery.retry}
          >
            {m.subject_reaction_recovery_retry()}
          </Button>
        </div>
      ) : null}
    </>
  );
  if (work)
    return (
      <WorkHeaderActions
        key={JSON.stringify([id, locale])}
        id={id}
        verification={verification}
        returnTo={returnTo}
        label={m.report_more({}, options)}
        reactionLabel={m.reaction_reactions({}, options)}
        reactions={reactionControls}
      >
        {children}
      </WorkHeaderActions>
    );
  return (
    <>
      <div className={`${actionRowClass} items-center`} data-slot="subject-library-actions">
        {children}
      </div>
      <div className={`${actionRowClass} items-center`} data-slot="subject-header-actions">
        {reactionControls}
        <FollowTargetControl targetId={id} />
        <div className="min-w-0 max-w-full">
          <PostActions target={{ kind: 'subject', id }} verification={verification} />
        </div>
      </div>
    </>
  );
}
