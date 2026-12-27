import { decodePreferenceValues, isSidebarSettings, type SidebarSettings } from '@rezics/client';
import { editorPreferencesEqual, mergeEditorPreferences } from '@rezics/editor/preferences';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { mergeStoryNotifications, settingsPreferencePage } from './settings-notifications';
import { mergeStoryShelf } from './shelf-preference-patch';
import recording from '../recorded/settings-preferences.json';
import {
  parseNotificationChange,
  parsePreferenceChange,
  shelfAdviceFor,
  type NotificationPatch,
  type PreferenceChange,
  type ReadingPreferences,
  type SettingsPage,
} from '../../settings/preferences';
import { readingAdviceFor, type ReadingIO } from '../../settings/reading-preferences';

type StoryPreferences = ReadingPreferences & { sidebar?: SidebarSettings | null };
type StoryChange = PreferenceChange & Pick<StoryPreferences, 'sidebar'> & { notifications?: NotificationPatch };

function preferenceAdvice(values: ReadingPreferences) {
  return {
    ...readingAdviceFor(values),
    ...(values.shelf === undefined ? {} : { shelfAdvice: shelfAdviceFor(values.shelf) }),
  };
}

export type ReadingScenario = 'default' | 'delayed' | 'lost' | 'conflict' | 'unavailable' | 'closed' | 'denied';

