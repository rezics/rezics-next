import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, Ban, BookOpen, Cpu, Plus, Send, Star, X } from "lucide-react"
import { capturePage, confirmPage, pageUrl, permissionFor, type Excerpt } from "../../agent/page"
import { answer, canContinue, endpoint, localGrant, models, type Turn } from "../../agent/ollama"
import { errorText, type Workspace } from "./library"
import { Workflows } from "./Workflows"
import { ReviewSources } from "./ReviewSources"
import { saveSources } from "./store"
import { Answer } from "./Answer"

const prompts = [
  ["Summarize", "Summarize the key points of each source."],
  ["Compare", "Where do the sources agree or disagree? Cite each source by number."],
  ["Extract actions", "List the actions and deadlines explicitly stated in the sources."],
  ["Check claims", "Which claims in this text would benefit from more evidence, and why?"],
]

export function Reader({ tabs, space, assistant = false, draft }: {
  tabs: chrome.tabs.Tab[]; space: Workspace; assistant?: boolean; draft?: string
}) {
  const [questions, ask] = useState([draft ?? prompts[0][1]])
  const [selected, select] = useState([""])
  const [names, list] = useState<string[]>([])
  const [model, choose] = useState("")
  const [excerpts, preview] = useState<Excerpt[]>()
  const [history, setHistory] = useState<Turn[]>([])
  const [followUp, setFollowUp] = useState("")
  const [partial, setPartial] = useState("")
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const approval = useRef<AbortController | undefined>(undefined)
  const [failure, fail] = useState("")
  const [busy, status] = useState("")
  const pending = useRef<AbortController | undefined>(undefined)
  const pages = tabs.filter(t => t.id != null && !t.incognito && !t.discarded && !t.pendingUrl && t.status === "complete" && pageUrl(t.url))
  const current = selected.map(id => pages.find(t => String(t.id) === id))
  const active = assistant ? pages.find(t => t.active) : undefined
  const canAdd = !selected.includes(String(active?.id)) && (selected.includes("") || selected.length < 4)
  const ready = current.every(t => t?.url && t.id != null) && questions.every(q => q.trim())
  const reply = history.at(-1)
  const more = canContinue(history)

  function clearConversation() {
    setHistory([])
    setFollowUp("")
    setPartial("")
  }

  function edit(steps: string[]) {
    ask(steps)
    clearConversation()
  }

  function sources(ids: string[]) {
    reset()
    select(ids)
  }

  function reset(message = "") {
    approval.current?.abort()
    setSaving(false)
    setSaved(false)
    pending.current?.abort()
    pending.current = undefined
    preview(undefined)
    clearConversation()
    status("")
    fail(message)
  }

  useEffect(() => {
    function hidden() {
      if (assistant && document.hidden) reset()
    }
    document.addEventListener("visibilitychange", hidden)
    return () => {
      document.removeEventListener("visibilitychange", hidden)
      pending.current?.abort()
    }
  }, [assistant])
  useEffect(() => {
    const revoke = ({ origins }: chrome.permissions.Permissions) => {
      if (origins?.includes(localGrant)) { list([]); choose("") }
      if (origins?.length) reset("Access changed. Review the page again.")
    }
    chrome.permissions.onRemoved.addListener(revoke)
    return () => chrome.permissions.onRemoved.removeListener(revoke)
  }, [])
  useEffect(() => {
    if (!excerpts) return
    const controller = new AbortController()
    approval.current = controller
    const includes = (id: number) => excerpts.some(e => e.tabId === id)
    const changed = (id: number, change: chrome.tabs.OnUpdatedInfo) => {
      if (includes(id) && (change.status === "loading" || change.url || change.discarded))
        reset("The page changed. Review it again.")
    }
    const closed = (id: number) => { if (includes(id)) reset("The selected page closed.") }
    const timer = setTimeout(() => reset("Review expired. Select the page again."), 300000)
    chrome.tabs.onUpdated.addListener(changed)
    chrome.tabs.onRemoved.addListener(closed)
    chrome.tabs.onDetached.addListener(closed)
    return () => {
      controller.abort()
      clearTimeout(timer)
      chrome.tabs.onUpdated.removeListener(changed)
      chrome.tabs.onRemoved.removeListener(closed)
      chrome.tabs.onDetached.removeListener(closed)
    }
  }, [excerpts])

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
      clearConversation()
      choose(found[0])
    })
  }

  function review() {
    if (!ready || document.hidden) return
    const inputs = current.map(t => ({ tabId: t!.id!, url: t!.url! }))
    const origins = [...new Set(inputs.map(t => permissionFor(new URL(t.url).origin)))]
    void run("Preparing sources…", async signal => {
      if (!await chrome.permissions.request({ origins }))
        throw new Error("Site access declined.")
      signal.throwIfAborted()
      const copies = await Promise.all(inputs.map(t => capturePage(t.tabId, t.url)))
      signal.throwIfAborted()
      const limit = Math.floor(24000 / copies.length)
      preview(copies.map(copy => ({ ...copy, text: copy.text.slice(0, limit) })))
    })
  }

  function send() {
    if (!excerpts || !ready || !model || document.hidden || !more || (reply && !followUp.trim())) return
    const next = reply ? [followUp.trim()] : questions.map(q => q.trim())
    void run("Waiting for " + model + "…", async signal => {
      try {
        await Promise.all(excerpts.map(confirmPage))
      } catch (error) {
        if (!signal.aborted) reset(errorText(error))
        return
      }
      signal.throwIfAborted()
      try {
        const text = await answer(model, next, excerpts.map(e => e.text), history, signal, setPartial)
        signal.throwIfAborted()
        setHistory([...history, { questions: next, answer: text }])
        setFollowUp("")
      } finally {
        if (!signal.aborted) setPartial("")
      }
    })
  }

  return <section className="reader">
    <div className="section-head">
      <h2>Ask about your tabs</h2>
      <button disabled={!!busy} onClick={load}><Cpu />{names.length ? "Refresh models" : "Find models"}</button>
    </div>
    {active && <button className="current-source" disabled={!!busy || !canAdd} onClick={() => {
      const id = String(active.id)
      sources(selected.includes("") ? selected.map(value => value || id) : [...selected, id])
    }}>
      <Plus /><span>{selected.includes(String(active.id)) ? "Selected" : "Add current tab"}
      <bdi>{active.url}</bdi></span>
    </button>}
    <p>Use Ollama at <code>{endpoint}</code>. Only connect to a service you trust.
      Disable cloud features in Ollama for offline use. Site grants apply across ports until revoked.</p>
    <Workflows space={space} questions={questions} busy={!!busy}
      load={steps => { sources([""]); edit(steps) }} />
    <form className="task" onSubmit={event => {
      event.preventDefault()
      if (event.nativeEvent.isTrusted && ready && !busy) excerpts ? send() : review()
    }}>
      {!!names.length && <label>Model<select disabled={!!busy} value={model} onChange={e => { choose(e.target.value); clearConversation() }}>
        {names.map(name => <option key={name}>{name}</option>)}
      </select></label>}
      {current.map((tab, index) => <div key={index} className="reader-row">
        <label>Open page {index + 1}<select value={tab ? selected[index] : ""} disabled={!!busy}
          onChange={event => sources(selected.map((id, i) => i === index ? event.target.value : id))}>
          <option value="">{pages.length ? "Choose an HTTPS tab" : "Open a public HTTPS page first"}</option>
          {pages.map(t => <option key={t.id} value={t.id}
            disabled={t !== tab && selected.includes(String(t.id))}>{t.url}</option>)}
        </select></label>
        {tab && <button type="button" className="icon" aria-label={"View page " + (index + 1)}
          onClick={() => void chrome.tabs.update(tab.id!, { active: true })}><ArrowUpRight /></button>}
        {current.length > 1 && <button type="button" className="icon" aria-label={"Remove page " + (index + 1)}
          disabled={!!busy} onClick={() => sources(selected.filter((_, i) => i !== index))}><X /></button>}
        {tab && <code><bdi>{tab.url}</bdi></code>}
      </div>)}
      {selected.length < 4 && <div className="actions">
        <button type="button" disabled={!!busy || !current.every(Boolean) || current.length >= pages.length}
          onClick={() => sources([...selected, ""])}><Plus />Add page</button>
      </div>}
      {questions.map((q, index) => <div key={index} className="reader-row">
        <label>Question {index + 1}<textarea rows={2} value={q} required maxLength={2000} disabled={!!busy}
          autoFocus={draft === "" && index === 0}
          onChange={event => edit(questions.map((old, i) => i === index ? event.target.value : old))} /></label>
        {questions.length > 1 && <button type="button" className="icon" aria-label={"Remove question " + (index + 1)}
          disabled={!!busy} onClick={() => edit(questions.filter((_, i) => i !== index))}><X /></button>}
      </div>)}
      <div className="actions">
        {questions.length < 6 && <button type="button" disabled={!!busy || !questions.at(-1)?.trim()}
          onClick={() => edit([...questions, ""])}><Plus />Add question</button>}
        {prompts.map(([label, prompt]) => <button key={label} type="button" disabled={!!busy}
          aria-pressed={questions.at(-1) === prompt}
          onClick={() => edit([...questions.slice(0, -1), prompt])}>{label}</button>)}
      </div>
      {excerpts && !reply && <div>
        <h3>Text to send with your questions</h3>
        {excerpts.map((e, i) => <div className="source-preview" key={e.documentId}>
          <strong>[{i + 1}] <bdi>{e.url}</bdi></strong>
          <pre className="agent-excerpt">{e.text}</pre>
        </div>)}
        <p>One request includes all questions and numbered excerpts. Page addresses are labels here.
          The service may keep a copy. Verify any references against the excerpts.</p>
      </div>}
      {excerpts && reply && <>
        <Answer history={history} model={model} sources={excerpts} />
        {more ? <>
          <label>Follow-up question<textarea rows={2} maxLength={2000} required disabled={!!busy}
            autoComplete="off" value={followUp} onChange={event => setFollowUp(event.target.value)} /></label>
          <p>Sending again includes the same excerpts and all questions and answers above.
            Edit the original questions to start over.</p>
        </> : <p>Conversation limit reached. Clear to start again.</p>}
      </>}
      {failure && <div role="alert">{failure}</div>}
      {busy && <div role="status">{busy}</div>}
      <div className="actions">
        {excerpts && !model ? <button type="button" className="primary" disabled={!!busy} onClick={load}>Find models</button> :
          more && <button className="primary" disabled={!ready || !!busy || (!!reply && !followUp.trim())}>
            {excerpts ? <><Send />{reply ? "Send follow-up to " : "Send to "}{model}</> : <><BookOpen />Preview text</>}
          </button>}
        {excerpts && <button type="button" disabled={!!busy} onClick={() => setSaving(true)}>
          <Star />Save sources
        </button>}
        {(busy || excerpts) && <button className="danger" type="button" onClick={() => reset()}>
          <Ban />{busy ? "Stop" : "Clear"}
        </button>}
      </div>
      {saved && <div role="status">Links saved. Open the workspace switcher to find them.</div>}
      {partial && <pre className="agent-excerpt" dir="auto" aria-busy="true">{partial}</pre>}
    </form>
    {saving && excerpts && !busy && <ReviewSources urls={[...new Set(excerpts.map(e => e.url))]}
      close={() => setSaving(false)} save={async (name, links) => {
        const signal = approval.current?.signal
        if (!signal) throw new Error("Review the sources again.")
        await saveSources(name, links, () => signal.throwIfAborted())
        if (!signal.aborted) setSaved(true)
      }} />}
  </section>
}
