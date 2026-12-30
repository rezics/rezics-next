import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, Cable, Hand, Pause, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { Reader } from './Reader';
import { Dialog } from './common';
import { ReviewSources } from './ReviewSources';
import { permissionFor } from '../agent/page';
import { nativeMessaging } from '../native';
import { errorText, type Workspace } from './library';

export type Task = {
  id: string;
  generation: number;
  number: number;
  expires: number;
  status: 'waiting' | 'active' | 'review' | 'paused' | 'saving' | 'stopped' | 'complete';
  tabId?: number;
  events: { at: number; text: string }[];
  preview?: string;
} & ({ kind: 'read'; origin: string; url?: string } | { kind: 'save_sources'; urls?: string[] });

type Action = 'share' | 'approve' | 'stop' | 'pause' | 'takeOver' | 'resume' | 'connect' | 'disconnect';
type Result = { ok: boolean; error?: string };

export function useTasks(details: boolean) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [waiting, setWaiting] = useState(0);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const token = ++generation.current;
    if (!details || document.hidden) setTasks([]);
    if (document.hidden) return;
    try {
      const response = await chrome.runtime.sendMessage({ method: 'tasks.list', details });
      if (token !== generation.current) return;
      if (!Array.isArray(response?.tasks)) throw new Error('Agent service unavailable.');
      setTasks(response.tasks);
      setWaiting(response.waiting);
      setConnected(response.connected === true);
      setError('');
    } catch (e) {
      if (token === generation.current) {
        setTasks([]);
        setWaiting(0);
        setConnected(false);
        setError(errorText(e));
      }
    }
  }, [details]);
  useEffect(() => {
    if (!nativeMessaging()) return;
    const onChange = (message: { method?: string }) => {
      if (message?.method === 'tasks.changed') void refresh();
    };
    // Chromium can reveal a tab before the worker sees it as active. Wait for
    // both signals so the count-only response cannot replace the review list.
    let frame = 0;
    const onActivation = () => {
      cancelAnimationFrame(frame);
      if (document.hidden) void refresh();
      else frame = requestAnimationFrame(() => void refresh());
    };
    chrome.runtime.onMessage.addListener(onChange);
    chrome.tabs.onActivated.addListener(onActivation);
    void refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', onActivation);
    return () => {
      ++generation.current;
      cancelAnimationFrame(frame);
      chrome.runtime.onMessage.removeListener(onChange);
      chrome.tabs.onActivated.removeListener(onActivation);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onActivation);
    };
  }, [refresh]);
  return { tasks, waiting, connected, error, refresh };
}

export function Agents({
  state,
  tabs,
  space,
  draft,
  source,
}: {
  state: ReturnType<typeof useTasks>;
  tabs: chrome.tabs.Tab[];
  space: Workspace;
  source?: chrome.tabs.Tab;
  draft?: string;
}) {
  const [queueFirst] = useState(() => draft === undefined && (state.waiting > 0 || state.connected));
  const reader = <Reader key={'reader-' + space.id} source={source} tabs={tabs} space={space} draft={draft} />;
  if (!nativeMessaging()) return reader;
  const queue = <TaskQueue key="tasks" state={state} />;
  return (
    <div className="mt-6 grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-2">
      {queueFirst ? [queue, reader] : [reader, queue]}
    </div>
  );
}

// One pending action per task. A site prompt must not lock another request,
// or let a late approval continue after leaving the review.
function useAction(refresh: () => Promise<void>) {
  const pending = useRef<AbortController | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  async function act(action: Action, task?: Task) {
    if (pending.current || document.hidden) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setFailure('');
    try {
      if ((action === 'approve' || action === 'resume') && task?.kind === 'read') {
        const origins = [permissionFor(task.origin)];
        if (!(await chrome.permissions.request({ origins })))
          throw new Error('Site access was declined. The task was not started.');
        if (controller.signal.aborted || document.hidden) return;
      }
      await send(action, task);
    } catch (e) {
      if (!controller.signal.aborted) setFailure(errorText(e));
    } finally {
      if (!controller.signal.aborted) {
        pending.current = undefined;
        setBusy(false);
        void refresh();
      }
    }
  }
  return { busy, failure, act };
}

async function send(action: Action, task?: Task) {
  const result: Result = await chrome.runtime.sendMessage({
    method: 'tasks.' + action,
    id: task?.id,
    generation: task?.generation,
  });
  if (!result?.ok) throw new Error(result?.error ?? 'Agent service did not confirm the request.');
}

