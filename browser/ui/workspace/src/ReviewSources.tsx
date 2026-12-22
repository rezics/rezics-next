import { useState } from "react"
import { assistantPage, requireGesture, workspacePage } from "../../../../apps/vault/src/browser-workspace-snapshot"
import { Dialog, field } from "./common"

export function ReviewSources({ urls, external = false, save, close }: {
  urls: string[]
  external?: boolean
  save: (name: string, links: string[]) => Promise<void>
  close: () => void
}) {
  const [name, rename] = useState("")
  const [selected, choose] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const links = urls.filter(url => selected.includes(url))
  return <Dialog title="Save sources" close={close} disabled={!links.length || !name.trim()}
    label={links.length ? "Save selected (" + links.length + ")" : "Save selected"} save={async (data, event) => {
      requireGesture(event, !external && location.href === assistantPage ? assistantPage : workspacePage)
      setPending(true)
      try { await save(field(data, "name"), links) }
      finally { setPending(false) }
    }}>
    <p>Choose public links to keep in this profile. Saving keeps the full address without opening the page.</p>
    {external && <p>The requesting agent gets confirmation only. Your selection and workspace name stay private.</p>}
    <label>New workspace name<input name="name" required maxLength={60} autoComplete="off" value={name}
      disabled={pending} onChange={event => rename(event.target.value)} /></label>
    <div className="source-links">
      {urls.map(url => <label key={url}>
        <input type="checkbox" checked={selected.includes(url)} disabled={pending}
          onChange={event => choose(event.target.checked ? [...selected, url] : selected.filter(s => s !== url))} />
        <bdi dir="ltr">{url}</bdi>
      </label>)}
    </div>
  </Dialog>
}
