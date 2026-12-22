import { useEffect, useState } from "react"
import {
  ArrowUpRight, Bot, Check, ChevronsUpDown, CircleUserRound, FilePlus2, FileText, Folder,
  FolderOpen, Globe2, KeyRound, LayoutGrid, PanelsTopLeft, Pencil, Plus, Server, ServerCog,
  Star, Trash2, Unlink, Users, X,
} from "lucide-react"
import { address, protocols } from "../../remote/catalog"
import { Agents, useTasks } from "./Agents"
import { CommandBar, type Command } from "./CommandBar"
import { Dialog } from "./common"
import { Editors, type Editor } from "./Editors"
import {
  addLocal, errorText, isLocal, isServer, openItem, openVault, selectSpace,
  type Item, type Run, type Site, type Workspace as Space,
} from "./library"
import { Tabs, tabSite, useTabs } from "./Tabs"
import { WorkspaceTransfer } from "./WorkspaceTransfer"
import { requireGesture, trustedPage, workspacePage, type Direction } from "../../../../apps/vault/src/browser-workspace-snapshot"
import { unfollow } from "./shared"
import type { Shared } from "./store"

const sections = [
  { title: "Home", icon: LayoutGrid },
  { title: "Tabs", icon: PanelsTopLeft },
  { title: "Files", icon: Folder },
  { title: "Servers", icon: Server },
  { title: "Agents", icon: Bot },
] as const

const icons = { site: Globe2, file: FileText, directory: Folder }
const resourceIcon = (item: Item) => isServer(item) ? protocols[item.kind].icon : icons[item.kind]
function detail(item: Item) {
  if (isLocal(item)) return item.kind === "file" ? "Local file" : "Local folder"
  if (isServer(item)) return protocols[item.kind].title + " · " + address(item)
  return new URL(item.url).host
}

function Resources({ items, edit, run }: { items: Item[]; edit: (editor: Editor) => void; run: Run }) {
  return <ul className="rows">
    {items.map(item => {
      const Icon = resourceIcon(item)
      return <li key={item.id}>
        <button className="row-main" onClick={() => run(() => openItem(item))}>
          <span className="tile"><Icon /></span>
          <span className="row-label"><bdi>{item.name}</bdi><small>{detail(item)}</small></span>
        </button>
        <button className="icon" title="Edit link" aria-label={"Edit " + item.name}
          onClick={() => edit(isLocal(item) ? { kind: "local", item }
            : isServer(item) ? { kind: "server", item } : { kind: "site", item })}><Pencil /></button>
        <button className="icon" title="Remove link" aria-label={"Remove " + item.name}
          onClick={() => edit({ kind: "remove", item })}><Trash2 /></button>
      </li>
    })}
  </ul>
}

type Section = typeof sections[number]["title"]

function SharedList({ space, source }: { space: Space; source: Shared }) {
  const [opening, setOpening] = useState<Shared["items"][number]>()
  const [removing, setRemoving] = useState(false)
  return <section>
    <div className="section-head">
      <h2><bdi>{source.name}</bdi></h2>
      <button className="danger" onClick={() => setRemoving(true)}><Unlink />Stop following</button>
    </div>
    <p className="shared-note">Read-only · Last change {new Date(source.updated).toLocaleString()}. Open and sync Vault to refresh.</p>
    {!source.items.length ? <p role="status">Updates paused. Check the snapshot and resolve conflicts in Vault.</p> :
      <ul className="rows">{source.items.map(item => {
        const Icon = resourceIcon(item)
        return <li key={item.id}>
          <button className="row-main" onClick={() => setOpening(item)}>
            <span className="tile"><Icon /></span>
            <span className="row-label"><bdi>{item.name}</bdi><small>{item.kind === "site" ? item.url : detail(item)}</small></span>
            <ArrowUpRight />
          </button>
        </li>
      })}</ul>}
    {opening && <Dialog title="Open a shared destination?" label="Open in new tab" close={() => setOpening(undefined)}
      save={async (_, event) => {
        requireGesture(event, workspacePage)
        if (!source.items.some(item => item.id === opening.id)) throw new Error("This destination changed. Review it again.")
        await openItem(opening)
      }}>
      <p className="shared-destination"><bdi>{opening.kind === "site" ? opening.url : detail(opening)}</bdi></p>
      <p>{opening.kind === "site" ? "Opening this site uses your browser profile, including existing sign-ins."
        : "Review the connection details in the new tab before connecting."}</p>
    </Dialog>}
    {removing && <Dialog title="Stop following?" label="Stop following" danger close={() => setRemoving(false)}
      save={(_, event) => {
        requireGesture(event, workspacePage)
        return unfollow(space.id, source.id)
      }}>
      <p>Remove <bdi>{source.name}</bdi> and its shared links from this workspace. Local links, open tabs
        and the note in Vault stay intact.</p>
    </Dialog>}
  </section>
}

