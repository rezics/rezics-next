import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { RichTextEditor } from '@rezics/editor';
import { type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { LocaleProvider } from '@rezics/ui/locale';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { localizedBehaviorLabels, localizedTableLabels } from '../editor/behavior-labels';
import { localizedEditorEmojiPicker } from '../editor/emoji-picker-labels';
import { localizedFormattingLabels } from '../editor/formatting-labels';
import { localizedEditorPreferences, localizedEditorWorkbench } from '../editor/labels';
import { localizedMediaLabels } from '../editor/media-labels';
import { baseLocale, extractLocaleFromCookie, overwriteGetLocale, toLocale, type Locale } from '../paraglide/runtime.js';
import { deviceDraftViewerMatches, observeDeviceDraftViewerChange } from '../session/device-draft-viewer';
import { deviceDraftCopy } from './device-draft-copy';
import { deviceDraftOfflineScope } from './device-draft-offline-link';
import { DeviceDraftVersions } from './device-draft-versions';
import {
  openStudioDeviceDraft,
  subscribeStudioDeviceDraftQuarantine,
  type StudioDeviceDraftVault,
} from './device-draft-vault';
import type { DeviceDraft, DeviceDraftEntry } from './device-draft';
import { workspaceEditorLabels } from './workspace-language';
import '@rezics/ui/styles.css';
import '@rezics/editor/styles.css';
import './device-draft-offline.css';

const scope = deviceDraftOfflineScope(location.hash);

// The standalone entry has no locale route. Follow the Website's language preference without writing a new one.
function browserLocale(): Locale {
  for (const tag of navigator.languages) {
    const exact = toLocale(tag);
    if (exact) return exact;
    const [language, ...subtags] = tag.toLowerCase().split('-');
    if (language === 'zh') {
      return subtags.some((part) => ['hant', 'tw', 'hk', 'mo'].includes(part)) ? 'zh-Hant' : 'zh-Hans';
    }
    const base = toLocale(language);
    if (base) return base;
  }
  return baseLocale;
}

const locale = extractLocaleFromCookie() ?? browserLocale();
overwriteGetLocale(() => locale);
const copy = deviceDraftCopy[locale];
const editorLanguage = {
  labels: {
    ...localizedBehaviorLabels(),
    ...localizedFormattingLabels(),
    ...localizedMediaLabels(locale),
    ...workspaceEditorLabels(locale),
  },
  preferencesLabels: localizedEditorPreferences(),
  workbenchLabels: localizedEditorWorkbench(),
  tableLabels: localizedTableLabels(),
  emojiPicker: { ...localizedEditorEmojiPicker(), locale: 'en' },
};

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
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{copy.heading}</h1>
      {offline && viewerMatches && !quarantined ? (
        <OfflineDraftUnlock />
      ) : (
        <>
          <p>{offline ? copy.addressUnavailable : copy.online}</p>
          <a href={resume}>{copy.openStudio}</a>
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
        aria-describedby="passphrase-help"
        type="password"
        name="passphrase"
        required
        minLength={12}
        maxLength={512}
        autoComplete="off"
        disabled={status === 'opening'}
      />
      <p id="passphrase-help" className="text-sm text-muted-foreground">
        {copy.offlinePassphraseHelp}
      </p>
      <Button className="ui-control h-auto min-h-10 whitespace-normal py-2" type="submit" disabled={status === 'opening'}>
        {copy.unlock}
      </Button>
      {status ? <p role="status">{status === 'unavailable' ? copy.addressUnavailable : copy[status]}</p> : null}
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
      <p role="status">
        {status === 'unavailable' ? copy.editorUnavailable : status === 'changed' ? copy.editorChanged : copy[status]}
      </p>
      {status === 'unavailable' ? (
        <Button className="ui-control" onClick={() => void save()}>
          {copy.retry}
        </Button>
      ) : null}
      <label htmlFor="offline-draft-title">{copy.title}</label>
      <Input
        className="focus-visible:border-input focus-visible:ring-0"
        id="offline-draft-title"
        value={local.title}
        onChange={(event) => change({ title: event.target.value })}
      />
      <RichTextEditor
        {...editorLanguage}
        value={local.body}
        label={copy.body}
        toolbar="always"
        preset="writing"
        renderImage={() => <span>{copy.image}</span>}
        renderMedia={() => <span>{copy.media}</span>}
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
if (root) {
  document.documentElement.lang = locale;
  document.title = `${copy.heading} · REZICS`;
  createRoot(root).render(
    <LocaleProvider locale={locale}>
      <DraftOfflineApp />
    </LocaleProvider>,
  );
}