/** Interface-only account preference responses, including historical receipts and an independent current version. */
export function readingFixture(
  scenario: ReadingScenario = 'default',
  namespaces: Pick<StoryPreferences, 'editor' | 'shelf' | 'sidebar'> = {},
  base: Pick<ReadingPreferences, 'spoilerLevel' | 'suitability' | 'version'> = {
    spoilerLevel: 0,
    suitability: 'blur',
    version: 0,
  },
) {
  const initial: StoryPreferences = { ...base, ...structuredClone(namespaces) };
  initial.advice = preferenceAdvice(initial);
  let current: StoryPreferences = { ...initial };
  let notifications = { ...recording.notifications };
  const receipts = new Map<
    string,
    {
      input: string;
      preferences: ReadingPreferences;
      notifications: typeof notifications;
    }
  >();
  const calls: Readonly<PreferenceChange>[] = [];
  let reads = 0;
  let nextRead: { result: SettingsPage; ready: Promise<void> } | undefined;
  let release = () => {};
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  const io: ReadingIO = {
    async save(input: Readonly<StoryChange>) {
      calls.push(input);
      if (scenario === 'closed')
        return { ok: false, reason: 'closed', failure: { status: 403, code: 'platform_closed' } };
      if (scenario === 'denied') return { ok: false, reason: 'forbidden', failure: { status: 403, code: 'forbidden' } };
      const prior = receipts.get(input.idempotencyKey);
      if (prior)
        return prior.input === JSON.stringify(input)
          ? { ok: true, preferences: prior.preferences }
          : { ok: false, reason: 'invalid', failure: { status: 422 } };
      if (scenario === 'conflict' && calls.length === 1) {
        current = {
          ...current,
          spoilerLevel: 2,
          suitability: 'show',
          version: current.version + 1,
        };
        current.advice = preferenceAdvice(current);
        notifications = { ...recording.notifications, reply: false, mention: true };
      }
      if (scenario === 'delayed') await delay;
      if (input.expectedVersion !== current.version)
        return { ok: false, reason: 'conflict', failure: { status: 409, code: 'conflict' } };
      const editor =
        input.editor === undefined ? current.editor : mergeEditorPreferences(current.editor ?? {}, input.editor);
      if (editor === null) return { ok: false, reason: 'invalid', failure: { status: 422 } };
      const shelf = input.shelf === undefined ? current.shelf : mergeStoryShelf(current.shelf ?? {}, input.shelf);
      const nextNotifications =
        input.notifications === undefined ? notifications : mergeStoryNotifications(notifications, input.notifications);
      const next: StoryPreferences = {
        ...current,
        ...(input.sidebar !== undefined ? { sidebar: input.sidebar } : {}),
        ...(editor === undefined ? {} : { editor }),
        ...(shelf === undefined ? {} : { shelf }),
        spoilerLevel: input.spoilerLevel ?? current.spoilerLevel,
        suitability: input.suitability ?? current.suitability,
        version: current.version,
      };
      if (
        JSON.stringify(nextNotifications) !== JSON.stringify(notifications) ||
        next.spoilerLevel !== current.spoilerLevel ||
        next.suitability !== current.suitability ||
        JSON.stringify(next.sidebar ?? null) !== JSON.stringify(current.sidebar ?? null) ||
        !editorPreferencesEqual(next.editor ?? {}, current.editor ?? {}) ||
        JSON.stringify(next.shelf ?? {}) !== JSON.stringify(current.shelf ?? {})
      )
        next.version++;
      next.advice = preferenceAdvice(next);
      current = next;
      notifications = nextNotifications;
      receipts.set(input.idempotencyKey, { input: JSON.stringify(input), preferences: { ...current }, notifications });
      if ((scenario === 'lost' || scenario === 'unavailable') && calls.length === 1)
        return { ok: false, reason: 'unavailable', failure: { status: null } };
      return { ok: true, preferences: { ...current } };
    },
    async read() {
      reads++;
      if (nextRead) {
        const held = nextRead;
        nextRead = undefined;
        await held.ready;
        return held.result;
      }
      if (scenario === 'unavailable')
        return {
          signedIn: true,
          state: 'unavailable',
          failure: { status: 503, code: 'dependency_unavailable' },
          securityHref: null,
        };
      if (scenario === 'closed')
        return {
          signedIn: true,
          state: 'closed',
          failure: { status: 403, code: 'platform_closed' },
          securityHref: null,
        };
      return { signedIn: true, preferences: { ...current }, notifications: { ...notifications }, securityHref: null };
    },
  };
  return {
    initial,
    io,
    calls,
    release,
    reads: () => reads,
    holdNextRead(result: SettingsPage) {
      let finish = () => {};
      nextRead = {
        result,
        ready: new Promise<void>((resolve) => {
          finish = resolve;
        }),
      };
      return finish;
    },
    current: () => ({ ...current, notifications: { ...notifications } }),
    receiptNotifications: (key: string) => receipts.get(key)!.notifications,
    concurrent: (
      values: Partial<Pick<StoryPreferences, 'spoilerLevel' | 'suitability' | 'editor' | 'sidebar'>> = {},
    ) => {
      current = { ...current, ...values, version: current.version + 1 };
      current.advice = preferenceAdvice(current);
      notifications = { ...recording.notifications, reply: false, mention: true };
    },
  };
}

const fixtures = new WeakMap<object, ReturnType<typeof readingFixture>>();
let routedFixture: { accountId: string; preferences: ReturnType<typeof readingFixture> } | undefined;

/** The same recorded account preferences serve consecutive routes of an explicitly mounted journey. */
export function prepareRoutedReadingFixture(accountId: string, preferences = readingFixture()) {
  const owner = { accountId, preferences };
  routedFixture = owner;
  return () => {
    if (routedFixture === owner) routedFixture = undefined;
  };
}

