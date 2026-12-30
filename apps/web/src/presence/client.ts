import type {
  PresenceActivity,
  PresencePreferences,
  PresencePreferenceState,
  PresenceSnapshot,
  PresenceTopic,
  PresenceView,
} from '@rezics/operations/presence';
import { selectPresenceTopics } from '@rezics/operations/presence-policy';
import { presenceTransport } from './transport';

type Listener = () => void;
type Timer = ReturnType<typeof setTimeout>;
type Wake = 'inbox' | 'message';
export type PrivacyState = {
  status: 'loading' | 'ready' | 'saving' | 'unavailable';
  value: PresencePreferences | undefined;
};
export type PresenceClient = ReturnType<typeof createPresenceClient>;

function add<T>(map: Map<string, Set<T>>, key: string, item: T) {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  set.add(item);
  return () => {
    set.delete(item);
    if (!set.size) map.delete(key);
  };
}

/** One connection per mounted reader. Components register intent without owning clocks or credentials. */
export function createPresenceClient(subject: string, csrf: string, current: () => boolean) {
  const transport = presenceTransport(subject, csrf);
  const activities = new Map<string, Set<symbol>>();
  const watches = new Map<string, Set<Listener>>();
  const views = new Map<string, PresenceView>();
  const wakes = new Map<string, Set<Listener>>();
  const preferenceListeners = new Set<Listener>();
  let state: PrivacyState = { status: 'loading', value: undefined };
  let version: number | undefined;
  let clientId: string;
  let sequence = 0;
  let stream: AbortController | undefined;
  let preference: AbortController | undefined;
  let publish: AbortController | undefined;
  let reconnect: Timer | undefined;
  let selection: Timer | undefined;
  let lastInbox = 0;
  let heartbeat: Timer | undefined;
  let watchdog: Timer | undefined;
  let active = false;
  let mounted = false;
  let connected = false;
  let backoff = 1000;
  let lastAction = 0;
  let pendingMessage = false;
  let published = false;
  const live = () => active && mounted && current();

  function notify(key: string) {
    for (const callback of watches.get(key) ?? []) callback();
  }

  function clear() {
    for (const key of views.keys()) {
      views.delete(key);
      notify(key);
    }
  }

  function refreshPrivacy(next: PrivacyState) {
    state = next;
    for (const callback of preferenceListeners) callback();
  }

  async function readOrSave(value?: PresencePreferences) {
    if (!mounted || !current() || (value && (version === undefined || state.status === 'saving'))) return false;
    preference?.abort();
    const request = new AbortController();
    preference = request;
    refreshPrivacy({ status: value ? 'saving' : 'loading', value: state.value });
    try {
      const response = await transport.call(
        'preferences',
        value ? { version, value } : null,
        AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
      );
      const result = (await response.json()) as PresencePreferenceState;
      if (request.signal.aborted || !current()) return false;
      version = result.version;
      refreshPrivacy({ status: 'ready', value: result.value });
      if (value) {
        clear();
        scheduleReport();
        scheduleStream();
      }
      return true;
    } catch {
      if (request.signal.aborted || !current()) return false;
      version = undefined;
      refreshPrivacy({ status: 'unavailable', value: undefined });
      return false;
    }
  }

  function reload() {
    void readOrSave();
  }
  function subscribePreferences(listener: Listener) {
    preferenceListeners.add(listener);
    if (preferenceListeners.size === 1 && mounted) reload();
    return () => {
      preferenceListeners.delete(listener);
    };
  }

  function report() {
    if (!live()) return;
    const leases: PresenceActivity[] = [];
    // A visible page goes idle even when the browser keeps its network connection open.
    if (Date.now() - lastAction < 120000) {
      leases.push({ kind: 'online' });
      const kinds = new Set(['online']);
      for (const key of [...activities.keys()].reverse()) {
        const activity = JSON.parse(key) as PresenceActivity;
        if (kinds.has(activity.kind)) continue;
        kinds.add(activity.kind);
        leases.push(activity);
      }
    }
    if (!leases.length && !published) return;
    publish?.abort();
    publish = new AbortController();
    published = leases.length > 0;
    const interval = leases.some((a) => a.kind === 'conversation.typing')
      ? 3000
      : leases.some((a) => a.kind === 'thread.replying')
        ? 5000
        : leases.some((a) => a.kind === 'post.editing')
          ? 10000
          : 30000;
    void transport
      .call(
        'heartbeat',
        { clientId, sequence: ++sequence, activities: leases },
        AbortSignal.any([publish.signal, AbortSignal.timeout(5000)]),
      )
      .catch(() => {});
    if (published) heartbeat = setTimeout(report, interval);
  }

  function scheduleReport() {
    clearTimeout(heartbeat);
    if (live()) heartbeat = setTimeout(report, 80);
  }

  function enter(key: string) {
    const leave = add(activities, key, Symbol());
    scheduleReport();
    return () => {
      leave();
      scheduleReport();
    };
  }

  function onWake(kind: Wake, listener: Listener) {
    return add(wakes, kind, listener);
  }
  function wake(kind: Wake) {
    if (kind === 'message') pendingMessage = true;
    if (kind === 'inbox') lastInbox = Date.now();
    for (const callback of wakes.get(kind) ?? []) callback();
  }

  /** Fall back to the durable poll whenever the SSE connection isn't healthy. */
  async function waitForMessage(signal: AbortSignal) {
    if (!connected || signal.aborted) return false;
    if (!pendingMessage) {
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          release();
          signal.removeEventListener('abort', done);
          resolve();
        };
        const timer = setTimeout(done, 15000);
        const release = onWake('message', done);
        signal.addEventListener('abort', done, { once: true });
      });
    }
    pendingMessage = false;
    return connected;
  }

  function watch(key: string, listener: Listener) {
    const first = !watches.has(key);
    const leave = add(watches, key, listener);
    if (first) updateSelection();
    return () => {
      leave();
      if (!watches.has(key)) {
        views.delete(key);
        updateSelection();
      }
    };
  }

  function disconnect() {
    connected = false;
    clearTimeout(watchdog);
    clearTimeout(reconnect);
    clearTimeout(selection);
    selection = undefined;
    stream?.abort();
    stream = undefined;
  }

  function updateSelection() {
    // Keep receiving private wakes during a scroll. Replace a moving window at most once a second.
    if (!live() || selection || !connected) return;
    selection = setTimeout(scheduleStream, 900);
  }

  function scheduleStream() {
    disconnect();
    if (live()) reconnect = setTimeout(connect, 150);
  }

  function apply(keys: string[], snapshot: PresenceSnapshot) {
    if (snapshot.views.length !== keys.length) throw new Error('Incomplete Presence snapshot');
    keys.forEach((key, index) => {
      const view = snapshot.views[index];
      if (!watches.has(key)) return;
      if (view) views.set(key, view);
      else views.delete(key);
      notify(key);
    });
  }

  async function connect() {
    if (!live()) return;
    clearTimeout(selection);
    selection = undefined;
    const topics = selectPresenceTopics([...watches.keys()].map((key) => JSON.parse(key) as PresenceTopic));
    const keys = topics.map((topic) => JSON.stringify(topic));
    const selected = new Set(keys);
    for (const key of views.keys()) {
      if (selected.has(key)) continue;
      views.delete(key);
      notify(key);
    }
    let controller = new AbortController();
    const started = Date.now();
    stream = controller;
    const valid = () => controller === stream && live();
    const arm = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        if (valid()) controller.abort();
      }, 26000);
    };
    arm();
    try {
      await transport.listen({ topics }, controller.signal, (event) => {
        if (!valid()) return;
        arm();
        if (event.kind === 'snapshot') {
          apply(keys, event.data);
          if (!connected) {
            connected = true;
            backoff = 1000;
            // A lost notification may have coincided with a replacement connection.
            if (lastInbox && Date.now() - lastInbox >= 45000) wake('inbox');
            if (!lastInbox) lastInbox = Date.now();
            wake('message');
            const currentTopics = selectPresenceTopics(
              [...watches.keys()].map((key) => JSON.parse(key) as PresenceTopic),
            );
            if (JSON.stringify(topics) !== JSON.stringify(currentTopics)) updateSelection();
          }
        } else if (event.kind === 'privacy') {
          if (preferenceListeners.size && state.status !== 'saving') reload();
          scheduleReport();
        } else if (event.kind === 'message' || event.kind === 'inbox') wake(event.kind);
      });
      if (!connected || controller.signal.aborted || Date.now() - started < 30000)
        throw new Error('Interrupted presence stream');
    } catch {
      if (!valid()) return;
      connected = false;
      clearTimeout(watchdog);
      clear();
      controller = new AbortController();
      stream = controller;
      // A proxy can buffer or refuse streaming while ordinary private reads still work.
      if (keys.length) {
        try {
          const result = await transport.call(
            'snapshot',
            { topics },
            AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          );
          const data = (await result.json()) as PresenceSnapshot;
          if (valid()) apply(keys, data);
        } catch {
          /* Optional decorations disappear while the owner is unavailable. */
        }
      }
    } finally {
      if (valid()) {
        const healthy = connected;
        connected = false;
        clearTimeout(watchdog);
        const delay = healthy ? 100 : Math.random() * 500 + backoff;
        if (!healthy) backoff = Math.min(15000, backoff * 2);
        reconnect = setTimeout(connect, delay);
      }
    }
  }

  function pause() {
    if (!active) return;
    active = false;
    disconnect();
    clearTimeout(heartbeat);
    publish?.abort();
    if (published && current()) {
      void transport.call('leave', { clientId, sequence: ++sequence }, AbortSignal.timeout(4000), true).catch(() => {});
    }
    published = false;
    clear();
    wake('message');
  }
  function resume() {
    if (document.hidden || navigator.onLine === false || !current()) {
      pause();
      return;
    }
    if (active) return;
    active = true;
    lastAction = Date.now();
    scheduleReport();
    scheduleStream();
    if (preferenceListeners.size) reload();
  }
  function interaction() {
    lastAction = Date.now();
    if (!published && live()) scheduleReport();
  }
  function start() {
    mounted = true;
    clientId = crypto.randomUUID();
    const lifetime = new AbortController();
    const { signal } = lifetime;
    document.addEventListener('visibilitychange', resume, { signal });
    for (const event of ['pageshow', 'online']) window.addEventListener(event, resume, { signal });
    for (const event of ['pagehide', 'offline']) window.addEventListener(event, pause, { signal });
    for (const event of ['keydown', 'pointerdown', 'scroll', 'input'])
      document.addEventListener(event, interaction, { signal, passive: true, capture: true });
    resume();
    return () => {
      mounted = false;
      lifetime.abort();
      preference?.abort();
      pause();
    };
  }
  return {
    start,
    watch,
    enter,
    onWake,
    waitForMessage,
    view: (key: string) => (current() ? views.get(key) : undefined),
    subscribePreferences,
    preferences: () => state,
    reload,
    save: (value: PresencePreferences) => readOrSave(value),
  };
}
