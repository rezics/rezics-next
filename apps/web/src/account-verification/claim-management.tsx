import { useEffect, useRef, useState } from 'react';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import { useSession } from '../session/query';
import { personalRead } from '../kernel/query';
import { ResourceIdentifier } from '../resource-identifier';
import { claimDescription, ViewerVerification } from '../settings/verification';
import { createBrowserSettingsAmbient, SettingsAmbientProvider } from '../settings/adapters/ambient-view';
import { changeClaim, readClaimInventory, type ClaimChange } from './actions';
import { verificationCommandTimeout, withVerificationDeadline } from './deadline';
import type { AgentClaim } from './claims';

type Props = { accountId: string; viewerId: string; operations: string[] };
export function ClaimApplication({
  accountId,
  viewerId,
  selfVerified,
  initialSubject,
  requestPenName,
  onClose,
}: Omit<Props, 'operations'> & {
  selfVerified: boolean;
  initialSubject?: string | undefined;
  requestPenName: boolean;
  onClose: () => void;
}) {
  const [ambient] = useState(createBrowserSettingsAmbient);
  const { subject, csrfToken } = useSession();
  const [draft, setDraft] = useState({ dirty: false, pending: false });
  const { requestDiscard } = useAuthoringDeparture(
    draft.dirty,
    draft.pending,
    `${draft.dirty}:${draft.pending}`,
    onClose,
  );
  if (subject !== viewerId) return null;
  return (
    <SettingsAmbientProvider ambient={ambient}>
      <Button className="ui-control" variant="outline" onClick={() => (draft.dirty ? requestDiscard() : onClose())}>
        {m.av_status_title()}
      </Button>
      <ViewerVerification
        accountId={accountId}
        viewerId={viewerId}
        csrfToken={csrfToken}
        initialSubject={initialSubject}
        requestPenName={requestPenName}
        selfVerified={selfVerified}
        onDraft={setDraft}
      />
    </SettingsAmbientProvider>
  );
}

type Choice = { row: AgentClaim; action: 'visibility' | 'release' | 'revoke' } | { action: 'create' };
const caption = (choice: Choice) =>
  choice.action === 'create'
    ? m.agentclaim_add()
    : choice.action === 'revoke'
      ? m.av_revoke()
      : choice.action === 'release'
        ? m.agentclaim_release()
        : choice.row.visibility === 'private'
          ? m.agentclaim_publish()
          : m.agentclaim_hide();
const consequence = (choice: Choice) =>
  choice.action === 'create'
    ? m.agentclaim_create_help()
    : choice.action === 'visibility'
      ? choice.row.visibility === 'private'
        ? m.agentclaim_publish_help()
        : m.agentclaim_hide_help()
      : m.agentclaim_release_help();
function permits(row: AgentClaim, operation: string) {
  return row.viewerActions.some((action) => action.operations.includes(operation));
}

