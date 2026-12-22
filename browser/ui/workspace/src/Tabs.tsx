import { useEffect, useState } from "react"
import { FolderPlus, Globe2, Pencil, Pin, PinOff, Star, Volume2, X } from "lucide-react"
import { Dialog, field } from "./common"
import { errorText, type Run } from "./library"

type Group = chrome.tabGroups.TabGroup
type Tab = chrome.tabs.Tab & { id: number }

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [error, setError] = useState("")
  useEffect(() => {
    if (!chrome.tabs) {
      setError("This browser does not support managing open tabs.")
      return
    }
    let generation = 0
    async function refresh() {
      const current = ++generation
      if (document.hidden) return
      try {
        const self = await chrome.tabs.getCurrent()
        const [list, groups] = await Promise.all([
          chrome.tabs.query({ currentWindow: true }),
          chrome.tabGroups?.query({ windowId: self?.windowId }) ?? [],
        ])
        if (current !== generation) return
        setTabs(list.filter((tab): tab is Tab => tab.id != null && tab.id !== self?.id))
        setGroups(groups)
        setError("")
      } catch (e) { setError(errorText(e)) }
    }
    const events = [
      chrome.tabs.onCreated, chrome.tabs.onUpdated, chrome.tabs.onMoved, chrome.tabs.onRemoved, chrome.tabs.onActivated,
      chrome.tabs.onAttached, chrome.tabs.onDetached, chrome.tabGroups?.onUpdated,
      chrome.tabGroups?.onCreated, chrome.tabGroups?.onRemoved,
    ]
    for (const event of events) event?.addListener(refresh)
    document.addEventListener("visibilitychange", refresh)
    void refresh()
    return () => {
      ++generation
      for (const event of events) event?.removeListener(refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [])
  return { tabs, groups, error }
}

export function tabSite(tab: Tab) {
  const address = tab.url || tab.pendingUrl
  if (!address) return ""
  try {
    const url = new URL(address)
    if (url.protocol !== "https:" && url.protocol !== "http:") return ""
    return url.origin + url.pathname
  } catch { return "" }
}

function GroupFields({ group }: { group?: Group }) {
  return <>
    <label>Name<input name="title" required maxLength={80} defaultValue={group?.title} /></label>
    <label>Color
      <select name="color" defaultValue={group?.color || "green"}>
        {["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"].map(color =>
          <option key={color} value={color}>{color[0].toUpperCase() + color.slice(1)}</option>
        )}
      </select>
    </label>
  </>
}

function GroupEditor({ tab, group, groups, close }: {
  tab?: Tab; group?: Group; groups: Group[]; close: () => void
}) {
  const [choice, setChoice] = useState(tab?.groupId !== -1 ? String(tab?.groupId) : "new")
  return <Dialog title={group ? "Edit tab group" : "Move tab to group"} close={close}
    save={async data => {
      const title = field(data, "title")
      const color = field(data, "color") as Group["color"]
      if ((group || choice === "new") && !title) throw new Error("Enter a group name.")
      if (group) return chrome.tabGroups.update(group.id, { title, color })
      if (!tab) return
      if (choice === "none") return chrome.tabs.ungroup(tab.id)
      if (choice === "new") {
        const id = await chrome.tabs.group({ tabIds: tab.id })
        return chrome.tabGroups.update(id, { title, color })
      }
      return chrome.tabs.group({ tabIds: tab.id, groupId: Number(choice) })
    }}>
    {tab && <label>Group
      <select value={choice} onChange={e => setChoice(e.currentTarget.value)}>
        <option value="new">Create a group</option>
        {groups.map(g => <option key={g.id} value={g.id}>{g.title || "Untitled · " + g.color}</option>)}
        {tab.groupId !== -1 && <option value="none">Remove from group</option>}
      </select>
    </label>}
    {(group || choice === "new") && <GroupFields group={group} />}
  </Dialog>
}

export function Tabs({ state, run, addSite }: {
  state: ReturnType<typeof useTabs>; run: Run; addSite: (url: string, name: string) => void
}) {
  const [editing, setEditing] = useState<{ group: Group } | { tab: Tab }>()
  const { tabs, groups, error } = state
  if (error) return <p role="alert">{error}</p>
  if (!tabs.length) return <p className="empty">Your other tabs in this window will appear here.</p>
  const sections = new Map<number, Tab[]>()
  for (const tab of tabs) {
    if (!sections.has(tab.groupId)) sections.set(tab.groupId, [])
    sections.get(tab.groupId)!.push(tab)
  }
  return <>
    {Array.from(sections, ([groupId, members]) => {
      const group = groups.find(g => g.id === groupId)
      return <div className="tab-group" key={groupId}>
        {(group || sections.size > 1) && <div className="group-label">
          {group && <span className="dot" data-color={group.color} />}
          <strong>{group ? group.title || "Untitled" : "Ungrouped"}</strong>
          {group && <button className="icon" aria-label="Edit group" title="Edit group"
            onClick={() => setEditing({ group })}><Pencil /></button>}
        </div>}
        <ul className="rows">
          {members.map(tab => {
            const url = tabSite(tab)
            const pin = tab.pinned ? "Unpin tab" : "Pin tab"
            return <li key={tab.id}>
              <button className="row-main" onClick={() => run(() => chrome.tabs.update(tab.id, { active: true }))}>
                {tab.audible ? <Volume2 /> : <Globe2 />}
                <span className="row-label">
                  <bdi>{tab.title || "Tab"}</bdi>
                  {url && <small>{new URL(url).host}</small>}
                </span>
              </button>
              {url && <button className="icon" title="Save site" aria-label="Save site"
                onClick={() => addSite(url, tab.title || "")}><Star /></button>}
              {chrome.tabGroups && !tab.pinned && <button className="icon" title="Move tab to group"
                aria-label="Move tab to group" onClick={() => setEditing({ tab })}><FolderPlus /></button>}
              <button className={tab.pinned ? "icon selected" : "icon"} title={pin} aria-label={pin}
                onClick={() => run(() => chrome.tabs.update(tab.id, { pinned: !tab.pinned }))}>
                {tab.pinned ? <PinOff /> : <Pin />}
              </button>
              <button className="icon" aria-label="Close tab" title="Close tab"
                onClick={() => run(() => chrome.tabs.remove(tab.id))}><X /></button>
            </li>
          })}
        </ul>
      </div>
    })}
    {editing && <GroupEditor {...editing} groups={groups} close={() => setEditing(undefined)} />}
  </>
}