export function Workspace({ space, spaces }: { space: Space; spaces: Space[] }) {
  const [view, setSection] = useState<Section | { question: string }>("Home")
  const section = typeof view === "string" ? view : "Agents"
  const [editor, edit] = useState<Editor>()
  const [picker, setPicker] = useState(false)
  const [transfer, setTransfer] = useState<Direction>()
  const [error, setError] = useState("")
  const tabs = useTabs()
  const agents = useTasks()
  const waiting = agents.tasks.filter(task => task.status === "waiting" || task.status === "paused").length
  const sites = space.items.filter((item): item is Site => item.kind === "site")
  const files = space.items.filter(isLocal)
  const servers = space.items.filter(isServer)

  useEffect(() => {
    document.title = (section === "Home" ? "New tab" : section) + " · " + space.name
    window.scrollTo(0, 0)
  }, [section, space.name])

  const run: Run = async action => {
    setError("")
    try { await action() }
    catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(errorText(e))
    }
  }
  const addFile: Command = {
    title: "Open file", icon: FilePlus2, action: () => run(() => typeof showOpenFilePicker === "function"
      ? addLocal(space.id, false)
      : chrome.tabs.create({ url: chrome.runtime.getURL("index.html#pick") })),
  }
  const addFolder: Command = {
    title: "Open folder", icon: FolderOpen, action: () => run(() => addLocal(space.id, true)),
  }
  const addSite: Command = { title: "Pin site", icon: Star, action: () => edit({ kind: "site" }) }
  const addServer: Command = { title: "Add server", icon: ServerCog, action: () => edit({ kind: "server" }) }
  const fileCommands = typeof showDirectoryPicker === "function" ? [addFile, addFolder] : [addFile]
  const shortcuts = [addSite, ...fileCommands, addServer]
  const vault: Command[] = [
    { title: "Vault", icon: KeyRound, action: () => run(() => openVault()) },
    { title: "REZICS Account", icon: CircleUserRound, action: () => run(() => openVault(true)) },
  ]
  const commands: Command[] = [
    ...shortcuts,
    { title: "Switch workspace", icon: LayoutGrid, action: () => setPicker(true) },
    ...vault,
    ...sections.map(({ title, icon }) => ({ title, icon, action: () => setSection(title) })),
    ...space.items.map(item => ({
      title: item.name, icon: resourceIcon(item), detail: detail(item), action: () => run(() => openItem(item)),
    })),
    ...tabs.tabs.map(tab => ({
      title: tab.title || "Tab", icon: PanelsTopLeft, detail: "Open tab · " + (tabSite(tab) || "Browser"),
      action: () => run(() => chrome.tabs.update(tab.id, { active: true })),
    })),
  ]

  function changeSpace(mode: "create" | "rename" | "remove") {
    setPicker(false)
    edit({ kind: "workspace", mode })
  }
  const quickButton = (item: Command) => <button key={item.title} onClick={item.action}><item.icon />{item.title}</button>

  return <div className="shell">
    <aside className="rail">
      <button className="brand" onClick={() => setSection("Home")}><img src="./mark.svg" width="32" alt="" />REZICS</button>
      <button className="switcher" onClick={() => setPicker(true)} aria-haspopup="dialog" title="Manage workspaces">
        <span className="monogram">{Array.from(space.name)[0]?.toUpperCase()}</span>
        <bdi>{space.name}</bdi><ChevronsUpDown />
      </button>
      <nav aria-label="Workspace">
        {sections.map(({ title, icon: Icon }) => {
          const count = title === "Tabs" ? tabs.tabs.length : title === "Agents" ? waiting : 0
          return <button key={title} aria-current={section === title ? "page" : undefined}
            onClick={() => setSection(title)}>
            <Icon />{title}{count > 0 && <span className="count">{count}</span>}
          </button>
        })}
      </nav>
      <footer>
        {vault.map(item => <button key={item.title} onClick={item.action} title={item.title} aria-label={item.title}>
          <item.icon /><span>{item.title}</span><ArrowUpRight />
        </button>)}
      </footer>
    </aside>

    <main className="work">
      <header className="hero">
        <p>{new Date().toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1><bdi>{section === "Home" ? space.name : section}</bdi></h1>
        <CommandBar key={section} run={run} commands={commands}
          ask={section === "Agents" ? undefined : question => setSection({ question })} />
      </header>

      {section === "Home" && <>
        <div className="shortcuts">{shortcuts.map(quickButton)}</div>
        {waiting > 0 && <button className="notice" onClick={() => setSection("Agents")}>
          <Bot />{waiting} agent {waiting === 1 ? "task needs" : "tasks need"} review <ArrowUpRight />
        </button>}
        <section>
          <div className="section-head"><h2>Pinned sites</h2></div>
          {!sites.length ? <button className="empty add-site" onClick={addSite.action}>
            <span className="tile"><Plus /></span>Pin a site to <bdi>{space.name}</bdi>
          </button> : <Resources items={sites} edit={edit} run={run} />}
        </section>
        {(files.length > 0 || servers.length > 0) && <section>
          <div className="section-head"><h2>Files &amp; servers</h2></div>
          <Resources items={space.items.filter(i => i.kind !== "site")} edit={edit} run={run} />
        </section>}
        {space.following?.map(source => <SharedList key={source.id} source={source} space={space} />)}
      </>}

      {(section === "Home" || section === "Tabs") && <section>
        <div className="section-head"><h2>In this window</h2><small>{tabs.tabs.length} open</small></div>
        <Tabs state={tabs} run={run} addSite={(url, name) => edit({ kind: "site", url, name })} />
      </section>}

      {section === "Files" && <section>
        <div className="section-head">
          <h2>Local links</h2><div className="actions">{fileCommands.map(quickButton)}</div>
        </div>
        {files.length ? <Resources items={files} edit={edit} run={run} /> :
          <p className="empty">Open a local file{fileCommands.length > 1 && " or folder"} in a read-only tab.</p>}
      </section>}

      {section === "Servers" && <section>
        <div className="section-head"><h2>Saved connections</h2>{quickButton(addServer)}</div>
        {servers.length ? <Resources items={servers} edit={edit} run={run} /> :
          <p className="empty">Add a server and choose how to connect to it.</p>}
      </section>}

      {section === "Agents" && <Agents state={agents} tabs={tabs.tabs} space={space}
        draft={typeof view === "string" ? undefined : view.question} />}
    </main>

    {error && <div className="toast" role="alert">{error}
      <button className="icon" aria-label="Dismiss error" onClick={() => setError("")}><X /></button>
    </div>}

    {picker && <Dialog title="Workspaces" close={() => setPicker(false)}>
      <div className="choices">
        {spaces.map(s => <button type="button" key={s.id} aria-pressed={s.id === space.id}
          onClick={() => { setPicker(false); run(() => selectSpace(s.id)) }}>
          <bdi>{s.name}</bdi>{s.id === space.id && <Check />}
        </button>)}
        <button type="button" onClick={() => changeSpace("create")}><Plus />New workspace</button>
      </div>
      {trustedPage(workspacePage) && <div className="choices">
        <button type="button" onClick={() => { setPicker(false); setTransfer("save") }}>
          <KeyRound />Save snapshot to Vault
        </button>
        <button type="button" onClick={() => { setPicker(false); setTransfer("update") }}>
          <Pencil />Update snapshot in Vault
        </button>
        <button type="button" onClick={() => { setPicker(false); setTransfer("import") }}>
          <LayoutGrid />Import snapshot from Vault
        </button>
        <button type="button" onClick={() => { setPicker(false); setSection("Home"); setTransfer("follow") }}>
          <Users />Follow a Vault snapshot
        </button>
      </div>}
      <footer className="actions">
        <button type="button" onClick={() => changeSpace("rename")}><Pencil />Rename</button>
        {spaces.length > 1 && <button type="button" className="danger" onClick={() => changeSpace("remove")}>
          <Trash2 />Remove
        </button>}
      </footer>
    </Dialog>}

    {transfer && <WorkspaceTransfer space={space} direction={transfer} close={() => setTransfer(undefined)} />}
    {editor && <Editors key={editor.kind} editor={editor} space={space} close={() => edit(undefined)} />}
  </div>
}
