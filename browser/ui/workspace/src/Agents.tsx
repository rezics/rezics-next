import { useCallback, useEffect, useRef, useState } from "react"
import { Ban, Cable, Hand, Pause, Play, RefreshCw, ShieldCheck } from "lucide-react"
import { Reader } from "./Reader"
import { ReviewSources } from "./ReviewSources"
import { permissionFor } from "../../agent/page"
import { errorText, type Workspace } from "./library"

type Task = {
  id: string
  title: string
  status: "waiting" | "active" | "paused" | "saving" | "stopped" | "complete"
  tabId?: number
  events: string[]
  preview?: string
} & ({ kind: "read"; origin: string } | { kind: "save_sources"; urls?: string[] })

type Action = "share" | "approve" | "stop" | "pause" | "resume" | "connect" | "disconnect"
type Result = { ok: boolean; error?: string }

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [connected, setConnected] = useState(false)
  const [granted, setGranted] = useState<string[]>([])
  const [error, setError] = useState("")
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const token = ++generation.current
    if (document.hidden) return
    try {
      const [response, permissions] = await Promise.all([
        chrome.runtime.sendMessage({ method: "tasks.list" }),
        chrome.permissions.getAll(),
      ])
      if (token !== generation.current) return
      if (!Array.isArray(response?.tasks)) throw new Error("Agent service unavailable.")
      setTasks(response.tasks)
      setConnected(response.connected === true)
      setGranted((permissions.origins ?? []).filter(o => o.startsWith("https://") || o === "http://127.0.0.1/*"))
      setError("")
    } catch (e) {
      if (token === generation.current) setError(errorText(e))
    }
  }, [])
  useEffect(() => {
    void refresh()
    const timer = setInterval(refresh, 4000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      ++generation.current
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [refresh])
  return { tasks, connected, granted, error, refresh }
}

export function Agents({ state, tabs, space }: {
  state: ReturnType<typeof useTasks>
  tabs: chrome.tabs.Tab[]
  space: Workspace
}) {
  const { tasks, connected, granted, error, refresh } = state
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [failure, setFailure] = useState("")
  const [review, setReview] = useState<string>()
  const proposal = tasks.find(task => task.id === review && task.status === "waiting")

  async function act(operation: () => Promise<void>) {
    setBusy(true)
    setMessage("")
    setFailure("")
    try { await operation() }
    catch (e) { setFailure(errorText(e)) }
    finally {
      setBusy(false)
      void refresh()
    }
  }

  async function send(action: Action, task?: Task, takeOver = false) {
    if ((action === "approve" || action === "resume") && task?.kind === "read") {
      const origins = [permissionFor(task.origin)]
      if (!await chrome.permissions.request({ origins }))
        throw new Error("Site access was declined. The task was not started.")
    }
    const result: Result = await chrome.runtime.sendMessage({ method: "tasks." + action, id: task?.id })
    if (!result?.ok) throw new Error(result?.error ?? "Agent service did not confirm the request.")
    if (action === "connect") setMessage("Connected. Incoming tasks will appear here.")
    if (takeOver && task?.tabId != null) {
      const tab = await chrome.tabs.update(task.tabId, { active: true })
      if (tab && chrome.windows) await chrome.windows.update(tab.windowId, { focused: true })
    }
  }

  return <>
    <Reader tabs={tabs} space={space} />
    <section className="agent-panel">
    <div className="section-head">
      <h2>External agents · MCP</h2>
      <div className="actions">
        <button className="icon" aria-label="Refresh tasks" title="Refresh tasks" onClick={refresh}><RefreshCw /></button>
        <button className="primary" disabled={busy} onClick={() => act(() => send(connected ? "disconnect" : "connect"))}><Cable />{connected ? "Disconnect" : "Connect"}</button>
      </div>
    </div>
    <p>Connect to the local bridge to receive requests. Sharing page text and saving links require separate approvals.</p>
    {message && <p role="status">{message}</p>}
    {failure && <p role="alert">{failure}</p>}
    {error && <p role="alert">Could not refresh tasks. {error}</p>}
    {!tasks.length && !error && <p className="empty">No agent tasks yet.</p>}
    {tasks.map(task => {
      const active = task.status === "active"
      const waiting = task.status === "waiting"
      const paused = task.status === "paused"
      return <article key={task.id} className="task">
        <div className="section-head">
          <h3><bdi>{task.title}</bdi></h3>
          <span data-status={task.status} className="status">{task.status}</span>
        </div>
        {task.kind === "read" && <code>{task.origin}</code>}
        {task.kind === "save_sources" && waiting && <p>
          Review {task.urls?.length} proposed {task.urls?.length === 1 ? "link" : "links"}. Saving grants no site access.
        </p>}
        {task.kind === "read" && (waiting || paused) && <p>
          Review one page locally before sharing any text with the requesting agent. Chrome grants the workspace
          access to this HTTPS host across ports until you revoke it.
        </p>}
        {task.preview && <div>
          <strong>Text to send to the local agent</strong>
          <pre className="agent-excerpt">{task.preview}</pre>
        </div>}
        {task.events.length > 0 && <details>
          <summary>Activity · {task.events.length}</summary>
          <ol>{task.events.map((event, i) => <li key={i}><bdi>{event}</bdi></li>)}</ol>
        </details>}
        {(active || waiting || paused) && <div className="actions">
          {waiting && task.kind === "save_sources" && <button className="primary" disabled={busy || !!error}
            onClick={() => setReview(task.id)}><ShieldCheck />Review links</button>}
          {task.kind === "read" && (waiting || paused) && <button className="primary" disabled={busy || !!error}
            onClick={() => act(() => send(task.preview ? "share" : waiting ? "approve" : "resume", task))}>
            {waiting ? <ShieldCheck /> : <Play />}{task.preview ? "Share this text" : waiting ? "Open for review" : "Resume"}
          </button>}
          {active && <button disabled={busy} onClick={() => act(() => send("pause", task))}><Pause />Pause</button>}
          {active && task.tabId != null && <button disabled={busy}
            onClick={() => act(() => send("pause", task, true))}><Hand />Take over</button>}
          <button className="danger" disabled={busy} onClick={() => act(() => send("stop", task))}>
            <Ban />{waiting ? "Decline" : "Stop"}
          </button>
        </div>}
      </article>
    })}
    {proposal?.kind === "save_sources" && proposal.urls && connected && !error &&
      <ReviewSources key={proposal.id} urls={proposal.urls} external close={() => setReview(undefined)}
        save={async (name, urls) => {
          const result: Result = await chrome.runtime.sendMessage({ method: "tasks.save", id: proposal.id, name, urls })
          void refresh()
          if (!result?.ok) throw new Error(result?.error ?? "Check your workspaces before trying again.")
          setMessage("Links saved. Open the workspace switcher to find them.")
        }} />}
    {granted.length > 0 && <section>
      <h2>Granted sites</h2>
      {granted.map(origin => <div key={origin} className="section-head">
        <code>{origin}</code>
        <button className="danger" disabled={busy} onClick={() => act(async () => {
          if (!await chrome.permissions.remove({ origins: [origin] }))
            throw new Error("Site access could not be revoked.")
        })}>Revoke</button>
      </div>)}
    </section>}
  </section>
  </>
}
