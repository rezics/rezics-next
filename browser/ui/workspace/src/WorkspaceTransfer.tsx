import { useEffect, useState } from "react"
import { Check, KeyRound } from "lucide-react"
import {
  describe, maxDestinations, project, received, requireGesture, reviewRequest, snapshotOf, transferPage,
  trustedPage, validateSnapshot, vaultId, workspacePage, type Destination, type Direction, type Snapshot,
} from "../../../../apps/vault/src/browser-workspace-snapshot"
import { Dialog } from "./common"
import { errorText, importSpace, type Workspace } from "./library"

type Pending = { tab: number; until: number; outgoing?: Snapshot }

function eligible(space: Workspace) {
  const unique = new Map<string, Destination>()
  for (const item of space.items) {
    const resource = project(item)
    if (resource) unique.set(describe(resource), resource)
  }
  return Array.from(unique.values())
}

export function WorkspaceTransfer({ space, direction, close }: {
  space: Workspace; direction: Direction; close: () => void
}) {
  const [resources] = useState(() => direction === "save" ? eligible(space) : [])
  const [selected, setSelected] = useState<Destination[]>([])
  const [pending, setPending] = useState<Pending>()
  const [incoming, setIncoming] = useState<Snapshot>()
  const [name, setName] = useState("")
  const [sent, setSent] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!pending) return
    let finished = false
    let paired: string | undefined
    const page = transferPage(direction)
    function end(message = "") {
      finished = true
      setPending(undefined)
      setError(message)
    }
    function receive(message: unknown, sender: chrome.runtime.MessageSender, reply: (response: unknown) => void) {
      if (finished || !pending || Date.now() >= pending.until || !trustedPage(workspacePage) ||
        sender.id !== vaultId || sender.url !== page || sender.origin !== "chrome-extension://" + vaultId ||
        sender.frameId !== 0 || !sender.documentId || sender.tab?.id !== pending.tab ||
        sender.tab.incognito !== false || !sender.tab.active) return

      if (message === reviewRequest) {
        if (pending.outgoing) {
          reply(validateSnapshot(pending.outgoing))
          setSent(true)
          end()
        } else {
          paired = sender.documentId
          reply(received)
        }
      } else if (!pending.outgoing && paired === sender.documentId) {
        try {
          const snapshot = validateSnapshot(message)
          setIncoming(snapshot)
          reply(received)
          end()
        } catch {
          end("Vault sent an invalid snapshot. Start again.")
        }
      }
    }
    function removed(id: number) {
      if (id === pending?.tab && !finished) end("The Vault tab closed. Start again.")
    }
    const timer = setTimeout(() => end("The five-minute request expired. Start again."), pending.until - Date.now())
    chrome.runtime.onMessageExternal.addListener(receive)
    chrome.tabs.onRemoved.addListener(removed)
    return () => {
      finished = true
      clearTimeout(timer)
      chrome.tabs.onRemoved.removeListener(removed)
      chrome.runtime.onMessageExternal.removeListener(receive)
    }
  }, [pending, direction])

  async function proceed(event: Event) {
    if (working) return
    setError("")
    setWorking(true)
    try {
      requireGesture(event, workspacePage)
      if (incoming) {
        await importSpace(name, incoming)
        close()
      } else {
        const outgoing = direction === "save" ? snapshotOf(selected) : undefined
        const tab = await chrome.tabs.create({ url: transferPage(direction) })
        if (tab.id == null || tab.incognito !== false) throw Error("Could not open a regular Vault tab.")
        setPending({ tab: tab.id, until: Date.now() + 5 * 60_000, outgoing })
      }
    } catch (e) { setError(errorText(e)) }
    finally { setWorking(false) }
  }

  const saving = direction === "save"
  return <Dialog title={saving ? "Save snapshot to Vault" : "Import snapshot from Vault"} close={close}>
    {sent ? <p role="status">Destinations sent for review. Finish saving in Vault.</p>
      : pending ? <p role="status">Continue in the Vault tab within five minutes. Keep this dialog open until the review is complete.</p>
      : incoming ? <>
        <p>Check each destination. Imported links stay in this local browser profile even after Vault access ends.</p>
        <ul>{incoming.resources.map(resource => <li key={describe(resource)}><p><bdi>{describe(resource)}</bdi></p></li>)}</ul>
        <label>New workspace name
          <input autoComplete="off" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
        </label>
      </> : saving ? <>
        <p>Select up to {maxDestinations} destinations. Check that these hosts are safe to share. HTTPS links become site home pages. Links with queries or fragments and local files are excluded.</p>
        {resources.length ? <div className="choices">
          {resources.map(resource => {
            const active = selected.includes(resource)
            return <button key={describe(resource)} type="button" aria-pressed={active}
              disabled={working || (!active && selected.length >= maxDestinations)}
              onClick={() => setSelected(active ? selected.filter(r => r !== resource) : [...selected, resource])}>
              <bdi>{describe(resource)}</bdi>{active && <Check />}
            </button>
          })}
        </div> : <p>No eligible destinations. Pin an HTTPS site or add a server first.</p>}
      </> : <p>Choose a saved snapshot in Vault. You’ll review it here before creating a new workspace. No destination opens automatically.</p>}
    {error && <p role="alert">{error}</p>}
    <footer className="actions">
      <button type="button" onClick={close}>{sent ? "Done" : "Cancel"}</button>
      {!pending && !sent && <button type="button" className="primary"
        disabled={working || (saving && !selected.length) || (!!incoming && !name.trim())}
        onClick={event => proceed(event.nativeEvent)}>
        <KeyRound />{incoming ? "Create workspace" : "Continue in Vault"}
      </button>}
    </footer>
  </Dialog>
}
