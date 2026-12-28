import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { reportReviewDepartureMessages, reportReviewNavigationContext } from './reports-bulk-controls';
import { useRef, useState } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { AccountPicker, type AccountChoice } from '../accounts/account-picker';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { ReportTime } from '../report/submission';
import { csrfHeaders } from '../session/browser-state';
import type { PrivateReaderOrigin } from './private-reader-origin';
import { updateTriage, type TriageChange } from './triage-action';
import { caseId, type Triage, type TriageCase } from './triage-model';

export function Assignment({
  state,
  viewer,
  peers = [],
  summary = false,
  offered,
}: {
  state?: Triage | undefined;
  viewer?: string | undefined;
  peers?: readonly string[];
  summary?: boolean;
  offered?: AccountChoice | null;
}) {
  const { assigneeId, offeredTo } = state ?? {};
  const compared = [...peers, assigneeId, offeredTo, viewer].filter((id): id is string => !!id);
  const reference = (id: string) =>
    summary ? (
      <code dir="ltr" title={id} className="text-xs">
        {shortenIdentifier(id, compared)}
      </code>
    ) : (
      <ResourceIdentifier value={id} peers={compared} />
    );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm wrap-anywhere">
      {state?.urgent && <Badge variant="destructive">{m.staff_triage_urgent()}</Badge>}
      {offeredTo && offeredTo === viewer && (
        <Badge variant="secondary" className="h-auto whitespace-normal wrap-anywhere">
          {m.staff_triage_incoming()}
        </Badge>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-1 text-muted-foreground">
        {!assigneeId ? (
          m.staff_triage_unassigned()
        ) : assigneeId === viewer ? (
          m.staff_triage_assigned_me()
        ) : (
          <>
            {m.staff_triage_owner()} {reference(assigneeId)}
          </>
        )}
      </div>
      {offeredTo && offeredTo !== viewer && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-1">
          {m.staff_triage_offered()}{' '}
          {offered?.id === offeredTo && offered.handle ? <bdi>@{offered.handle}</bdi> : reference(offeredTo)}
        </div>
      )}
    </div>
  );
}

type Command = { key: string; change: TriageChange };
type Status = 'ready' | 'busy' | 'conflict' | 'denied' | 'uncertain' | 'unavailable' | 'saved';

