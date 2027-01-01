import { useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { ChevronDown } from 'lucide-react';
import { Menu } from '@rezics/ui/menu';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Button } from '@rezics/ui/shadcn/button';
import { Badge } from '@rezics/ui/shadcn/badge';
import { m } from '../paraglide/messages.js';
import type { MemberState, MembershipResult, RealmHome } from './realm-page-model';

export type MembershipProblem = Exclude<MembershipResult, { outcome: 'accepted' }> | null;
export type MembershipRefreshState = 'checking' | 'pending' | 'unavailable' | null;

const membershipActionClass = 'ui-control text-start';

export function RealmAdmissionAccount({
  accountId,
  isCurrent,
  onCheck,
}: {
  accountId: string;
  isCurrent: () => boolean;
  onCheck?: (() => Promise<unknown>) | undefined;
}) {
  const [check, setCheck] = useState<'idle' | 'checking' | 'unavailable'>('idle');
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null);
  const copyAttempt = useRef(0);
  const hintId = useId();
  // Match the exact Account ID accepted by Members' inspection form.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId)) return null;

  function toggleDisclosure(expanded: boolean) {
    copyAttempt.current++;
    setCopy(null);
    setOpen(expanded && isCurrent());
  }

  async function copyAccountId(button: HTMLElement) {
    const attempt = ++copyAttempt.current;
    const current = () =>
      attempt === copyAttempt.current && button.isConnected && button.closest('details')?.open && isCurrent();
    setCopy(null);
    if (!current()) return;
    try {
      await navigator.clipboard.writeText(accountId);
      if (current()) setCopy('copied');
    } catch {
      if (current()) setCopy('failed');
    }
  }

  async function checkMembership() {
    if (!onCheck || check === 'checking' || !isCurrent()) return;
    toggleDisclosure(false);
    setCheck('checking');
    try {
      await onCheck();
      setCheck('idle');
    } catch {
      setCheck('unavailable');
    }
  }

  const disclosure = (
    <NativeDisclosure
      label={m.rm_admit_my_account_id()}
      className="max-w-prose"
      onToggle={(event) => toggleDisclosure(event.currentTarget.open)}
    >
      {open ? (
        <>
          <p id={hintId} className="mb-2 text-muted-foreground">
            {m.rm_admit_private_share()}
          </p>
          <div className="mb-2 flex min-w-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className={membershipActionClass}
              aria-describedby={hintId}
              onClick={(event) => void copyAccountId(event.currentTarget)}
            >
              {m.rm_share_copy()}
            </Button>
            <span role="status" className="min-w-0 text-muted-foreground">
              {copy === 'copied' ? m.rm_share_copied() : copy === 'failed' ? m.rm_share_copy_failed() : null}
            </span>
          </div>
          <Textarea
            aria-label={m.rm_admit_my_account_id()}
            aria-describedby={hintId}
            className="select-all break-all font-mono"
            dir="ltr"
            readOnly
            autoComplete="off"
            spellCheck={false}
            value={accountId}
            onFocus={(event) => event.currentTarget.select()}
            onClick={(event) => event.currentTarget.select()}
          />
        </>
      ) : null}
    </NativeDisclosure>
  );
  if (!onCheck) return disclosure;
  return (
    <div className="min-w-0 space-y-2">
      {check !== 'checking' ? disclosure : null}
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <span role="status" className="text-sm text-muted-foreground">
          {check === 'checking'
            ? m.realm_membership_loading()
            : check === 'unavailable'
              ? m.realm_membership_unavailable()
              : m.realm_members_nonmember()}
        </span>
        <Button
          type="button"
          variant="outline"
          className={membershipActionClass}
          disabled={check === 'checking'}
          onClick={() => void checkMembership()}
        >
          {m.realm_membership_retry()}
        </Button>
      </div>
    </div>
  );
}

export function RealmJoinedAction({ disabled, onLeave }: { disabled: boolean; onLeave: () => void }) {
  return (
    <Menu
      title={m.realm_joined()}
      entries={[{ type: 'item', label: m.realm_leave(), onSelect: onLeave }]}
      trigger={
        <Button type="button" variant="outline" disabled={disabled} className="ui-control">
          {m.realm_joined()}
          <ChevronDown aria-hidden className="size-4 shrink-0" />
        </Button>
      }
    />
  );
}