export function readingPageFixture(request?: Request) {
  const context = (
    globalThis as typeof globalThis & {
      __rezicsStoryContext?: { url?: string; accountId?: string; visitor?: string };
    }
  ).__rezicsStoryContext;
  if (!context) return;
  if (routedFixture && context.visitor === 'Signed In' && context.accountId === routedFixture.accountId) {
    const path = `/v1/accounts/${encodeURIComponent(routedFixture.accountId)}/preferences`;
    if (!request || (new URL(request.url).pathname === path && request.headers.has('authorization')))
      return routedFixture.preferences;
    return;
  }
  const scenario = new URL(context.url ?? '/', 'https://rezics.local').searchParams.get('reading-state');
  if (scenario === null && request && context.visitor === 'Signed In') {
    const path = `/v1/accounts/${encodeURIComponent(storyAccountId())}/preferences`;
    if (new URL(request.url).pathname !== path || !request.headers.has('authorization')) return;
    let fixture = fixtures.get(context);
    if (!fixture) {
      // Keep the recorded GET and specialized preview scenarios until an owner actually writes.
      if (request.method !== 'PATCH') return;
      const { spoilerLevel, suitability, version } = decodePreferenceValues(recording)!;
      fixture = readingFixture('default', { editor: {}, shelf: {} }, { spoilerLevel, suitability, version });
      fixtures.set(context, fixture);
    }
    return fixture;
  }
  if (
    scenario !== 'default' &&
    scenario !== 'lost' &&
    scenario !== 'conflict' &&
    scenario !== 'unavailable' &&
    scenario !== 'closed'
  )
    return;
  let fixture = fixtures.get(context);
  if (!fixture) {
    fixture = readingFixture(scenario);
    fixtures.set(context, fixture);
  }
  return fixture;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/accounts\/[^/]+\/preferences$/,
    story: async ({ request }) => {
      const fixture = readingPageFixture(request);
      if (!fixture) return;
      const result = await fixture.io.read();
      if ('preferences' in result) {
        const { advice, ...values } = result.preferences;
        const page = advice ?? readingAdviceFor(values);
        return {
          status: 200,
          sidebar: null,
          ...values,
          notifications: result.notifications,
          page: settingsPreferencePage(result.notifications ?? {}, values.version),
          shelf: values.shelf ?? {},
          ...page,
          shelfAdvice: page.shelfAdvice ?? shelfAdviceFor(values.shelf),
        };
      }
      if (result.signedIn && 'failure' in result) {
        const { failure } = result;
        return {
          status: failure.status ?? 503,
          code: failure.code,
          retryable: failure.retryable,
          request_id: failure.requestId,
          ...(failure.retryAfter ? { headers: { 'retry-after': failure.retryAfter } } : {}),
        };
      }
    },
  },
  {
    method: 'PATCH',
    path: /^\/v1\/accounts\/[^/]+\/preferences$/,
    story: async ({ request }) => {
      const fixture = readingPageFixture(request);
      if (!fixture) return;
      const body: unknown = await request.json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, code: 'invalid_request' };
      let key: unknown;
      try {
        key = JSON.parse(request.headers.get('idempotency-key') ?? 'null');
      } catch {
        return { status: 400, code: 'invalid_request' };
      }
      let input: StoryChange | undefined;
      if ('sidebar' in body) {
        const { sidebar, expectedVersion } = body as Record<string, unknown>;
        if (
          (sidebar !== null && !isSidebarSettings(sidebar)) ||
          typeof key !== 'string' ||
          typeof expectedVersion !== 'number' ||
          !Number.isSafeInteger(expectedVersion)
        )
          return { status: 400, code: 'invalid_request' };
        input = { sidebar, expectedVersion, idempotencyKey: key };
      } else if ('notifications' in body) {
        input = parseNotificationChange({ ...body, idempotencyKey: key });
        if (
          !input ||
          Object.keys(input.notifications ?? {}).some((kind) => !Object.hasOwn(recording.notifications, kind))
        )
          return { status: 400, code: 'invalid_request' };
      } else input = parsePreferenceChange({ ...body, idempotencyKey: key });
      if (!input) return;
      const result = await fixture.io.save(input);
      if (!result.ok)
        return { status: result.failure?.status ?? 503, code: result.failure?.code ?? 'dependency_unavailable' };
      const { advice, ...values } = result.preferences;
      const page = advice ?? readingAdviceFor(values);
      const notifications = fixture.receiptNotifications(input.idempotencyKey);
      return {
        status: 200,
        sidebar: null,
        ...values,
        notifications,
        page: settingsPreferencePage(notifications, values.version),
        shelf: values.shelf ?? {},
        ...page,
        shelfAdvice: page.shelfAdvice ?? shelfAdviceFor(values.shelf),
      };
    },
  },
];
