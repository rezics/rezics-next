import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, Ban, BookOpen, Cpu, Send } from "lucide-react"
import { capturePage, confirmPage, pageUrl, permissionFor, type Excerpt } from "../../agent/page"
import { answer, endpoint, localGrant, models } from "../../agent/ollama"
import { errorText } from "./library"

const prompts = [
  ["Summarize", "Summarize the key points of this page."],
  ["Extract actions", "List the actions and deadlines explicitly stated on this page."],
  ["Check claims", "Which claims in this text would benefit from more evidence, and why?"],
]

export function Reader({ tabs }: { tabs: chrome.tabs.Tab[] }) {
  const [question, ask] = useState(prompts[0][1])
  const [selected, select] = useState("")
  const [names, list] = useState<string[]>([])
  const [model, choose] = useState("")
  const [excerpt, preview] = useState<Excerpt>()
  const [reply, result] = useState("")
  const [failure, fail] = useState("")
  const [busy, status] = useState("")
  const pending = useRef<AbortController | undefined>(undefined)
  const pages = tabs.filter(t => t.id != null && !t.incognito && !t.discarded && !t.pendingUrl && t.status === "complete" && pageUrl(t.url))
  const current = pages.find(t => String(t.id) === selected)

  function reset(message = "") {
    pending.current?.abort()
    pending.current = undefined
    preview(undefined)
    result("")
    status("")
    fail(message)
  }

  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    const revoke = ({ origins }: chrome.permissions.Permissions) => {
      if (origins?.includes(localGrant)) { list([]); choose("") }
      if (origins?.length) reset("Access changed. Review the page again.")
    }
    chrome.permissions.onRemoved.addListener(revoke)
    return () => chrome.permissions.onRemoved.removeListener(revoke)
  }, [])
  useEffect(() => {
    if (!excerpt) return
    const changed = (id: number, change: chrome.tabs.OnUpdatedInfo) => {
      if (id === excerpt.tabId && (change.status === "loading" || change.url || change.discarded))
        reset("The page changed. Review it again.")
    }
    const closed = (id: number) => { if (id === excerpt.tabId) reset("The selected page closed.") }
    const timer = setTimeout(() => reset("Review expired. Select the page again."), 300000)
    chrome.tabs.onUpdated.addListener(changed)
    chrome.tabs.onRemoved.addListener(closed)
    return () => {
      clearTimeout(timer)
      chrome.tabs.onUpdated.removeListener(changed)
      chrome.tabs.onRemoved.removeListener(closed)
    }
  }, [excerpt])

  async function run(label: string, action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    status(label)
    fail("")
    try { await action(controller.signal) }
    catch (error) { if (!controller.signal.aborted) fail(errorText(error)) }
    finally {
      if (pending.current === controller) { pending.current = undefined; status("") }
    }
  }

  function load() {
    void run("Looking for models…", async signal => {
      if (!await chrome.permissions.request({ origins: [localGrant] })) throw new Error("Local model access declined.")
      const found = await models(signal)
      signal.throwIfAborted()
      list(found)
      result("")
      choose(found[0])
    })
  }

  function review() {
    if (!current?.url || current.id == null) return
    const url = current.url
    const id = current.id
    void run("Preparing the page…", async signal => {
      if (!await chrome.permissions.request({ origins: [permissionFor(new URL(url).origin)] }))
        throw new Error("Site access declined.")
      signal.throwIfAborted()
      const copy = await capturePage(id, url)
      signal.throwIfAborted()
      preview(copy)
    })
  }

  function send() {
    if (!excerpt) return
    void run("Waiting for " + model + "…", async signal => {
      await confirmPage(excerpt)
      signal.throwIfAborted()
      const text = await answer(model, question.trim(), excerpt.text, signal)
      signal.throwIfAborted()
      result(text)
    })
  }

  return <section className="reader">
    <div className="section-head">
      <h2>Ask about a tab</h2>
      <button disabled={!!busy} onClick={load}><Cpu />{names.length ? "Refresh models" : "Find models"}</button>
    </div>
    <p>Use Ollama at <code>{endpoint}</code>. Only connect to a service you trust.
      Disable cloud features in Ollama for offline use. Site grants apply across ports until revoked.</p>
    <form className="task" onSubmit={event => {
      event.preventDefault()
      if (event.nativeEvent.isTrusted && !busy) excerpt ? send() : review()
    }}>
      {!!names.length && <label>Model<select disabled={!!busy} value={model} onChange={e => { choose(e.target.value); result("") }}>
        {names.map(name => <option key={name}>{name}</option>)}
      </select></label>}
      <label>Open page<select value={current ? selected : ""} disabled={!!busy}
        onChange={event => { reset(); select(event.target.value) }}>
        <option value="">{pages.length ? "Choose an HTTPS tab" : "Open a public HTTPS page first"}</option>
        {pages.map(t => <option key={t.id} value={t.id}>{t.url}</option>)}
      </select></label>
      {current && <code><bdi>{current.url}</bdi></code>}
      <div className="actions">
        {prompts.map(([label, prompt]) => <button key={label} type="button" disabled={!!busy}
          aria-pressed={question === prompt} onClick={() => { ask(prompt); result("") }}>{label}</button>)}
      </div>
      <label>Question<textarea rows={3} value={question} required maxLength={2000} disabled={!!busy}
        onChange={event => { ask(event.target.value); result("") }} /></label>
      {excerpt && <div>
        <strong>Text to send with your question</strong>
        <pre className="agent-excerpt">{excerpt.text}</pre>
        <p>Only continue if the excerpt is safe to share. The service may keep a copy.</p>
      </div>}
      {failure && <div role="alert">{failure}</div>}
      {busy && <div role="status">{busy}</div>}
      <div className="actions">
        {excerpt && !model ? <button type="button" className="primary" disabled={!!busy} onClick={load}>Find models</button> :
          <button className="primary" disabled={!current || !!busy || !question.trim()}>
            {excerpt ? <><Send />Send to {model}</> : <><BookOpen />Preview text</>}
          </button>}
        {current && <button type="button" onClick={() => void chrome.tabs.update(current.id!, { active: true })}>
          <ArrowUpRight />View page
        </button>}
        {(busy || excerpt) && <button className="danger" type="button" onClick={() => reset()}>
          <Ban />{busy ? "Stop" : "Clear"}
        </button>}
      </div>
      {reply && <div aria-live="polite"><strong>Answer from <bdi>{model}</bdi></strong>
        <pre className="agent-excerpt">{reply}</pre>
      </div>}
    </form>
  </section>
}