const finished = (task: Task) => task.status === 'complete' || task.status === 'stopped';

function TaskQueue({ state }: { state: ReturnType<typeof useTasks> }) {
  const { tasks, connected, error, refresh } = state;
  const { busy, failure, act } = useAction(refresh);
  const pending = tasks.filter((task) => !finished(task));
  const outcomes = tasks.filter(finished).sort((a, b) => b.events.at(-1)!.at - a.events.at(-1)!.at);
  const focused = useRef<Pick<Task, 'number' | 'generation'> | null>(null);
  useEffect(() => {
    // An action or its dialog can disappear on a worker update. Return to the
    // same request, without stealing focus from a different decision.
    const last = focused.current;
    if (!last || document.hidden) return;
    const next = tasks.find((task) => task.number === last.number);
    if (!next || next.generation === last.generation) return;
    focused.current = null;
    if (document.activeElement === document.body) document.getElementById('agent-request-' + next.number)?.focus();
  }, [tasks]);
  const outcome = (task: Task) => (
    <article
      key={task.id}
      className="task scroll-mt-20"
      tabIndex={-1}
      id={'agent-request-' + task.number}
      aria-label={'Outcome ' + task.number}
    >
      <TaskHeading task={task} />
    </article>
  );
  return (
    <section className="agent-panel min-w-0" aria-label="External agent tasks">
      <div className="section-head">
        <h2>External agents · MCP</h2>
        <div className="actions">
          <Button
            size="icon-sm"
            variant="ghost"
            className="ui-touch-target"
            aria-label="Refresh tasks"
            title="Refresh tasks"
            onClick={refresh}
          >
            <RefreshCw />
          </Button>
          <Button
            variant={connected ? 'outline' : 'default'}
            className="ui-control"
            disabled={busy}
            onClick={() => act(connected ? 'disconnect' : 'connect')}
          >
            <Cable />
            {connected ? 'Disconnect' : 'Connect'}
          </Button>
        </div>
      </div>
      <p>
        {connected
          ? pending.length
            ? 'Disconnect stops all pending requests in this browser profile.'
            : 'Connected. Start or restart the local REZICS Browser MCP server to receive requests.'
          : 'Connect this profile, then start the local MCP server. Only one profile can receive requests at a time.'}
      </p>
      {failure && <p role="alert">{failure}</p>}
      {error && <p role="alert">Could not refresh tasks. {error}</p>}
      {pending.map((task) => (
        <Request
          key={task.id}
          task={task}
          refresh={refresh}
          onFocus={() => {
            focused.current = { number: task.number, generation: task.generation };
          }}
        />
      ))}
      {!!outcomes.length && (
        <section aria-label="Recent outcomes" className="mt-6">
          <h2>Recent outcomes</h2>
          {outcomes.slice(0, 3).map(outcome)}
          {outcomes.length > 3 && (
            <NativeDisclosure label={<>Earlier outcomes · {outcomes.length - 3}</>} className="mt-4">
              {outcomes.slice(3).map(outcome)}
            </NativeDisclosure>
          )}
        </section>
      )}
    </section>
  );
}

function Time({ at }: { at: number }) {
  const date = new Date(at);
  const today = date.toDateString() === new Date().toDateString();
  return <time dateTime={date.toISOString()}>{today ? date.toLocaleTimeString() : date.toLocaleString()}</time>;
}

function TaskHeading({ task }: { task: Task }) {
  const done = finished(task);
  const last = task.events.at(-1)!;
  const history = done ? task.events.slice(0, -1) : task.events;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>#{task.number}</span>
        <span data-status={task.status} className="status capitalize">
          {task.status}
        </span>
        {done ? (
          <Time at={last.at} />
        ) : (
          task.status !== 'saving' && (
            <span>
              Expires <Time at={task.expires} />
            </span>
          )
        )}
      </div>
      <h3 className="mt-2">
        {task.kind === 'read' ? (
          <bdi dir="ltr">{task.url ?? task.origin}</bdi>
        ) : task.urls ? (
          'Save ' + task.urls.length + (task.urls.length === 1 ? ' link' : ' links') + ' to a new workspace'
        ) : (
          'Save sources'
        )}
      </h3>
      {done && (
        <div className="mt-1 text-muted-foreground" role="status">
          {last.text}
        </div>
      )}
      {task.events.length > 1 && (
        <NativeDisclosure
          label={
            <>
              {done ? 'Earlier activity' : 'Activity'} · {history.length}
            </>
          }
          className="text-xs"
        >
          <ol className="mt-2 space-y-2 border-s ps-3 text-sm">
            {history.map((event, index) => (
              <li key={index}>
                <small className="me-2 tabular-nums">
                  <Time at={event.at} />
                </small>
                {event.text}
              </li>
            ))}
          </ol>
        </NativeDisclosure>
      )}
    </>
  );
}

