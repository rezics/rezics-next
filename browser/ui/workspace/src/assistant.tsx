import { createRoot } from "react-dom/client"
import { useEffect, useState } from "react"
import { takeDraft } from "../../agent/omnibox"
import { PanelsTopLeft } from "lucide-react"
import { assistantPage, trustedPage, workspacePage } from "../../../../apps/vault/src/browser-workspace-snapshot"
import { GrantedSites } from "./GrantedSites"
import { Reader } from "./Reader"
import { useTabs } from "./Tabs"
import { useLibrary } from "./library"
import "./style.css"

function Assistant() {
  const { library, error } = useLibrary()
  const tabs = useTabs()
  const [draft, setDraft] = useState<string | undefined | null>(null)
  useEffect(() => { void takeDraft().then(setDraft, () => setDraft(undefined)) }, [])
  // Reader owns the editable question after the first mount. A workspace
  // switch should never restore an earlier draft.
  useEffect(() => {
    if (library && draft != null) setDraft(undefined)
  }, [library, draft])
  if (error || tabs.error) return <p role="alert">{error || tabs.error}</p>
  if (!library || draft === null) return null
  const space = library.spaces.find(s => s.id === library.current) ?? library.spaces[0]
  return <main className="assistant">
    <header>
      <img src="./mark.svg" width="28" height="28" alt="REZICS" />
      <bdi>{space.name}</bdi>
      <button onClick={() => chrome.tabs.create({ url: workspacePage })} title="Open Workspace">
        <PanelsTopLeft />Workspace
      </button>
    </header>
    <Reader key={space.id} space={space} tabs={tabs.tabs} assistant draft={draft} />
    <GrantedSites />
  </main>
}

const root = createRoot(document.getElementById("root")!)
if (trustedPage(assistantPage)) {
  chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).then(
    () => root.render(<Assistant />),
    () => root.render(<p role="alert">Workspace storage is unavailable.</p>),
  )
} else root.render(<p role="alert">Open the assistant from a regular browser window.</p>)
