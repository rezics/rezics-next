import { ReaderDrafts } from './ReaderDrafts';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { errorText, isLocal, isServer, readLibrary, useLibrary } from './library';
import { Workspace } from './Workspace';
import { WorkspaceAccount } from './WorkspaceAccount';
import './style.css';

const container = document.getElementById('root')!;
const root = createRoot(container);

function NewTab({ updates }: { updates: boolean }) {
  const { library, error } = useLibrary();
  const [openUpdates, setOpenUpdates] = useState(updates);
  useEffect(() => {
    if (library && openUpdates) setOpenUpdates(false);
  }, [library, openUpdates]);
  if (error)
    return (
      <main className="viewer" role="alert">
        {error}
      </main>
    );
  if (!library) return null;
  const space = library.spaces.find((s) => s.id === library.current) ?? library.spaces[0];
  return (
    <ReaderDrafts spaces={library.spaces}>
      <Workspace space={space} spaces={library.spaces} openUpdates={openUpdates} />
    </ReaderDrafts>
  );
}

async function start() {
  await globalThis.chrome?.storage?.local?.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const route = location.hash;
  if (route === '#pick') {
    const { LocalTab } = await import('./LocalTab');
    root.render(<LocalTab />);
    return;
  }
  const noteId = /^#note=([a-f\d-]{36})$/.exec(route)?.[1];
  const accountId = /^#research=([a-f\d-]{36})$/.exec(route)?.[1];
  if (accountId) {
    const { NoteTab } = await import('./NoteTab');
    root.render(
      <WorkspaceAccount>
        <NoteTab id={accountId} personal />
      </WorkspaceAccount>,
    );
    return;
  }
  if (noteId) {
    const { NoteTab } = await import('./NoteTab');
    root.render(<NoteTab id={noteId} />);
    return;
  }
  const id = /^#item=([a-f\d-]{36})$/.exec(route)?.[1];
  if (!id) {
    root.render(<NewTab updates={route === '#updates'} />);
    return;
  }
  // Routes carry only an opaque identifier. No authority or connection parameters come from URLs.
  const { spaces } = await readLibrary();
  const item = spaces
    .flatMap((s) => [...s.items, ...(s.following?.flatMap((source) => source.items) ?? [])])
    .find((i) => i.id === id);
  if (!item || item.kind === 'site') throw new Error('This workspace link no longer exists.');
  document.title = item.name + ' · REZICS Browser';
  if (isLocal(item)) {
    const { LocalTab } = await import('./LocalTab');
    const owner = spaces.find((space) => space.items.includes(item));
    root.render(<LocalTab item={item} spaceId={owner?.id} review={location.search === '?review'} />);
  } else if (isServer(item)) {
    const { RemoteTab } = await import('../remote/RemoteTab');
    container.className = 'remote-root';
    root.render(<RemoteTab initial={item} />);
  }
}

start().catch((e) =>
  root.render(
    <main className="viewer">
      <h1>Unable to open tab</h1>
      <p role="alert">{errorText(e)}</p>
      <a href="./index.html">Return to workspace</a>
    </main>,
  ),
);
