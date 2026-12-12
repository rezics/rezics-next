import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { RichTextEditor } from '@rezics/editor';
import { type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { deviceDraftViewerMatches, observeDeviceDraftViewerChange } from '../session/device-draft-viewer';
import { deviceDraftOfflineScope } from './device-draft-offline-link';
import { DeviceDraftVersions, deviceDraftCopy as copy } from './device-draft-versions';
import {
  openStudioDeviceDraft,
  subscribeStudioDeviceDraftQuarantine,
  type StudioDeviceDraftVault,
} from './device-draft-vault';
import type { DeviceDraft, DeviceDraftEntry } from './device-draft';
import '@rezics/ui/styles.css';
import '@rezics/editor/styles.css';
import './device-draft-offline.css';

const scope = deviceDraftOfflineScope(location.hash);

function subscribeConnectivity(change: () => void) {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
}

function DraftOfflineApp() {
  const offline = useSyncExternalStore(subscribeConnectivity, () => navigator.onLine === false);
  const viewerMatches = useSyncExternalStore(observeDeviceDraftViewerChange, () =>
    Boolean(scope && deviceDraftViewerMatches(scope.accountId, scope.authorizationEpoch)),
  );
  const [quarantined, setQuarantined] = useState(false);
  useEffect(() => (scope ? subscribeStudioDeviceDraftQuarantine(scope, () => setQuarantined(true)) : undefined), []);
  const resume =
    scope && scope.projectId === scope.accountId
      ? '/studio?' + new URLSearchParams({ postId: scope.postId })
      : scope
        ? '/studio?' + new URLSearchParams({ catalogueId: scope.projectId, points: '1' })
        : '/studio';
  return (
    <main>
      <h1>{copy.heading}</h1>
      {offline && viewerMatches && !quarantined ? (
        <OfflineDraftUnlock />
      ) : (
        <>
          {offline ? (
            <p>This offline draft address is unavailable.</p>
          ) : (
            <p>Open Studio to verify your current account and compare the latest saved draft.</p>
          )}
          <a href={resume}>Open Studio</a>
        </>
      )}
    </main>
  );
}

type Opened = { entry: DeviceDraftEntry; vault: StudioDeviceDraftVault };
function OfflineDraftUnlock() {
  const [opened, setOpened] = useState<Opened>();
  const [status, setStatus] = useState<'opening' | 'locked' | 'unavailable'>();
  const request = useRef<AbortController | null>(null);
  const vault = useRef<StudioDeviceDraftVault | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      vault.current?.close();
    },
    [],
  );
  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !scope ||
      request.current ||
      navigator.onLine !== false ||
      !deviceDraftViewerMatches(scope.accountId, scope.authorizationEpoch)
    )
      return;
    const form = event.currentTarget;
    const passphrase = new FormData(form).get('passphrase');
    if (typeof passphrase !== 'string') return;
    form.reset();
    const pending = new AbortController();
    request.current = pending;
    setStatus('opening');
    try {
      const result = await openStudioDeviceDraft(scope, passphrase, pending.signal);
      if (result.state === 'ready') {
        if (
          result.entry &&
          !pending.signal.aborted &&
          navigator.onLine === false &&
          deviceDraftViewerMatches(scope.accountId, scope.authorizationEpoch)
        ) {
          vault.current = result.vault;
          setOpened({ entry: result.entry, vault: result.vault });
          return;
        }
        result.vault.close();
      }
      if (!pending.signal.aborted) setStatus(result.state === 'locked' ? 'locked' : 'unavailable');
    } finally {
      request.current = null;
    }
  }
  if (opened) return <OfflineDraftEditor {...opened} />;
  return (
    <form onSubmit={(event) => void unlock(event)}>
      <label htmlFor="passphrase">{copy.passphrase}</label>
      <Input
        id="passphrase"
        type="password"
        name="passphrase"
        required
        minLength={12}
        maxLength={512}
        autoComplete="off"
        disabled={status === 'opening'}
      />
      <Button className="ui-control" type="submit" disabled={status === 'opening'}>
        {copy.unlock}
      </Button>
      {status ? <p role="status">{copy[status]}</p> : null}
    </form>
  );
}

function mediaIds(body: DocumentSnapshot) {
  const ids = new Set<string>();
  const inspect = (node: DocumentNode) => {
    if (node.type === 'image' && typeof node.attrs?.src === 'string') ids.add(node.attrs.src);
    node.content?.forEach(inspect);
  };
  inspect(body.doc);
  return [...ids];
}

function OfflineDraftEditor({ entry, vault }: Opened) {
  const [local, setLocal] = useState(entry.draft.local);
  const currentLocal = useRef(local);
  const token = useRef(entry.token);
  const queued = useRef<DeviceDraft['local'] | null>(null);
  const writing = useRef(false);
  const pendingSnapshot = useRef(false);
  const [status, setStatus] = useState<'offline' | 'saving' | 'changed' | 'unavailable'>('offline');
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const active = new AbortController();
    lifetime.current = active;
    const protect = (event: BeforeUnloadEvent) => {
      if (!writing.current && !queued.current && !pendingSnapshot.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', protect);
    return () => {
      active.abort();
      window.removeEventListener('beforeunload', protect);
    };
  }, []);
  async function save() {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || writing.current) return;
    writing.current = true;
    while (queued.current && !signal.aborted && navigator.onLine === false) {
      const pending = queued.current;
      queued.current = null;
      setStatus('saving');
      const result = await vault.write({ ...entry.draft, local: pending }, token.current, signal);
      if (result.state !== 'saved') {
        queued.current ??= pending;
        if (!signal.aborted) setStatus(result.state === 'changed' ? 'changed' : 'unavailable');
        writing.current = false;
        return;
      }
      token.current = result.token;
    }
    writing.current = false;
    if (!signal.aborted) setStatus('offline');
  }
  function change(patch: Partial<DeviceDraft['local']>) {
    const next = { ...currentLocal.current, ...patch };
    currentLocal.current = next;
    setLocal(next);
    queued.current = next;
    if (status !== 'changed') void save();
  }
  return (
    <section>
      <p role="status">{copy[status]}</p>
      {status === 'unavailable' ? <Button className="ui-control" onClick={() => void save()}>{copy.retry}</Button> : null}
      <label htmlFor="offline-draft-title">Draft title</label>
      <Input id="offline-draft-title" value={local.title} onChange={(event) => change({ title: event.target.value })} />
      <RichTextEditor
        value={local.body}
        label="Draft body"
        toolbar="always"
        preset="writing"
        renderImage={() => <span>Image unavailable offline</span>}
        renderMedia={() => <span>Media unavailable offline</span>}
        onSnapshotPending={() => {
          pendingSnapshot.current = true;
          setStatus('saving');
        }}
        onSnapshotError={() => {
          setStatus('unavailable');
        }}
        onChange={(body) => {
          pendingSnapshot.current = false;
          change({ body, mediaIds: mediaIds(body) });
        }}
      />
      <DeviceDraftVersions draft={entry.draft} local={local} />
    </section>
  );
}

const root = document.getElementById('studio-offline');
if (root) createRoot(root).render(<DraftOfflineApp />);
