import { Dialog, field } from "./common"
import {
  removeItem, removeSpace, saveItem, saveSpace, siteUrl, type Item, type Local,
  type Server, type Site, type Workspace,
} from "./library"

export type Editor =
  | { kind: "workspace"; mode: "create" | "rename" | "remove" }
  | { kind: "site"; item?: Site; url?: string; name?: string }
  | { kind: "server"; item?: Server }
  | { kind: "local"; item: Local }
  | { kind: "remove"; item: Item }

function validHost(host: string) {
  if (/^[a-f\d:]+$/i.test(host) && host.includes(":")) {
    try { return new URL("https://[" + host + "]").hostname !== "" }
    catch { return false }
  }
  return host.length <= 253 && host.split(".").every(label =>
    /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
}

export function Editors({ editor, space, close }: { editor: Editor; space: Workspace; close: () => void }) {
  if (editor.kind === "workspace") {
    if (editor.mode === "remove")
      return <Dialog title="Remove workspace?" close={close} danger label="Remove" save={() => removeSpace(space.id)}>
        <p>Remove “<bdi>{space.name}</bdi>” and its saved links from this profile? Open tabs and files on disk stay intact.</p>
      </Dialog>
    const create = editor.mode === "create"
    return <Dialog title={create ? "New workspace" : "Rename workspace"} close={close}
      save={data => saveSpace(field(data, "name"), create ? undefined : space.id)}>
      <label>Name<input name="name" required maxLength={60} defaultValue={create ? "" : space.name} /></label>
    </Dialog>
  }

  const item = editor.item
  if (editor.kind === "remove")
    return <Dialog title="Remove from workspace?" close={close} danger label="Remove"
      save={() => removeItem(space.id, editor.item)}>
      <p>Remove “<bdi>{editor.item.name}</bdi>” from <bdi>{space.name}</bdi>? This only removes the saved link.</p>
    </Dialog>
  if (editor.kind === "local")
    return <Dialog title="Rename file link" close={close}
      save={data => saveItem(space.id, { ...editor.item, name: field(data, "name") }, true)}>
      <label>Display name<input name="name" required maxLength={120} defaultValue={editor.item.name} /></label>
    </Dialog>
  if (editor.kind === "site")
    return <Dialog title={item ? "Edit pinned site" : "Pin a site"} close={close}
      label={item ? "Save" : "Pin site"} save={async data => {
        const url = siteUrl(field(data, "url"))
        return saveItem(space.id, {
          id: item?.id ?? crypto.randomUUID(), kind: "site", url: url.href, name: field(data, "name") || url.host,
        }, !!item)
      }}>
      <label>Address<input name="url" inputMode="url" autoComplete="off" required maxLength={4096}
        placeholder="example.com" defaultValue={editor.item?.url ?? editor.url} /></label>
      <label>Name<input name="name" maxLength={120} placeholder="Use site address"
        defaultValue={editor.item?.name ?? editor.name?.slice(0, 120)} /></label>
      <p>Save a public address without passwords or access tokens.</p>
    </Dialog>
  return <Dialog title={item ? "Edit server" : "Add a server"} close={close} save={async data => {
    const host = field(data, "host")
    const username = field(data, "username")
    const port = Number(field(data, "port"))
    if (!validHost(host)) throw new Error("Enter a hostname or IP address without a protocol or port.")
    if (!/^(?!-)[a-z\d_.-]{1,64}$/i.test(username)) throw new Error("Enter a valid server username.")
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Enter a port from 1 to 65535.")
    return saveItem(space.id, {
      id: item?.id ?? crypto.randomUUID(), kind: field(data, "mode") === "sftp" ? "sftp" : "ssh",
      name: field(data, "name") || host, host, username, port,
    }, !!item)
  }}>
    <label>Name<input name="name" maxLength={120} placeholder="Use host name" defaultValue={item?.name} /></label>
    <label>Open in
      <select name="mode" defaultValue={editor.item?.kind ?? "ssh"}>
        <option value="ssh">SSH terminal</option>
        <option value="sftp">SFTP files</option>
      </select>
    </label>
    <div className="split">
      <label>Host<input name="host" required autoComplete="off" maxLength={253} autoCapitalize="none"
        spellCheck={false} placeholder="server.example.com" defaultValue={editor.item?.host} /></label>
      <label>Port<input name="port" required type="number" min={1} max={65535} defaultValue={editor.item?.port ?? 22} /></label>
    </div>
    <label>Username<input name="username" required autoComplete="off" maxLength={64}
      autoCapitalize="none" spellCheck={false} defaultValue={editor.item?.username} /></label>
    <p>Only connection details are saved. Open the server tab to connect.</p>
  </Dialog>
}