function Request({ task, refresh, onFocus }: { task: Task; refresh: () => Promise<void>; onFocus: () => void }) {
  const { busy, failure, act } = useAction(refresh);
  const [review, setReview] = useState<number>();
  const [sharing, setSharing] = useState(false);
  const waiting = task.status === 'waiting';
  const paused = task.status === 'paused';
  const active = task.status === 'active';
  const reviewing = task.status === 'review';
  const show = task.generation === review;
  const close = () => setReview(undefined);
  return (
    <article
      className="task scroll-mt-20"
      tabIndex={-1}
      onFocusCapture={onFocus}
      id={'agent-request-' + task.number}
      aria-label={'Request ' + task.number}
    >
      <TaskHeading task={task} />
      {task.kind === 'save_sources' && waiting && <p>Choose which links to save. This grants no site access.</p>}
      {task.kind === 'read' && waiting && (
        <p>
          Opening uses your existing sign-ins and grants access across HTTPS ports until revoked. Sharing text requires
          another approval.
        </p>
      )}
      {active && <p role="status">Reading the approved page for local review…</p>}
      {paused && (
        <p role="status">Nothing shared. Resume to read the approved page again and review a fresh excerpt.</p>
      )}
      {!show && failure && <p role="alert">{failure}</p>}
      {(active || waiting || paused || reviewing) && (
        <div className="actions">
          {((waiting && task.kind === 'save_sources') || (reviewing && task.preview)) && (
            <Button className="ui-control" disabled={busy} onClick={() => setReview(task.generation)}>
              <ShieldCheck />
              {reviewing ? 'Review text' : 'Review links'}
            </Button>
          )}
          {task.kind === 'read' && (waiting || paused) && (
            <Button className="ui-control" disabled={busy} onClick={() => act(waiting ? 'approve' : 'resume', task)}>
              {waiting ? <ShieldCheck /> : <Play />}
              {waiting ? 'Open for review' : 'Resume'}
            </Button>
          )}
          {active && task.tabId != null && (
            <Button variant="outline" className="ui-control" disabled={busy} onClick={() => act('pause', task)}>
              <Pause />
              Pause
            </Button>
          )}
          {task.kind === 'read' && task.tabId != null && (
            <Button variant="outline" className="ui-control" disabled={busy} onClick={() => act('takeOver', task)}>
              <Hand />
              {paused ? 'View tab' : 'Take over'}
            </Button>
          )}
          <Button variant="destructive" className="ui-control" disabled={busy} onClick={() => act('stop', task)}>
            <Ban />
            {waiting ? 'Decline' : 'Stop'}
          </Button>
        </div>
      )}
      {show && reviewing && task.kind === 'read' && task.preview && (
        <Dialog
          title={'Review page text · #' + task.number}
          label="Share this text"
          close={close}
          disabled={busy}
          save={async (_, event) => {
            if (!event.isTrusted || document.hidden) throw new Error('Review the text in the active tab.');
            setSharing(true);
            try {
              await send('share', task);
            } finally {
              setSharing(false);
            }
          }}
        >
          <bdi dir="ltr" className="wrap-anywhere font-semibold">
            {task.url}
          </bdi>
          <pre className="agent-excerpt" dir="auto">
            {task.preview}
          </pre>
          <p>The requesting agent will receive this excerpt. Check for private details before sharing.</p>
          {task.tabId != null && (
            <div className="actions">
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={busy || sharing}
                onClick={() => act('takeOver', task)}
              >
                <Hand /> Take over
              </Button>
              <p className="min-w-40 flex-1">Inspect the tab yourself. Resume in Agents to review a fresh excerpt.</p>
            </div>
          )}
          {failure && <p role="alert">{failure}</p>}
        </Dialog>
      )}
      {show && waiting && task.kind === 'save_sources' && task.urls && (
        <ReviewSources
          urls={task.urls}
          requestNumber={task.number}
          close={close}
          save={async (name, urls) => {
            const result: Result = await chrome.runtime.sendMessage({
              method: 'tasks.save',
              id: task.id,
              name,
              urls,
            });
            if (!result?.ok) throw new Error(result?.error ?? 'Check your workspaces before trying again.');
          }}
        />
      )}
    </article>
  );
}
