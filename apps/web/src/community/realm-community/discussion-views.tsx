import type { DiscussionView, DiscussionViewChange } from '@rezics/client';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Bookmark, Bell, BellOff } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { browserObservation, readerSessionSource } from '../../reader/lifetime';
import { notificationPreferenceHref } from '../../settings/notification-target';
import { useWatchChoiceAdmission } from '../../threads/board-watch/choice-admission';
import { realmHomePath } from '../realm-destination';
import { validPolicyText } from './discussion-policy-schema';
import {
  changeDiscussionView,
  readDiscussionViews,
  type ViewCommand,
  type ViewReceipt,
} from './discussion-view-transport';
import { managedHref } from './managed-address';

type Scope = {
  realmId: string;
  policyRevision: number;
  path: string;
  selection: DiscussionView['selection'];
  summary: ReactNode;
  submit(href: string, document: Document): void;
};
type Props = { accountId: string; current(): boolean; scope?: Scope };
type Editor = { action: 'remove' | 'replace'; view: DiscussionView };
const action = 'ui-control-sm text-start';

function receiptMessage(receipt: ViewReceipt, row?: DiscussionView) {
  if (receipt.action === 'remove') return row ? m.rcv_conflict() : m.rcv_removed();
  if (row?.revision !== receipt.revision || row.subscribed !== (receipt.action === 'subscribe'))
    return m.rcv_conflict();
  if (receipt.action === 'save') return m.rcv_saved();
  return row.subscribed ? m.rcv_started() : m.rcv_stopped();
}

/** The same private inventory is available from Settings even after a Realm visit ends. */
export function DiscussionViews(props: Props) {
  const client = useQueryClient();
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const session = readerSessionSource(client).read();
  if (
    reader.state !== 'signed-in' ||
    reader.observation.subject !== props.accountId ||
    session?.state !== 'signed-in' ||
    session.subject !== props.accountId ||
    !props.current()
  )
    return null;
  return (
    <ViewDialog
      {...props}
      key={reader.observation.id}
      csrfToken={session.csrfToken}
      current={() => readers.getSnapshot() === reader && props.current()}
    />
  );
}