export function ClaimManagement({
  accountId,
  viewerId,
  operations,
  review,
  onEditing,
}: Props & { review: boolean; onEditing: (value: boolean) => void }) {
  const { subject, csrfToken } = useSession();
  const [cursor, setCursor] = useState<string>();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    onEditing(!!choice);
    return () => onEditing(false);
  }, [choice, onEditing]);
  const [command, setCommand] = useState<{ key: string; change: ClaimChange } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'accepted' | 'uncertain' | 'denied' | 'conflict'>('idle');
  useAuthoringDeparture(!!command || !!text, !!command, command?.key ?? String(!!text));
  const locked = useRef(false);
  const origin = useRef<HTMLButtonElement | null>(null);
  const summary = useRef<HTMLHeadingElement | null>(null);
  const editor = useRef<HTMLFormElement | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => summary.current?.focus(), []);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (choice) editor.current?.querySelector<HTMLElement>('input,textarea,button')?.focus();
  }, [choice]);
  const query = useQuery({
    ...personalRead,
    queryKey: ['agent-claims', viewerId, accountId, review, getLocale(), cursor ?? null],
    queryFn: ({ signal }) =>
      readClaimInventory({ data: { viewerId, accountId, review, ...(cursor ? { cursor } : {}) }, signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    enabled: personalRead.enabled && subject === viewerId,
  });
  const page = query.isError ? undefined : query.data;
  if (subject !== viewerId) return null;
  if (page === null) return <p role="alert">{m.av_denied()}</p>;
  const editable = !!csrfToken && !query.isFetching && !command && state !== 'busy';
  function choose(next: Choice, trigger: HTMLButtonElement) {
    origin.current = trigger;
    setChoice(next);
    setText('');
    setState('idle');
  }
  function cancel() {
    if (locked.current || command) return;
    setChoice(null);
    setText('');
    setState('idle');
    requestAnimationFrame(() => (origin.current?.isConnected ? origin.current.focus() : summary.current?.focus()));
  }
  function move(next?: string) {
    setCursor(next);
    summary.current?.focus();
  }
  async function submit() {
    if (!choice || !csrfToken || locked.current || subject !== viewerId || (!command && !editable)) return;
    const change: ClaimChange =
      choice.action === 'create'
        ? { action: 'create', name: text.trim() }
        : choice.action === 'visibility'
          ? {
              action: 'visibility',
              claimId: choice.row.id,
              expectedRevision: choice.row.visibilityRevision,
              visibility: choice.row.visibility === 'private' ? 'public' : 'private',
            }
          : choice.action === 'revoke'
            ? { action: 'revoke', claimId: choice.row.id, reason: text.trim() }
            : { action: 'release', claimId: choice.row.id };
    const input = command ?? { key: crypto.randomUUID(), change };
    locked.current = true;
    setState('busy');
    setCommand(input);
    const controller = new AbortController();
    active.current = controller;
    const answer = await withVerificationDeadline(
      (signal) =>
        changeClaim({ data: { ...input, accountId, viewerId }, signal, headers: { 'X-CSRF-Token': csrfToken } }),
      controller.signal,
      verificationCommandTimeout,
    ).catch(() => 'uncertain' as const);
    if (controller.signal.aborted) return;
    locked.current = false;
    setState(answer);
    if (answer === 'uncertain') return;
    setCommand(null);
    if (answer === 'accepted' || answer === 'conflict') {
      setChoice(null);
      setText('');
      if (cursor && change.action === 'create') move();
      else void query.refetch();
      summary.current?.focus();
    }
  }
  const name = choice?.action === 'create';
  const reason = choice?.action === 'revoke';
  const limit = name ? 80 : 500;
  const valid = (!name && !reason) || (!!text.trim() && Array.from(text.trim()).length <= limit);
  const form = choice && (
    <form
      ref={editor}
      className="grid max-w-prose gap-3 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancel();
      }}
    >
      {choice.action !== 'create' && (
        <div>
          <p className="font-medium">
            <bdi>{choice.row.label ?? m.av_subject_unavailable()}</bdi> ·{' '}
            <ResourceIdentifier value={choice.row.subjectId} peers={page?.claims.map((item) => item.subjectId)} />
          </p>
          <p className="text-sm text-muted-foreground">{claimDescription(choice.row)}</p>
        </div>
      )}
      {name && (
        <Field>
          <FieldLabel htmlFor="pen-name">{m.agentclaim_pen()}</FieldLabel>
          <Input
            id="pen-name"
            value={text}
            disabled={!!command}
            required
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
      )}
      {reason && (
        <Field>
          <FieldLabel htmlFor="revoke-reason">{m.av_reason()}</FieldLabel>
          <Textarea
            id="revoke-reason"
            value={text}
            disabled={!!command}
            required
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
      )}
      {(name || reason) && (
        <p className="text-sm text-muted-foreground">
          {Array.from(text.trim()).length} / {limit}
        </p>
      )}
      <p className="text-sm">{consequence(choice)}</p>
      {state === 'uncertain' && <p role="alert">{m.av_uncertain()}</p>}
      {state === 'denied' && <p role="alert">{m.av_denied()}</p>}
      <div className="flex flex-wrap gap-2">
        {!command && (
          <Button className="ui-control" type="button" variant="outline" onClick={cancel}>
            {m.av_cancel()}
          </Button>
        )}
        <Button
          className="ui-control"
          type="submit"
          disabled={!valid || !csrfToken || state === 'busy' || (!command && !editable)}
        >
          {command ? m.av_resume({ action: caption(choice) }) : caption(choice)}
        </Button>
      </div>
    </form>
  );
  const editingId = choice && choice.action !== 'create' ? choice.row.id : null;
  return (
    <section className="min-w-0 border-t pt-4" aria-labelledby="agent-claims-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium" ref={summary} tabIndex={-1} id="agent-claims-title">
          {m.agentclaim_links()}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button
            className="ui-control"
            variant="ghost"
            disabled={query.isFetching || !!choice}
            onClick={() => {
              setState('idle');
              void query.refetch();
            }}
          >
            {m.av_refresh()}
          </Button>
          {!review && accountId === viewerId && operations.includes('account.create_pen_name') && (
            <Button
              className="ui-control"
              variant="outline"
              disabled={!editable || !!choice}
              onClick={(event) => choose({ action: 'create' }, event.currentTarget)}
            >
              {m.agentclaim_add()}
            </Button>
          )}
        </div>
      </div>
      {state === 'accepted' && <p role="status">{m.agentclaim_saved()}</p>}
      {state === 'conflict' && (
        <p role="alert" className="my-3 text-sm font-medium">
          {m.agentclaim_conflict()}
        </p>
      )}
      {(name || (editingId && !page?.claims.some((row) => row.id === editingId))) && form}
      {query.isError ? (
        <p role="alert">
          {m.av_unavailable()}{' '}
          <Button className="ui-control" variant="outline" onClick={() => void query.refetch()}>
            {m.settings_retry()}
          </Button>
        </p>
      ) : !page ? (
        <p role="status">{m.av_loading()}</p>
      ) : !page.claims.length && !choice ? (
        <p className="mt-2 text-sm text-muted-foreground">{m.agentclaim_empty()}</p>
      ) : (
        <ul className="divide-y">
          {page.claims.map((row) => {
            const label = row.label ?? m.av_subject_unavailable();
            const actions: Choice[] = [];
            if (!review && permits(row, 'account.set_agent_claim_visibility'))
              actions.push({ action: 'visibility', row });
            if (!review && permits(row, 'account.release_agent_claim')) actions.push({ action: 'release', row });
            if (review && permits(row, 'account.revoke_agent_claim')) actions.push({ action: 'revoke', row });
            return (
              <li key={row.id} className="py-3">
                <div
                  className={
                    editingId === row.id ? 'hidden' : 'grid gap-x-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center'
                  }
                >
                  <div className="min-w-0">
                    <a
                      className="ui-control inline-flex items-center font-medium underline underline-offset-4"
                      href={subjectHref({ id: row.subjectId, label }, getLocale()).href}
                    >
                      <bdi>{label}</bdi>
                    </a>
                    <span className="ms-2 text-sm">
                      <ResourceIdentifier value={row.subjectId} peers={page.claims.map((item) => item.subjectId)} />
                    </span>
                    <p className="text-sm text-muted-foreground">
                      {claimDescription(row)}
                      {row.origin === 'reviewed' && ' · ' + m.agentclaim_reviewed()}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {actions.map((action) => (
                      <Button
                        key={action.action}
                        className="ui-control"
                        variant="ghost"
                        disabled={!editable || !!choice}
                        onClick={(event) => choose(action, event.currentTarget)}
                      >
                        {caption(action)}
                      </Button>
                    ))}
                  </div>
                </div>
                {editingId === row.id && form}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex gap-2">
        {cursor && (
          <Button variant="ghost" className="ui-control" disabled={!!choice} onClick={() => move()}>
            {m.av_first_page()}
          </Button>
        )}
        {page?.next && (
          <Button
            variant="outline"
            className="ui-control"
            disabled={!!choice || query.isFetching}
            onClick={() => move(page.next!)}
          >
            {m.av_next_page()}
          </Button>
        )}
      </div>
    </section>
  );
}
