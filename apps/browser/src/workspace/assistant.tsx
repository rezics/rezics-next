import { WorkspacePanel } from './WorkspacePanel';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { takeDraft } from '../agent/omnibox';
import { assistantPage, trustedPage } from '@rezics/browser-contract/workspace';
import { useLibrary } from './library';
import './style.css';

function Assistant() {
  const { library, error } = useLibrary();
  const space = library?.spaces.find((s) => s.id === library.current) ?? library?.spaces[0];
  const [draft, setDraft] = useState<string | undefined | null>(null);
  useEffect(() => {
    void takeDraft().then(setDraft, () => setDraft(undefined));
  }, []);
  // Deliver the omnibox input once. The page then owns a draft per workspace.
  useEffect(() => {
    if (library && draft != null) setDraft(undefined);
  }, [library, draft]);
  if (error) return <p role="alert">{error}</p>;
  if (!library || !space || draft === null) return null;
  return <WorkspacePanel space={space} spaces={library.spaces} draft={draft} />;
}

const root = createRoot(document.getElementById('root')!);
if (trustedPage(assistantPage)) {
  chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).then(
    () => root.render(<Assistant />),
    () => root.render(<p role="alert">Workspace storage is unavailable.</p>),
  );
} else root.render(<p role="alert">Open the assistant from a regular browser window.</p>);
