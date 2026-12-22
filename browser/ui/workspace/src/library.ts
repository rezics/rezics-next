import { useEffect, useState } from "react"
import { type Connection, isProtocol } from "../../remote/catalog"
import { validateSnapshot, vaultPage, type Snapshot } from "../../../../apps/vault/src/browser-workspace-snapshot"

type Saved = { id: string; name: string }
export type Site = Saved & { kind: "site"; url: string }
export type Server = Saved & Connection
export type Local = Saved & { kind: "file" | "directory" }
export type Item = Site | Server | Local
export type Workflow = Saved & { questions: string[] }
export type Workspace = Saved & { items: Item[]; workflows?: Workflow[] }
type Library = { current: string; spaces: Workspace[] }

export const isLocal = (item: Item): item is Local => item.kind === "directory" || item.kind === "file"
export const isServer = (item: Item): item is Server => isProtocol(item.kind)
export const errorText = (e: unknown) => e instanceof Error ? e.message : "This action could not be completed."
export type Run = (action: () => Promise<unknown>) => void

const key = "workspaceLibrary"
const initial: Library = { current: "personal", spaces: [{ id: "personal", name: "Personal", items: [] }] }

export async function readLibrary(): Promise<Library> {
  return (await chrome.storage.local.get<{ [key]?: Library }>(key))[key] ?? structuredClone(initial)
}

export function useLibrary() {
  const [library, setLibrary] = useState<Library>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!globalThis.chrome?.storage?.local) {
      setError("Open a new tab in REZICS Browser to use the workspace.")
      return
    }
    let updated = false
    function changed(changes: Record<string, chrome.storage.StorageChange>) {
      if (!changes[key]) return
      updated = true
      setLibrary((changes[key].newValue as Library | undefined) ?? initial)
    }
    chrome.storage.local.onChanged.addListener(changed)
    readLibrary().then(data => { if (!updated) setLibrary(data) }).catch(e => setError(errorText(e)))
    return () => chrome.storage.local.onChanged.removeListener(changed)
  }, [])
  return { library, error }
}

// Every new tab can edit the same profile. Apply changes to the latest copy under one lock.
function edit(change: (data: Library) => void) {
  return navigator.locks.request(key, async () => {
    const data = await readLibrary()
    change(data)
    await chrome.storage.local.set({ [key]: data })
  })
}

function workspace(data: Library, id: string) {
  const found = data.spaces.find(s => s.id === id)
  if (!found) throw new Error("This workspace was removed in another tab.")
  return found
}

export function selectSpace(id: string) {
  return edit(data => { data.current = workspace(data, id).id })
}

export function saveWorkflow(spaceId: string, name: string, questions: string[]) {
  const steps = questions.map(question => question.trim())
  return edit(data => {
    const space = workspace(data, spaceId)
    const workflows = space.workflows ??= []
    if (!name || name.length > 80 || steps.length < 1 || steps.length > 6 ||
        steps.some(step => !step || step.length > 2000)) throw new Error("Check the name and questions.")
    if (workflows.length >= 32) throw new Error("Remove a workflow before saving another.")
    if (workflows.some(w => w.name.toLowerCase() === name.toLowerCase()))
      throw new Error("Choose an unused workflow name.")
    workflows.push({ id: crypto.randomUUID(), name, questions: steps })
  })
}

export function removeWorkflow(spaceId: string, id: string) {
  return edit(data => {
    const space = workspace(data, spaceId)
    space.workflows = space.workflows?.filter(w => w.id !== id)
  })
}

export function saveSpace(name: string, id?: string) {
  return writeSpace(name, id)
}

export function importSpace(name: string, snapshot: Snapshot) {
  const { resources } = validateSnapshot(snapshot)
  const items: Item[] = resources.map(resource => {
    const id = crypto.randomUUID()
    if (resource.kind === "site") {
      const url = new URL(resource.origin)
      return { id, name: url.host, kind: "site", url: url.href }
    }
    return { id, name: resource.host, kind: resource.kind, host: resource.host, port: resource.port }
  })
  return writeSpace(name.trim(), undefined, items)
}