function ViewDialog({ accountId, current, scope, csrfToken }: Props & { csrfToken: string | null }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useId();
  const router = useRouter({ warn: false });
  const [open, setOpen] = useState(false);
  const [views, setViews] = useState<DiscussionView[]>([]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'denied' | 'failed' | 'sending' | 'unknown'>('loading');
  const [message, report] = useState('');
  const [pending, setPending] = useState<ViewCommand | null>(null);
  const [editor, edit] = useState<Editor | null>(null);
  const [name, setName] = useState('');
  const [admitted, setAdmitted] = useState(false);
  useWatchChoiceAdmission(accountId, setAdmitted);
  const request = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const status = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const resume = useRef<Editor | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (!open) return;
    if (phase === 'unknown' || (phase === 'ready' && message)) status.current?.focus();
    else if (editor?.action === 'remove') cancel.current?.focus();
    else if (editor) input.current?.focus();
    else if (resume.current) {
      const { view, action } = resume.current;
      resume.current = null;
      list.current?.querySelector<HTMLButtonElement>(`[data-view-command="${view.viewId}-${action}"]`)?.focus();
    }
  }, [open, editor, phase, message]);

  function reset(next: Editor | null = null) {
    edit(next);
    setName(next?.view.name ?? '');
    report('');
  }

  function cancelEdit() {
    resume.current = editor;
    reset();
  }

  async function reload(feedback?: ViewReceipt | 'conflict' | 'denied') {
    if (!current() || sending.current) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPhase('loading');
    setViews([]);
    reset();
    resume.current = null;
    setPending(null);
    const result = await readDiscussionViews({ data: { accountId }, signal: controller.signal }).catch(() => null);
    if (!current() || controller.signal.aborted) return;
    if (result?.kind === 'ready') {
      const rows = result.page.views;
      if (typeof feedback === 'object') {
        // A receipt confirms a past command. Show what survived the fresh account read first.
        const target = rows.find((row) => row.viewId === feedback.viewId);
        report(receiptMessage(feedback, target));
        setViews(target ? [target, ...rows.filter((row) => row !== target)] : rows);
      } else {
        if (feedback) report(feedback === 'conflict' ? m.rcv_conflict() : m.rcv_denied());
        setViews(rows);
      }
    }
    setPhase(result?.kind === 'ready' ? 'ready' : result?.kind === 'denied' ? 'denied' : 'failed');
  }

  async function send(data: ViewCommand) {
    if (sending.current || request.current?.signal.aborted || !current() || !csrfToken || csrfToken !== data.csrfToken)
      return;
    sending.current = true;
    setPhase('sending');
    setPending(data);
    report('');
    const result = await changeDiscussionView({ data, headers: { 'X-CSRF-Token': csrfToken } }).catch(
      () => 'unknown' as const,
    );
    sending.current = false;
    if (!current() || request.current?.signal.aborted) return;
    if (result === 'unknown') {
      setPhase('unknown');
      return;
    }
    await reload(result);
  }

  function change(change: DiscussionViewChange) {
    if (!csrfToken || phase !== 'ready') return;
    void send({ accountId, change, key: crypto.randomUUID(), csrfToken });
  }

  const rows = views.filter((view) => !scope || view.realmId === scope.realmId);
  const value = name.trim().normalize('NFC');
  const duplicate = views.some((row) => row.viewId !== editor?.view.viewId && row.name === value);
  const valid = validPolicyText(value, 80);
  const invalid = !!name && !valid;
  const canOpen = !!scope || admitted;
  function renderForm(scope: Scope) {
    return (
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid || duplicate) return;
          change({
            action: 'save',
            name: value,
            realmId: scope.realmId,
            policyRevision: scope.policyRevision,
            selection: scope.selection,
            expectedRevision: editor?.view.revision ?? 0,
            ...(editor ? { viewId: editor.view.viewId } : {}),
          });
        }}
      >
        {editor ? <p>{m.rcv_replace({ name: editor.view.name })}</p> : null}
        {scope.summary}
        <Label htmlFor={dialog + '-name'}>{m.rcv_name()}</Label>
        <div className="flex min-w-0 flex-wrap gap-2">
          <Input
            id={dialog + '-name'}
            ref={input}
            autoComplete="off"
            dir="auto"
            value={name}
            className={editor ? 'min-w-0 basis-full' : 'min-w-0 flex-1 basis-40'}
            aria-invalid={invalid || duplicate}
            aria-describedby={invalid || duplicate ? dialog + '-problem' : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" className="ui-control" disabled={!valid || duplicate}>
            {editor ? m.rcv_update() : m.rcv_save()}
          </Button>
          {editor ? (
            <Button type="button" variant="outline" className="ui-control" onClick={cancelEdit}>
              {m.action_cancel()}
            </Button>
          ) : null}
        </div>
        {invalid || duplicate ? (
          <p role="alert" id={dialog + '-problem'} className="text-destructive">
            {duplicate ? m.rcv_duplicate() : m.rcv_invalid()}
          </p>
        ) : null}
      </form>
    );
  }

  function visit(href: string, submit?: Scope['submit']) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (!current()) return event.preventDefault();
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      setOpen(false);
      if (submit) {
        event.preventDefault();
        submit(href, event.currentTarget.ownerDocument);
      } else if (router) {
        event.preventDefault();
        void router.navigate({ href });
      }
    };
  }

  const preferences = notificationPreferenceHref('discussion_view');
  function renderRow(row: DiscussionView) {
    const { name, selection, subscribed, viewId, revision: expectedRevision } = row;
    const href = managedHref(scope?.path ?? localizeHref(realmHomePath(row.realmId)), selection);
    return (
      <li key={viewId} className="space-y-1 py-2">
        {canOpen ? (
          <a
            href={href}
            className="inline-flex ui-control-sm max-w-full items-center font-semibold underline underline-offset-4"
            onClick={visit(href, scope?.submit)}
          >
            <bdi className="min-w-0">{name}</bdi>
          </a>
        ) : (
          <bdi className="block font-semibold">{name}</bdi>
        )}
        {canOpen && !row.supportsAlerts ? <p className="text-muted-foreground">{m.rcv_unsupported()}</p> : null}
        {csrfToken ? (
          <div role="group" aria-label={name} className="flex flex-wrap gap-1">
            {subscribed || (canOpen && row.supportsAlerts) ? (
              <Button
                type="button"
                variant="outline"
                className={action}
                onClick={() =>
                  change({
                    action: subscribed ? 'unsubscribe' : 'subscribe',
                    viewId,
                    expectedRevision,
                  })
                }
              >
                {subscribed ? <BellOff aria-hidden /> : <Bell aria-hidden />}
                {subscribed ? m.rcv_stop() : m.rcv_start()}
              </Button>
            ) : null}
            {scope ? (
              <Button
                type="button"
                variant="ghost"
                className={action}
                data-view-command={viewId + '-replace'}
                onClick={() => reset({ action: 'replace', view: row })}
              >
                {m.rcv_update()}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className={action}
              data-view-command={viewId + '-remove'}
              onClick={() => reset({ action: 'remove', view: row })}
            >
              {m.rcv_remove()}
            </Button>
          </div>
        ) : (
          <p>{subscribed ? m.rcv_started() : m.rcv_stopped()}</p>
        )}
      </li>
    );
  }

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant={scope ? 'ghost' : 'outline'}
        className={scope ? 'ui-control gap-2 px-0' : 'ui-control'}
        data-history-return-key="discussion-views"
        aria-haspopup="dialog"
        aria-controls={open ? dialog : undefined}
        aria-label={m.rcv_title()}
        title={m.rcv_title()}
        onClick={() => {
          if (!current()) return;
          setOpen(true);
          if (!pending) void reload();
        }}
      >
        <Bookmark aria-hidden className={scope ? 'size-4 @lg/discovery:hidden' : 'size-4'} />
        {m.rcv_title()}
      </Button>
      <ResponsiveDialog
        id={dialog}
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => (current() && trigger.current ? trigger.current : false)}
        title={m.rcv_title()}
        description={scope ? m.rcv_private() : canOpen ? m.rcv_settings() : m.rcv_lost()}
        closeLabel={m.rcm_close()}
      >
        <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
          {message ? (
            <div tabIndex={-1} ref={status} role="status">
              {message}
            </div>
          ) : null}
          {phase === 'loading' || phase === 'sending' ? (
            <p role="status">{m.realm_shelf_loading()}</p>
          ) : phase !== 'ready' ? (
            <div ref={status} tabIndex={-1} className="space-y-2">
              <p role="alert">
                {phase === 'unknown' ? m.rcv_unknown() : phase === 'denied' ? m.rcv_denied() : m.rcv_failed()}
              </p>
              <div className="flex flex-wrap gap-2">
                {pending && (canOpen || pending.change.action !== 'subscribe') ? (
                  <Button type="button" className={action} onClick={() => void send(pending)}>
                    {m.board_watch_retry_exact()}
                  </Button>
                ) : null}
                <Button type="button" variant="outline" className={action} onClick={() => void reload()}>
                  {m.board_watch_check_again()}
                </Button>
              </div>
            </div>
          ) : editor?.action === 'remove' ? (
            <>
              <p>{m.rcv_confirm({ name: editor.view.name })}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  className={action}
                  onClick={() =>
                    change({
                      action: 'remove',
                      viewId: editor.view.viewId,
                      expectedRevision: editor.view.revision,
                    })
                  }
                >
                  {m.rcv_remove()}
                </Button>
                <Button type="button" ref={cancel} variant="outline" className={action} onClick={cancelEdit}>
                  {m.action_cancel()}
                </Button>
              </div>
            </>
          ) : (
            <>
              {scope && csrfToken ? (
                views.length >= 20 && !editor ? (
                  <p>
                    {m.rcv_limit()}{' '}
                    <a className="underline" href={localizeHref('/settings#watches')}>
                      {m.settings_watches_heading()}
                    </a>
                  </p>
                ) : (
                  renderForm(scope)
                )
              ) : null}
              {!editor ? (
                <>
                  {!rows.length ? <p className="text-muted-foreground">{m.rcv_empty()}</p> : null}
                  {canOpen && rows.some((row) => row.supportsAlerts) ? (
                    <p className="text-muted-foreground">
                      {m.rcv_alerts()}{' '}
                      <a
                        className="text-foreground underline underline-offset-4"
                        href={preferences}
                        onClick={visit(preferences)}
                      >
                        {m.thread_watch_preferences()}
                      </a>
                    </p>
                  ) : null}
                  <ul ref={list} className="divide-y divide-border">
                    {rows.map(renderRow)}
                  </ul>
                </>
              ) : null}
            </>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
