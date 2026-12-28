import { Link } from '@tanstack/react-router';
import { ArrowRightIcon } from 'lucide-react';
import { followingKindLabel } from './following-kind-navigation/labels';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { assertHistoryCurrent, useHistoryAddress, useHistoryCurrentOrigin } from './activity/history-current-origin';
import { readMyProfileCollections } from './record-entries-server';
import { readFollowVisibility } from './follow-visibility-server';
import { changeSavedAudience } from './saved-record-actions';
import type { RecordAudience } from './record-audience';
import { FollowAudienceChoices } from './follow-audience-choices';
import { RecordVisibility } from './record-visibility';

const operations = ['follow.get', 'follow.audience', 'follow.list', 'account.collections'] as const;

/** A privacy review can also inspect a target without an existing follow. */
export function FollowVisibility({
  targetId,
  locale,
  allowPublic,
  showDirectory,
  close,
  remove,
  isCurrent,
  compactTitle,
}: {
  targetId: string;
  locale: Locale;
  allowPublic: boolean;
  showDirectory: boolean;
  close: () => void;
  isCurrent?: (() => boolean) | undefined;
  remove: ReactNode;
  compactTitle?: string;
}) {
  const address = useHistoryAddress(null, undefined, locale);
  const origin = useHistoryCurrentOrigin(JSON.stringify([address.key, targetId]), operations);
  const options = { locale };
  const [draft, setDraft] = useState<{ transactionId: string; audience: RecordAudience }>();
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<'failed' | 'saved'>();
  const flight = useRef(false);
  const retry = useRef<HTMLButtonElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const current = () => address.isCurrent() && origin.current(0) && isCurrent?.() !== false;
  useLayoutEffect(() => {
    if (outcome && !saving) (retry.current ?? dismiss.current)?.focus();
  }, [outcome, saving]);
  const read = useQuery(
    {
      queryKey: ['follow-visibility', origin.readKey(0), targetId],
      enabled: origin.allowed[0] === true && !!origin.subject && address.isCurrent(),
      queryFn: async ({ signal }) => {
        assertHistoryCurrent(current, signal);
        const result = await readFollowVisibility({ data: { subject: origin.subject!, targetId }, signal });
        assertHistoryCurrent(current, signal);
        return result;
      },
      gcTime: 0,
      staleTime: Infinity,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
    origin.client,
  );
  const observed = read.isSuccess && origin.allowed[0] ? read.data : null;
  const record = observed?.transactionId && (!compactTitle || observed.directory === 'subject') ? observed : null;
  const choice =
    record &&
    (draft?.transactionId === record.transactionId && (allowPublic || draft.audience === 'private')
      ? draft.audience
      : record.audience);
  const busy = saving || read.isFetching;
  // The reviewed edge supplies the audience. Only the follower's own profile can supply the switch.
  const checkProfile =
    !compactTitle && !busy && record?.audience === 'public' && !!origin.subject && origin.allowed[3] === true;
  const profile = useQuery(
    {
      queryKey: ['follow-profile', origin.readKey(0), origin.readKey(3), targetId, record?.transactionId],
      enabled: checkProfile,
      queryFn: async ({ signal }) => {
        const admitted = () => current() && origin.current(3);
        assertHistoryCurrent(admitted, signal);
        const collections = await readMyProfileCollections({ data: origin.subject!, signal });
        assertHistoryCurrent(admitted, signal);
        return collections;
      },
      gcTime: 0,
      retry: false,
    },
    origin.client,
  );
  const collections = checkProfile && profile.isSuccess && !profile.isFetching ? profile.data : null;
  const canEdit = origin.allowed[1] && !!origin.session.csrfToken;
  function visit(event: MouseEvent<HTMLAnchorElement>, operation: 2 | 3) {
    if (!current() || !origin.current(operation)) event.preventDefault();
    else if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) close();
  }
  async function save(selected = choice) {
    if (
      !record ||
      !selected ||
      selected === record.audience ||
      (selected === 'public' && !allowPublic) ||
      !origin.subject ||
      !canEdit ||
      busy ||
      flight.current ||
      !current()
    )
      return;
    const token = origin.credential(1);
    if (!token) return;
    flight.current = true;
    setSaving(true);
    setOutcome(undefined);
    try {
      await changeSavedAudience({
        headers: { 'x-csrf-token': token },
        data: {
          id: targetId,
          kind: 'following',
          transactionId: record.transactionId,
          audience: selected,
          idempotencyKey: crypto.randomUUID(),
          expectedReader: origin.subject,
          expectedCredential: token,
        },
      }).catch(() => false);
      if (!current()) return;
      void origin.client.invalidateQueries({ queryKey: ['saved-records'], refetchType: 'none' });
      // Even after a lost reply only the same follow episode can confirm this edit.
      const check = await read.refetch();
      if (!current()) return;
      setDraft(undefined);
      setOutcome(
        check.isSuccess &&
          check.data?.transactionId === record.transactionId &&
          (!compactTitle || check.data.directory === record.directory) &&
          check.data.audience === selected
          ? 'saved'
          : 'failed',
      );
    } finally {
      flight.current = false;
      setSaving(false);
    }
  }
  if (compactTitle && allowPublic && record)
    return (
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        {m.library_follow_visibility({}, options)}
        <RecordVisibility
          key={record.transactionId}
          id={targetId}
          title={compactTitle}
          detail={m.library_follow_visibility({}, options)}
          value={record.audience}
          disabled={busy || !canEdit}
          onSave={(value) => void save(value)}
        />
        {busy && <p role="status">{m.library_follow_pending({}, options)}</p>}
        {outcome === 'saved' && <p role="status">{m.settings_saved({}, options)}</p>}
        {outcome === 'failed' && <p role="alert">{m.favorites_action_failed({}, options)}</p>}
      </div>
    );
  if (compactTitle && observed?.transactionId === null && !busy && !outcome)
    return <p className="flex min-h-11 items-center text-muted-foreground">{m.reading_privacy_no_follow()}</p>;
  return (
    <>
      {busy ? (
        <p role="status">{saving ? m.library_follow_pending({}, options) : m.library_follow_loading({}, options)}</p>
      ) : record && choice ? (
        <>
          <FollowAudienceChoices
            value={choice}
            profileCollections={collections}
            locale={locale}
            disabled={!canEdit}
            allowPublic={allowPublic || record.audience === 'public'}
            select={(audience) => {
              setOutcome(undefined);
              setDraft({ transactionId: record.transactionId, audience });
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-3 empty:hidden">
            {showDirectory && record.directory && origin.allowed[2] && choice === record.audience && (
              <Link
                to="/library/following"
                search={{ kind: record.directory }}
                preload={false}
                className="ui-control inline-flex w-fit max-w-full items-center gap-2 text-sm text-primary hover:underline"
                onClick={(event) => visit(event, 2)}
              >
                {m.library_nav_following({}, options)} · {followingKindLabel(record.directory)}
                <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              </Link>
            )}
            {collections && choice === 'public' && origin.subject && (
              <Link
                to="/library/records"
                search={{ kind: 'following', accountId: origin.subject, audience: 'public' }}
                preload={false}
                className="ui-control inline-flex items-center text-sm text-primary underline underline-offset-4"
                onClick={(event) => visit(event, 3)}
              >
                {m.library_follow_visitor({}, options)}
              </Link>
            )}
          </div>
          {!canEdit && <p role="status">{m.library_follow_forbidden({}, options)}</p>}
          {outcome === 'saved' && (
            <p role="status">
              {m.settings_saved({}, options)} ·{' '}
              {record.audience === 'public'
                ? m.library_visibility_public({}, options)
                : m.library_visibility_private({}, options)}
            </p>
          )}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">
            {outcome === 'failed' ? m.favorites_action_failed({}, options) : m.library_follow_unavailable({}, options)}
          </p>
          {origin.allowed[0] && (
            <Button
              ref={retry}
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                setDraft(undefined);
                setOutcome(undefined);
                dismiss.current?.focus();
                void read.refetch();
              }}
            >
              {m.status_retry({}, options)}
            </Button>
          )}
        </div>
      )}
      {record && outcome === 'failed' && <p role="alert">{m.favorites_action_failed({}, options)}</p>}
      {!compactTitle && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!saving && remove}
          <Button ref={dismiss} className="ui-control" type="button" variant="ghost" onClick={close}>
            {draft && !saving ? m.action_cancel({}, options) : m.library_destination_close({}, options)}
          </Button>
          {canEdit && record && (
            <Button
              className="ui-control"
              type="button"
              disabled={busy || choice === record.audience}
              onClick={() => void save()}
            >
              {m.library_subject_save({}, options)}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