export function TriagePanel({
  report,
  origin,
  canWrite,
  isCurrent,
}: {
  report: TriageCase & { id: string };
  origin: PrivateReaderOrigin;
  canWrite: boolean;
  isCurrent: () => boolean;
}) {
  const [observation, setObservation] = useState<{ record: TriageCase; canWrite: boolean } | null>(null);
  const [status, setStatus] = useState<Status>('ready');
  const [recipientChoice, setRecipientChoice] = useState<AccountChoice | null>(null);
  const [offered, setOffered] = useState<AccountChoice | null>(null);
  const recipient = recipientChoice?.id ?? '';
  const [recipientDraft, setRecipientDraft] = useState('');
  const [note, setNote] = useState('');
  const retry = useRef<Command | null>(null);
  const sending = useRef(false);
  const record = observation?.record ?? report;
  const state = record.triage;
  const peers = [
    origin.subject,
    state?.assigneeId,
    state?.offeredTo,
    ...(record.notes ?? []).map((entry) => entry.actorId),
  ].filter((id): id is string => !!id);
  const revision = state?.revision ?? 0;
  const mine = state?.assigneeId === origin.subject;
  const incoming = state?.offeredTo === origin.subject;
  const writable = canWrite && (observation?.canWrite ?? true);
  const disabled = status !== 'ready' && status !== 'saved';

  const pending = status === 'busy' || status === 'uncertain';
  useAuthoringDeparture(
    pending || !!note.trim() || !!recipient || !!recipientDraft.trim(),
    pending,
    JSON.stringify([report.id, status, note, recipient, recipientDraft]),
    undefined,
    undefined,
    undefined,
    reportReviewDepartureMessages(),
    reportReviewNavigationContext,
  );

  async function send(command?: Command) {
    if (!isCurrent() || sending.current || (command && !writable)) return;
    sending.current = true;
    retry.current = command ?? null;
    setStatus('busy');
    try {
      const result = await updateTriage({
        headers: csrfHeaders(),
        data: { reportId: report.id, origin, ...(command ? { command } : {}) },
      });
      if (!isCurrent()) return;
      if (result.state !== 'current') {
        setStatus(result.state);
        return;
      }
      retry.current = null;
      setObservation(result);
      if (command?.change.action === 'note') setNote('');
      const confirmed = result.record.triage?.offeredTo;
      setOffered((previous) =>
        confirmed && confirmed === recipientChoice?.id ? recipientChoice : previous?.id === confirmed ? previous : null,
      );
      if (result.record.triage?.assigneeId !== origin.subject || result.record.triage?.offeredTo || !result.canWrite) {
        setRecipientChoice(null);
        setRecipientDraft('');
      }
      setStatus(command ? 'saved' : 'ready');
    } catch {
      if (isCurrent()) setStatus(command ? 'uncertain' : 'unavailable');
    } finally {
      sending.current = false;
    }
  }
  const change = (action: TriageChange) => {
    if (!disabled) void send({ change: action, key: crypto.randomUUID() });
  };
  if (status === 'denied') return <p role="alert">{m.moderation_queue_read_denied()}</p>;
  return (
    <section className="min-w-0 space-y-3 border-y py-4 text-sm wrap-anywhere">
      <h2 className="font-semibold">{m.staff_triage_team()}</h2>
      <Assignment state={state} viewer={origin.subject} peers={peers} offered={offered} />
      {writable ? (
        <fieldset disabled={disabled} className="flex min-w-0 flex-wrap items-center gap-2">
          {!state?.assigneeId || incoming ? (
            <Button className="ui-control" onClick={() => change({ action: 'claim', revision })}>
              {incoming ? m.staff_triage_accept() : m.staff_triage_claim()}
            </Button>
          ) : null}
          <Button
            className="ui-control"
            variant="outline"
            onClick={() => change({ action: 'priority', urgent: !state?.urgent, revision })}
          >
            {state?.urgent ? m.staff_triage_normal() : m.staff_triage_mark()}
          </Button>
          {mine ? (
            <>
              <Button className="ui-control" variant="outline" onClick={() => change({ action: 'release', revision })}>
                {m.staff_triage_release()}
              </Button>
              {state?.offeredTo ? (
                <Button className="ui-control" variant="outline" onClick={() => change({ action: 'cancel', revision })}>
                  {m.staff_triage_cancel()}
                </Button>
              ) : (
                <form
                  className="flex w-full flex-wrap items-end gap-2"
                  onInput={(event) => {
                    if (event.target instanceof HTMLInputElement) setRecipientDraft(event.target.value);
                  }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (
                      caseId.test(recipient) &&
                      recipient !== origin.subject &&
                      new FormData(event.currentTarget).get('recipient') === recipient
                    )
                      change({ action: 'offer', accountId: recipient, revision });
                  }}
                >
                  <div className="min-w-0 flex-1 basis-64">
                    <AccountPicker
                      viewer={origin.subject}
                      name="recipient"
                      required
                      label={m.staff_triage_recipient()}
                      disabled={disabled}
                      exclude={[origin.subject]}
                      onChange={(account) => {
                        setRecipientChoice(account);
                        setRecipientDraft('');
                      }}
                    />
                  </div>
                  <Button
                    type="submit"
                    className="ui-control"
                    variant="outline"
                    disabled={!caseId.test(recipient) || recipient === origin.subject}
                  >
                    {m.staff_triage_offer()}
                  </Button>
                </form>
              )}
            </>
          ) : null}
        </fieldset>
      ) : null}
      {record.notes?.length ? (
        <ol className="space-y-3 border-s-2 ps-3">
          {record.notes.map((entry) => (
            <li key={entry.revision}>
              <p className="whitespace-pre-wrap">{entry.text}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {entry.actorId === origin.subject ? (
                  m.shell_you()
                ) : (
                  <ResourceIdentifier value={entry.actorId} peers={peers} />
                )}{' '}
                <ReportTime instant={entry.writtenAt} />
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {writable ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim()) change({ action: 'note', text: note.trim(), revision });
          }}
        >
          <Field className="min-w-0 flex-1 basis-64">
            <FieldLabel htmlFor={`note-${report.id}`}>{m.staff_triage_note()}</FieldLabel>
            <Textarea
              id={`note-${report.id}`}
              rows={2}
              maxLength={1000}
              disabled={disabled}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <Button type="submit" className="ui-control" variant="outline" disabled={disabled || !note.trim()}>
            {m.staff_triage_add_note()}
          </Button>
        </form>
      ) : null}
      {status === 'busy' || status === 'saved' ? (
        <p role="status">{status === 'busy' ? m.moderation_queue_pending() : m.staff_triage_saved()}</p>
      ) : null}
      {status === 'uncertain' || status === 'unavailable' || status === 'conflict' ? (
        <div role="alert" className="space-y-2">
          <p>
            {status === 'uncertain'
              ? m.moderation_queue_uncertain()
              : status === 'conflict'
                ? m.moderation_queue_conflict()
                : m.moderation_queue_error()}
          </p>
          <Button
            className="ui-control"
            variant="outline"
            onClick={() => void send(status === 'uncertain' ? (retry.current ?? undefined) : undefined)}
          >
            {status === 'uncertain' ? m.moderation_queue_retry_action() : m.moderation_queue_refresh()}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