/** Realm standing has no shadcn equivalent; compose its Badge and Button controls. */
export function RealmParticipationView({
  state,
  visibility,
  busy = false,
  ready = true,
  refresh = null,
  problem = null,
  retryJoin,
  onChange,
  onRetry,
  memberLabel,
  admittedAction,
  admissionAccount,
  leaveRecovery = false,
  summaryRef,
  compact = false,
}: {
  state: MemberState | 'loading' | 'unavailable';
  visibility: RealmHome['visibility'] | 'unknown';
  busy?: boolean;
  ready?: boolean;
  refresh?: MembershipRefreshState;
  problem?: MembershipProblem;
  retryJoin?: { retry: () => void; discard: () => void } | undefined;
  onChange: (action: 'join' | 'leave') => void;
  onRetry: () => void;
  memberLabel?: string | undefined;
  admittedAction?: 'join' | 'leave' | 'sign-in' | null | undefined;
  admissionAccount?: ReactNode;
  leaveRecovery?: boolean;
  summaryRef?: Ref<HTMLElement>;
  compact?: boolean;
}) {
  const headingId = useId();
  const pending = state === 'pending';
  return (
    <section
      ref={summaryRef}
      tabIndex={-1}
      className="min-w-0"
      aria-label={compact ? m.realm_membership_label() : undefined}
      aria-labelledby={compact ? undefined : headingId}
      data-slot="realm-membership"
      data-member-state={state}
      aria-busy={busy || refresh === 'checking'}
    >
      <ContentItemFrame
        as="div"
        className={
          compact ? 'min-w-0 space-y-2 text-start' : 'min-w-0 space-y-4 p-4 text-start [overflow-wrap:anywhere]'
        }
      >
        {compact ? null : (
          <ContentItemHeading id={headingId} className="text-lg leading-snug font-semibold sm:text-xl">
            {m.realm_membership_label()}
          </ContentItemHeading>
        )}
        <div data-content-item-slot="state" className="min-w-0 space-y-2 empty:hidden">
          {pending ? (
            <Badge variant="secondary" className="h-auto min-h-5 max-w-full whitespace-normal text-start">
              {m.realm_state_pending()}
            </Badge>
          ) : null}
          {state === 'loading' ? (
            <p role="status" className="text-sm leading-relaxed text-muted-foreground">
              {m.realm_membership_loading()}
            </p>
          ) : null}
          {pending ? (
            <p role="status" className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              {refresh === 'checking'
                ? problem
                  ? m.realm_membership_loading()
                  : m.realm_membership_checking()
                : problem
                  ? m.realm_membership_current_pending()
                  : refresh === 'unavailable'
                    ? m.realm_membership_pending_unavailable()
                    : m.realm_membership_still_pending()}
            </p>
          ) : null}
          {state === 'unavailable' ? (
            <p role="status" className="text-sm leading-relaxed text-muted-foreground">
              {m.realm_membership_unavailable()}
            </p>
          ) : null}
          {problem?.outcome === 'closed' && refresh === 'unavailable' && state !== 'unavailable' ? (
            <p role="status" className="text-sm leading-relaxed text-muted-foreground">
              {m.realm_membership_unavailable()}
            </p>
          ) : null}
          {state === 'banned' && !problem ? (
            <p role="status" className="max-w-prose leading-relaxed">
              {m.realm_banned()}
            </p>
          ) : null}
          {problem && refresh !== 'checking' ? (
            <p role="alert" className="max-w-prose text-sm leading-relaxed text-destructive">
              {retryJoin
                ? m.realm_membership_command_uncertain()
                : problem.outcome === 'closed'
                  ? m.realm_change_closed()
                  : m.realm_change_failed()}
            </p>
          ) : null}
        </div>
        <ListRowControl
          data-content-item-slot="actions"
          className="flex min-w-0 flex-wrap items-center gap-3 empty:hidden"
        >
          {compact &&
          state === 'member' &&
          !problem &&
          !leaveRecovery &&
          (admittedAction === undefined || admittedAction === 'leave') ? (
            <RealmJoinedAction disabled={!ready || busy} onLeave={() => onChange('leave')} />
          ) : state === 'member' && !problem ? (
            <>
              <Badge className="h-auto min-h-5 max-w-full whitespace-normal text-start">
                {memberLabel ?? (compact ? m.realm_joined() : m.realm_state_member())}
              </Badge>
              {!leaveRecovery && (admittedAction === undefined || admittedAction === 'leave') ? (
                <Button
                  key="leave"
                  type="button"
                  variant="outline"
                  className={membershipActionClass}
                  disabled={!ready || busy}
                  onClick={() => onChange('leave')}
                >
                  {m.realm_leave()}
                </Button>
              ) : null}
            </>
          ) : null}
          {state === 'none' &&
          !leaveRecovery &&
          !problem &&
          (visibility === 'public' || (visibility === 'unknown' && admittedAction === 'join')) &&
          (admittedAction === undefined || admittedAction === 'join') ? (
            <Button
              key="join"
              type="button"
              className={compact ? 'ui-control' : membershipActionClass}
              disabled={!ready || busy}
              onClick={() => onChange('join')}
            >
              {m.realm_join()}
            </Button>
          ) : null}
          {retryJoin ? (
            <>
              <Button
                type="button"
                disabled={!ready || busy}
                className={membershipActionClass}
                onClick={retryJoin.retry}
              >
                {m.realm_membership_command_retry()}
              </Button>
              <Button
                type="button"
                disabled={busy}
                variant="outline"
                className={membershipActionClass}
                onClick={retryJoin.discard}
              >
                {m.realm_membership_command_discard()}
              </Button>
            </>
          ) : !leaveRecovery && (problem || state === 'unavailable' || (pending && refresh !== 'checking')) ? (
            <Button
              key="retry"
              type="button"
              variant="outline"
              className={membershipActionClass}
              disabled={busy || refresh === 'checking' || (problem?.outcome === 'closed' && !ready)}
              onClick={onRetry}
            >
              {m.realm_membership_retry()}
            </Button>
          ) : null}
        </ListRowControl>
        {visibility === 'protected' ? (
          <p
            data-content-item-slot="explanation"
            data-visibility="protected"
            className="max-w-prose text-sm leading-relaxed text-muted-foreground"
          >
            {state === 'member' && !problem ? m.realm_protected_note() : m.realm_protected_admission()}
          </p>
        ) : null}
        {visibility === 'protected' && state === 'none' && !problem && !leaveRecovery && !refresh && !busy
          ? admissionAccount
          : null}
      </ContentItemFrame>
    </section>
  );
}
