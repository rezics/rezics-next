import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { PresenceActivity, PresencePreferences, PresenceTopic, PresenceView } from '@rezics/operations/presence';
import { defaultPresencePreferences } from '@rezics/operations/presence-policy';
import { createPresenceClient, type PresenceClient, type PrivacyState } from './client';

type Preview = {
  entries: readonly { topic: PresenceTopic; value: PresenceView }[];
  preferences?: PresencePreferences;
};
type Source = { client?: PresenceClient; preview?: Preview; change?: (value: PresencePreferences) => void };
const Context = createContext<Source>({});
const empty = () => undefined;
const noop = () => {};
const disabled: PrivacyState = { status: 'unavailable', value: undefined };

export function PresenceProvider({
  subject,
  csrfToken,
  current,
  children,
}: {
  subject: string | null;
  csrfToken: string | null;
  current: () => boolean;
  children: ReactNode;
}) {
  const source = useMemo<Source>(
    () => (subject && csrfToken ? { client: createPresenceClient(subject, csrfToken, current) } : {}),
    [subject, csrfToken, current],
  );
  useEffect(() => source.client?.start(), [source]);
  return <Context value={source}>{children}</Context>;
}

/** Storybook supplies explicit, local data without opening a connection or changing the current account. */
export function PresencePreview({ children, entries, preferences }: Preview & { children: ReactNode }) {
  const [value, change] = useState(preferences ?? defaultPresencePreferences);
  return <Context value={{ preview: { entries, preferences: value }, change }}>{children}</Context>;
}

function keyOf(value: PresenceActivity | PresenceTopic | null) {
  return value && JSON.stringify(value, Object.keys(value).sort());
}

export function usePresence(topic: PresenceTopic | null): PresenceView | undefined {
  const { client, preview } = useContext(Context);
  const key = keyOf(topic);
  const subscribe = useCallback(
    (listener: () => void) => (client && key ? client.watch(key, listener) : noop),
    [client, key],
  );
  const read = useCallback(() => (key && client ? client.view(key) : undefined), [key, client]);
  const live = useSyncExternalStore(subscribe, read, empty);
  return preview?.entries.find((entry) => keyOf(entry.topic) === key)?.value ?? live;
}

export function useActivity(activity: PresenceActivity | null) {
  const { client } = useContext(Context);
  const key = keyOf(activity);
  useEffect(() => (client && key ? client.enter(key) : undefined), [client, key]);
}

/** Only call touch from a user edit. Loading, focusing or restoring a draft is silent. */
export function useTransientActivity(activity: PresenceActivity | null) {
  const { client } = useContext(Context);
  const key = keyOf(activity);
  const idle = activity?.kind === 'conversation.typing' ? 5000 : activity?.kind === 'post.editing' ? 30000 : 9000;
  const session = useMemo(() => {
    let leave: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      leave?.();
      leave = undefined;
    };
    function touch() {
      if (!client || !key || document.hidden) return;
      leave ??= client.enter(key);
      clearTimeout(timer);
      timer = setTimeout(stop, idle);
    }
    return { touch, stop };
  }, [key, client, idle]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) session.stop();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', session.stop);
    return () => {
      session.stop();
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', session.stop);
    };
  }, [session]);
  return session;
}

export function useThreadWake(threadId: string | null, callback: (postId: string) => void) {
  const { client } = useContext(Context);
  const view = usePresence(threadId ? { kind: 'thread.viewing', threadId } : null);
  const latest = view?.latestPostId;
  const at = view?.latestPostAt;
  const seen = useRef<{ threadId: string | null; client: PresenceClient | undefined; position?: string } | null>(null);
  useEffect(() => {
    if (!seen.current || seen.current.threadId !== threadId || seen.current.client !== client)
      seen.current = { threadId, client };
    if (latest === undefined || (latest && !at)) return;
    // Content orders replies by UTC contribution time and ID. Removing a reply can only move backwards.
    const position = latest ? at + '/' + latest : '';
    const previous = seen.current.position;
    if (previous !== undefined && position <= previous) return;
    seen.current.position = position;
    if (previous !== undefined && latest) callback(latest);
  }, [latest, at, threadId, client, callback]);
  return latest;
}

export function usePresencePreferences() {
  const { client, preview, change } = useContext(Context);
  const state = useSyncExternalStore(
    client?.subscribePreferences ?? (() => noop),
    client?.preferences ?? (() => disabled),
    () => disabled,
  );
  const save = useCallback(
    async (value: PresencePreferences) => {
      if (change) {
        change(value);
        return true;
      }
      return client?.save(value) ?? false;
    },
    [client, change],
  );
  return {
    ...(preview ? { value: preview.preferences, status: 'ready' as const } : state),
    save,
    reload: client?.reload ?? noop,
  };
}

export function useDeliveryWake(kind: 'inbox' | 'message', callback: () => void) {
  const { client } = useContext(Context);
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  }, [callback]);
  useEffect(() => client?.onWake(kind, () => latest.current()), [client, kind]);
}

export function useMessageWait() {
  return useContext(Context).client?.waitForMessage;
}
