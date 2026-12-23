import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, Cable, Hand, Pause, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { Reader } from './Reader';
import { GrantedSites } from './GrantedSites';
import { ReviewSources } from './ReviewSources';
import { permissionFor } from '../agent/page';
import { nativeMessaging } from '../native';
import { errorText, type Workspace } from './library';

type Task = {
  id: string;
  generation: number;
  title: string;
  status: 'waiting' | 'active' | 'review' | 'paused' | 'saving' | 'stopped' | 'complete';
  tabId?: number;
  events: string[];
  preview?: string;
} & ({ kind: 'read'; origin: string } | { kind: 'save_sources'; urls?: string[] });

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
  const { tasks, connected, error, refresh } = state;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [review, setReview] = useState<string>();
  const proposal = tasks.find((task) => task.id === review && task.status === 'waiting');

  async function act(operation: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    setFailure('');
    try {
      await operation();
    } catch (e) {
      setFailure(errorText(e));
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  async function send(action: Action, task?: Task) {
    if ((action === 'approve' || action === 'resume') && task?.kind === 'read') {
      const origins = [permissionFor(task.origin)];
      if (!(await chrome.permissions.request({ origins })))
        throw new Error('Site access was declined. The task was not started.');
    }
    const result: Result = await chrome.runtime.sendMessage({
      method: 'tasks.' + action,
      id: task?.id,
      generation: task?.generation,
    });
    if (!result?.ok) throw new Error(result?.error ?? 'Agent service did not confirm the request.');
    if (action === 'connect')
      setMessage('Connected. Start or restart the REZICS Browser MCP server in your agent now.');
  }

  return (
    <>
      <Reader source={source} tabs={tabs} space={space} draft={draft} />
      {nativeMessaging() && (
        <section className="agent-panel">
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
                className="ui-control"
                disabled={busy}
                onClick={() => act(() => send(connected ? 'disconnect' : 'connect'))}
              >
                <Cable />
                {connected ? 'Disconnect' : 'Connect'}
              </Button>
            </div>
          </div>
          <p>
            {connected
              ? 'Disconnecting ends this connection for all local agents. Sharing page text and saving links require separate approvals.'
              : 'Connect this profile first, then start the local MCP server. Only one profile can receive requests at a time.'}
          </p>
          {message && connected && <p role="status">{message}</p>}
          {failure && <p role="alert">{failure}</p>}
          {error && <p role="alert">Could not refresh tasks. {error}</p>}
          {!tasks.length && !error && <p className="empty">No agent tasks yet.</p>}
          {tasks.map((task) => {
            const active = task.status === 'active';
            const waiting = task.status === 'waiting';
            const paused = task.status === 'paused';
            const reviewing = task.status === 'review';
            return (
              <article key={task.id} className="task">
                <div className="section-head">
                  <h3>
                    <bdi>{task.title}</bdi>
                  </h3>
                  <span data-status={task.status} className="status">
                    {task.status}
                  </span>
                </div>
                {task.kind === 'read' && <code>{task.origin}</code>}
                {task.kind === 'save_sources' && waiting && (
                  <p>
                    Review {task.urls?.length} proposed {task.urls?.length === 1 ? 'link' : 'links'}. Saving grants no
                    site access.
                  </p>
                )}
                {task.kind === 'read' && waiting && (
                  <p>
                    Review one page locally before sharing any text with the requesting agent. Chrome grants the
                    workspace access to this HTTPS host across ports until you revoke it.
                  </p>
                )}
                {paused && <p>Nothing has been shared. Resume to review a fresh copy of the page text.</p>}
                {task.preview && (
                  <div>
                    <strong>Text to send to the local agent</strong>
                    <pre className="agent-excerpt" dir="auto">
                      {task.preview}
                    </pre>
                    <p>Take over to inspect the tab yourself. Return here and resume for a new preview.</p>
                  </div>
                )}
                {task.events.length > 0 && (
                  <details>
                    <summary>Activity · {task.events.length}</summary>
                    <ol>
                      {task.events.map((event, i) => (
                        <li key={i}>
                          <bdi>{event}</bdi>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
                {(active || waiting || paused || reviewing) && (
                  <div className="actions">
                    {waiting && task.kind === 'save_sources' && (
                      <Button className="ui-control" disabled={busy || !!error} onClick={() => setReview(task.id)}>
                        <ShieldCheck />
                        Review links
                      </Button>
                    )}
                    {task.kind === 'read' && (waiting || paused || (reviewing && task.preview)) && (
                      <Button
                        className="ui-control"
                        disabled={busy || !!error}
                        onClick={() => act(() => send(reviewing ? 'share' : waiting ? 'approve' : 'resume', task))}
                      >
                        {waiting ? <ShieldCheck /> : <Play />}
                        {reviewing ? 'Share this text' : waiting ? 'Open for review' : 'Resume'}
                      </Button>
                    )}
                    {active && task.tabId != null && (
                      <Button
                        variant="outline"
                        className="ui-control"
                        disabled={busy}
                        onClick={() => act(() => send('pause', task))}
                      >
                        <Pause />
                        Pause
                      </Button>
                    )}
                    {task.kind === 'read' && task.tabId != null && (
                      <Button
                        variant="outline"
                        className="ui-control"
                        disabled={busy}
                        onClick={() => act(() => send('takeOver', task))}
                      >
                        <Hand />
                        Take over
                      </Button>
                    )}
                    <Button
                      variant="destructive"
                      className="ui-control"
                      disabled={busy}
                      onClick={() => act(() => send('stop', task))}
                    >
                      <Ban />
                      {waiting ? 'Decline' : 'Stop'}
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
          {proposal?.kind === 'save_sources' && proposal.urls && connected && !error && (
            <ReviewSources
              key={proposal.id}
              urls={proposal.urls}
              external
              close={() => setReview(undefined)}
              save={async (name, urls) => {
                const result: Result = await chrome.runtime.sendMessage({
                  method: 'tasks.save',
                  id: proposal.id,
                  name,
                  urls,
                });
                void refresh();
                if (!result?.ok) throw new Error(result?.error ?? 'Check your workspaces before trying again.');
                setMessage('Links saved. Open the workspace switcher to find them.');
              }}
            />
          )}
        </section>
      )}
      <GrantedSites />
    </>
  );
}