function writeSpace(name: string, id?: string, items: Item[] = []) {
  return edit(data => {
    if (!name) throw new Error("Enter a workspace name.")
    if (data.spaces.some(s => s.name.toLowerCase() === name.toLowerCase() && s.id !== id))
      throw new Error("That workspace name is already in use.")
    if (id) workspace(data, id).name = name
    else {
      data.current = crypto.randomUUID()
      data.spaces.push({ id: data.current, name, items })
    }
  })
}

export async function removeSpace(id: string) {
  const handles: string[] = []
  await edit(data => {
    if (data.spaces.length === 1) throw new Error("Create another workspace first.")
    handles.push(...workspace(data, id).items.filter(isLocal).map(item => item.id))
    data.spaces = data.spaces.filter(s => s.id !== id)
    if (id === data.current) data.current = data.spaces[0].id
  })
  if (handles.length) await withHandles(store => handles.forEach(id => store.delete(id)))
}

export async function saveItem(spaceId: string, item: Item, existing = false) {
  if (!item.name) throw new Error("Enter a name.")
  await edit(data => {
    const { items } = workspace(data, spaceId)
    const index = items.findIndex(old => old.id === item.id)
    if (index >= 0) items[index] = item
    else if (existing) throw new Error("This item was removed in another tab.")
    else items.push(item)
  })
}

export async function removeItem(spaceId: string, item: Item) {
  await edit(data => {
    const space = workspace(data, spaceId)
    space.items = space.items.filter(other => other.id !== item.id)
  })
  if (isLocal(item)) await withHandles(store => store.delete(item.id))
}

// Handles are structured clones. File data and paths never enter extension storage.
function withHandles(operate: (store: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("workspace-files", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("handles")
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const tx = db.transaction("handles", "readwrite")
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        operate(tx.objectStore("handles"))
      } catch (e) { reject(e) }
      finally { db.close() }
    }
  })
}

export async function getHandle(id: string) {
  let handle: FileSystemHandleUnion | undefined
  await withHandles(store => {
    const get = store.get(id)
    get.onsuccess = () => { handle = get.result }
  })
  if (!handle) throw new Error("This file is no longer linked. Choose it again from your workspace.")
  return handle
}

export async function addLocal(spaceId: string, folder: boolean) {
  const handle = folder ? await showDirectoryPicker({ mode: "read" }) : (await showOpenFilePicker())[0]
  const item: Local = { id: crypto.randomUUID(), name: handle.name, kind: handle.kind }
  await withHandles(store => store.add(handle, item.id))
  try { await saveItem(spaceId, item) }
  catch (e) {
    await withHandles(store => store.delete(item.id))
    throw e
  }
  await openItem(item)
}

export function siteUrl(value: string): URL {
  const address = value.trim()
  const invalid = new Error("Enter an HTTP or HTTPS address without sign-in details.")
  if (!address || /[\\\s]/.test(address)) throw invalid
  if (/^[./~]/.test(address) || (/^[a-z][a-z\d+.\-]*:/i.test(address) &&
    !/^https?:\/\//i.test(address) && !/^[^:]+:\d+(?:[/?#]|$)/.test(address))) throw invalid
  let parsed: URL
  try {
    parsed = new URL(/^https?:\/\//i.test(address) ? address : "https://" + address)
  } catch { throw invalid }
  if (parsed.username || parsed.password || !/^https?:$/.test(parsed.protocol)) throw invalid
  return parsed
}

export async function openItem(item: Item) {
  const url = item.kind === "site" ? siteUrl(item.url).href : chrome.runtime.getURL("index.html#item=" + item.id)
  return chrome.tabs.create({ url })
}

export function openVault(account = false) {
  return chrome.tabs.create({ url: account ? vaultPage + "#account" : vaultPage })
}
