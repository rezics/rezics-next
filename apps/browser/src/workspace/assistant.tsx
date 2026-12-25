import { RezicsMark } from '@rezics/ui/rezics-mark';
import { Button } from '@rezics/ui/shadcn/button';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { openReaderTab } from '../agent/reader-tabs';
import { takeDraft } from '../agent/omnibox';
import { PanelsTopLeft } from 'lucide-react';
import { assistantPage, trustedPage } from '@rezics/browser-contract/workspace';
import { Reader } from './Reader';
import { ReaderDrafts } from './ReaderDrafts';
import { useTabs } from './Tabs';
import { useLibrary } from './library';
import './style.css';

function Assistant() {
  const { library, error } = useLibrary();
  const space = library?.spaces.find((s) => s.id === library.current) ?? library?.spaces[0];
  const tabs = useTabs(space, library?.spaces);
  const [draft, setDraft] = useState<string | undefined | null>(null);
  useEffect(() => {
    void takeDraft().then(setDraft, () => setDraft(undefined));
  }, []);
  // Deliver the omnibox input once. The page then owns a draft per workspace.
  useEffect(() => {
    if (library && draft != null) setDraft(undefined);
  }, [library, draft]);
  if (error || tabs.error) return <p role="alert">{error || tabs.error}</p>;
  if (!library || !space || draft === null) return null;
  return (
    <main className="assistant">
      <header>
        <RezicsMark product="browser" />
        <bdi>{space.name}</bdi>
        <Button
          variant="outline"
          className="ui-control"
          onClick={() => void openReaderTab('workspace')}
          title="Open Workspace"
        >
          <PanelsTopLeft />
          Workspace
        </Button>
      </header>
      <ReaderDrafts spaces={library.spaces}>
        <Reader key={space.id} space={space} tabs={tabs.tabs} assistant draft={draft} />
      </ReaderDrafts>
    </main>
  );
}

const root = createRoot(document.getElementById('root')!);
if (trustedPage(assistantPage)) {
  chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).then(
    () => root.render(<Assistant />),
    () => root.render(<p role="alert">Workspace storage is unavailable.</p>),
  );
} else root.render(<p role="alert">Open the assistant from a regular browser window.</p>);
