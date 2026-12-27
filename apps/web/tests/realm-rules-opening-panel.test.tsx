import { expect, mock, test } from 'bun:test';
import { fromMarkdown, type DocumentSnapshot } from '@rezics/document';
import { realmRuleSections } from '@rezics/document/realm-rules';
import { act } from 'react';
import type {
  RealmAppearanceAdapter,
  RealmAppearanceChoice,
  RealmAppearanceCommand,
  RealmAppearanceSnapshot,
} from '../src/community/realm-presentation';
import type {
  PublishedRulesRevision,
  RulesOpeningCommand,
  RulesOpeningResult,
} from '../src/community/realm-rules-authoring/contract';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const body = fromMarkdown('## Read first\n\nRead the opening post before replying.', 'text');
const opening = { postId: id(7), revisionId: id(8) };
const absent = { state: 'none' as const, value: null };
const snapshot: RealmAppearanceSnapshot = {
  realmId: id(1),
  head: id(2),
  title: 'Reading Realm',
  contextId: id(3),
  state: 'active',
  canManage: true,
  presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
  avatar: absent,
  banner: absent,
  rules: absent,
};
type Composer = {
  canSubmit: boolean;
  initialBody: DocumentSnapshot;
  boardId?: string;
  containerId?: string;
  openingScope?: unknown;
  submissionContext: { expectedHead: string };
  onSubmit(input: {
    title: string;
    body: DocumentSnapshot;
    idempotencyKey: string;
    submissionContext: { expectedHead: string };
  }): Promise<RulesOpeningResult>;
  onSuccess(value: PublishedRulesRevision): void;
};

test('the Rules panel attaches only the exact acknowledged revision after a separate action', () =>
  rulesOpening('review'));
test('saving the deferred revision in settings retires its attachment offer and duplicate receipt', () =>
  rulesOpening('settings'));

async function rulesOpening(via: 'review' | 'settings') {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/realms/rules' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    Node: window.Node,
    Element: window.Element,
    Event: window.Event,
    HTMLElement: window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  mock.module('../src/threads/composer', () => ({
    draftFetch: () => fetch,
    InlinePostEditor: () => null,
    PostComposer: (props: Composer) => (
      <button
        type="button"
        disabled={!props.canSubmit}
        onClick={() =>
          void (async () => {
            expect(props.initialBody.profile).toBe('text');
            expect(props.boardId ?? props.containerId ?? props.openingScope).toBeUndefined();
            const result = await props.onSubmit({
              title: 'Realm rules',
              body,
              idempotencyKey: id(4),
              submissionContext: props.submissionContext,
            });
            if (result.ok) props.onSuccess(result.value);
          })()
        }
      >
        Submit opening
      </button>
    ),
  }));
  const [
    { createRoot },
    { RealmRulesAuthoringPanel },
    { createRealmAppearance },
    { createRealmAppearanceCallerLifetime },
    { m },
  ] = await Promise.all([
    import('react-dom/client'),
    import('../src/community/realm-rules-authoring/panel'),
    import('../src/community/realm-presentation'),
    import('../src/community/realm-appearance-caller-lifetime'),
    import('../src/paraglide/messages.js'),
  ]);
  const published: RulesOpeningCommand[] = [];
  const selections: RealmAppearanceChoice[] = [];
  const saved: RealmAppearanceCommand[] = [];
  const adapter: RealmAppearanceAdapter = {
    read: async () => ({ kind: 'ready', snapshot }),
    prepareRules: async () => ({
      kind: 'ready',
      value: {
        realm: { realmId: snapshot.realmId, head: snapshot.head },
        current: { state: 'none', reference: null },
        actions: { create: { state: 'allowed' }, edit: { state: 'denied' }, attach: { state: 'allowed' } },
      },
    }),
    publishRules: async (command) => {
      published.push(command);
      return {
        ok: true,
        value: {
          ...opening,
          title: command.title,
          authorId: id(9),
          body: command.body,
          language: null,
          licence: 'LicenseRef-rezics-terms',
          sha256: 'a'.repeat(64),
        },
      };
    },
    select: async (choice) => {
      selections.push(choice);
      return {
        kind: 'rules',
        rules: { ...opening, title: 'Realm rules', summary: '', sections: realmRuleSections(body) },
      };
    },
    change: async (command) => {
      saved.push(command);
      return { kind: 'confirmed', snapshot: { ...snapshot, head: id(6), presentation: command.presentation } };
    },
    upload: async () => {
      throw new Error('Unexpected Rules upload');
    },
    resume: async () => {
      throw new Error('Unexpected Rules upload recovery');
    },
  };
  const lifetime = createRealmAppearanceCallerLifetime({
    realmId: snapshot.realmId,
    source: null,
    client: null,
    revision: 0,
    dataUpdateCount: 0,
    dataUpdatedAt: 0,
    subject: id(9),
    csrfToken: 'rules-csrf',
    locale: 'en',
    ready: true,
    adapter,
    valid: () => true,
  });
  const control = createRealmAppearance(snapshot.realmId, { kind: 'ready', snapshot }, adapter, () => id(5), lifetime);
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === label);
    if (!button) throw new Error(`Missing Rules button ${label}`);
    await act(async () => button.click());
  };
  const renderPanel = () =>
    act(async () => {
      const state = control.getSnapshot();
      if (state.read.kind !== 'ready') throw new Error('Expected current settings');
      root.render(
        <RealmRulesAuthoringPanel
          realmId={snapshot.realmId}
          snapshot={state.read.snapshot}
          state={state}
          adapter={adapter}
          control={control}
          lifetime={lifetime}
          onModeChange={() => {}}
        />,
      );
    });
  try {
    await renderPanel();
    await click(m.realm_rules_authoring_create());
    const attribution = host.querySelector<HTMLElement>('[role="checkbox"]');
    expect(attribution).not.toBeNull();
    await act(async () => attribution?.click());
    await click('Submit opening');
    expect(published).toEqual([
      {
        realmId: snapshot.realmId,
        expectedHead: snapshot.head,
        title: 'Realm rules',
        body,
        idempotencyKey: id(4),
      },
    ]);
    expect(host.textContent).toContain(m.realm_rules_report_choices({ count: 1 }));
    expect(selections).toEqual([]);
    expect(saved).toEqual([]);
    if (via === 'review') {
      await click(m.realm_rules_authoring_attach());
    } else {
      await click(m.realm_rules_authoring_later());
      expect(host.textContent).toContain(m.realm_rules_authoring_reopen());
      expect(saved).toEqual([]);
      const selection = await adapter.select({ kind: 'rules', realmId: snapshot.realmId, ...opening });
      control.choose('rules', selection);
      await control.save();
      await renderPanel();
      expect(host.textContent).not.toContain(m.realm_rules_authoring_reopen());
      expect(host.textContent).not.toContain(m.realm_appearance_saved());
    }
    expect(host.textContent).not.toContain(m.realm_rules_authoring_review());
    expect(selections).toEqual([{ kind: 'rules', realmId: snapshot.realmId, ...opening }]);
    expect(saved).toEqual([
      {
        realmId: snapshot.realmId,
        head: snapshot.head,
        key: id(5),
        presentation: { ...snapshot.presentation, rules: opening },
      },
    ]);
  } finally {
    await act(async () => root.unmount());
    await window.happyDOM.close();
    mock.restore();
    for (const [key, descriptor] of Object.entries(previous))
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
  }
}
