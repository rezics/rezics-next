import { closeResourceDetails, openResourceDetails } from './support/resource-details';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import { contextFixture } from '../src/features/contexts/fixtures';
import { parseSettingsSnapshot, type SettingsRead } from '../src/features/contexts/settings';
import type { Command, MutationResult } from '../src/features/contexts/model';
import { editorialContextFixture } from '../src/kernel/fake/editorial-context';
import type { EditorialTransport } from '../src/features/catalogue/editorial-context';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://context.invalid/en/my/contexts/new' });
const restoreDomGlobals = installLayoutGlobals(window, {
  scrollTo: window.scrollTo.bind(window),
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLSelectElement: window.HTMLSelectElement,
  CSS: window.CSS,
  FocusEvent: window.FocusEvent,
  NodeFilter: window.NodeFilter,
  ShadowRoot: window.ShadowRoot,
  Event: window.Event,
  EventTarget: window.EventTarget,
  KeyboardEvent: window.KeyboardEvent,
  MouseEvent: window.MouseEvent,
  PointerEvent: window.PointerEvent,
});
const { createRoot } = await import('react-dom/client');
const { userEvent } = await import('storybook/test');
const { selectSharedOption } = await import('../src/stories/support/shared-select-interaction');
const { ContextCreateView } = await import('../src/features/contexts/view');
const { EditorialContextWorkspace } = await import('../src/features/catalogue/editorial-context-view');
const { withPageVisitHost } = await import('../src/subject/page-visit-binding');
const BoundEditorialContextWorkspace = withPageVisitHost(EditorialContextWorkspace);
const { m } = await import('../src/paraglide/messages.js');
const o = { locale: 'en' as const };
const noop = async () => {};
const digest = 'sha256:preview-release';
const snapshot = parseSettingsSnapshot(digest, {
  contexts: {
    'inherit-readers': { labels: { en: 'Inherit readers' }, defaults: { 'schema:url': 'inherit' } },
    'suppress-readers': { labels: { en: 'Suppress readers' }, defaults: { 'schema:url': 'suppress' } },
  },
  properties: { 'schema:url': { labels: { en: 'URL' } } },
})!;

afterAll(async () => {
  await window.happyDOM.abort();
  restoreDomGlobals();
});

async function mount(node: ReactNode) {
  const host = window.document.createElement('div') as unknown as HTMLDivElement;
  window.document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  return {
    host,
    dispose: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
async function until(predicate: () => boolean) {
  for (let turn = 0; turn < 40 && !predicate(); turn++) await flush();
  expect(predicate()).toBe(true);
}
function button(host: ParentNode, label: string) {
  const result = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (node) => node.textContent?.trim() === label,
  );
  if (!result) throw new Error(`Missing button: ${label}`);
  return result;
}

test('denied and empty inventories stay honest while no-setting creation remains the default', async () => {
  const denied = await mount(
    <ContextCreateView
      locale="en"
      actions={contextFixture('create').initialCreation()}
      submit={async () => ({ kind: 'denied' })}
      reload={noop}
      settings={{ kind: 'denied' }}
    />,
  );
  try {
    expect(denied.host.textContent).toContain(m.ctxw_policy_denied({}, o));
    expect(denied.host.querySelector('[data-context-settings-picker] input[type="radio"]')).toBeNull();
    expect(denied.host.querySelectorAll('input[type="radio"]')).toHaveLength(0);
  } finally {
    await denied.dispose();
  }
  const empty = await mount(
    <ContextCreateView
      locale="en"
      actions={contextFixture('create').initialCreation()}
      submit={async () => ({ kind: 'denied' })}
      reload={noop}
      settings={{ kind: 'ready', snapshot: parseSettingsSnapshot(digest, { contexts: {} })! }}
    />,
  );
  try {
    expect(empty.host.textContent).toContain(m.ctxw_policy_empty({}, o));
    expect(empty.host.textContent).not.toContain(m.ctxw_policy_denied({}, o));
  } finally {
    await empty.dispose();
  }
});

test('a lost policy read withholds the preview until the writer explicitly chooses the default', async () => {
  const fixture = contextFixture('create');
  const panel = await mount(
    <ContextCreateView
      locale="en"
      actions={fixture.initialCreation()}
      submit={fixture.api.submit}
      reload={noop}
      settings={{ kind: 'ready', snapshot }}
      loadSettings={async () => ({ kind: 'denied' })}
    />,
  );
  try {
    const name = panel.host.querySelector<HTMLInputElement>('input[id$="-text"]')!;
    await act(async () => userEvent.type(name, 'Workshop'));
    await act(async () =>
      userEvent.click(
        panel.host.querySelector<HTMLElement>('[role="radio"][aria-labelledby$="-policy-inherit-readers-label"]')!,
      ),
    );
    const create = button(panel.host, m.ctxw_create({}, o));
    await act(async () => userEvent.click(create));
    expect(panel.host.textContent).toContain(m.ctxw_policy_denied({}, o));
    expect(panel.host.querySelector('[data-context-settings-review]')).toBeNull();
    expect(create.disabled).toBe(true);
    expect(fixture.calls).toHaveLength(0);
    await act(async () => userEvent.click(button(panel.host, m.ctxw_policy_none({}, o))));
    expect(name.value).toBe('Workshop');
    expect(create.disabled).toBe(false);
    expect(panel.host.textContent).toContain(m.ctxw_review_none({}, o));
    expect(fixture.calls).toHaveLength(0);
  } finally {
    await panel.dispose();
  }
});

test('both surfaces review multilingual labels, post the selected settings ID and report a meaning change', async () => {
  const fixture = contextFixture('create');
  const commands: Command[] = [];
  let inventory: SettingsRead = { kind: 'ready', snapshot };
  const panel = await mount(
    <ContextCreateView
      locale="en"
      actions={fixture.initialCreation()}
      submit={async (command) => {
        commands.push(command);
        return fixture.api.submit(command);
      }}
      reload={noop}
      settings={inventory}
      loadSettings={async () => inventory}
    />,
  );
  try {
    await until(() => !!panel.host.querySelector(`[role="radio"][aria-labelledby$="-policy-suppress-readers-label"]`));
    const name = panel.host.querySelector('input[id$="-text"]') as HTMLInputElement;
    await act(async () => userEvent.type(name, 'Desk'));
    await act(async () => userEvent.click(button(panel.host, m.ctxw_add_language({}, o))));
    const rows = [...panel.host.querySelectorAll('[data-context-label-row]')];
    expect(rows).toHaveLength(2);
    const second = rows[1]!.querySelector('[role="combobox"]') as HTMLButtonElement;
    await act(async () => selectSharedOption(second, 'Japanese'));
    await act(async () => userEvent.type(rows[1]!.querySelector('input[id$="-text"]') as HTMLInputElement, '机'));
    await act(async () =>
      userEvent.click(
        panel.host.querySelector(
          '[role="radio"][aria-labelledby$="-policy-suppress-readers-label"]',
        ) as HTMLInputElement,
      ),
    );
    expect(panel.host.textContent).toContain(m.ctxw_review_creation({}, o));
    expect(panel.host.textContent).toContain('Desk');
    expect(panel.host.textContent).toContain('机');
    const review = panel.host.querySelector('[data-context-settings-review]')!;
    expect(review.textContent).toContain('Suppress readers');
    expect(review.textContent).not.toContain('suppress-readers');
    expect(review.textContent).not.toContain(digest);
    const preview = await openResourceDetails(review, m.ctx_reader_settings_details({}, o));
    expect([...preview.querySelectorAll('dd code')].map((item) => item.textContent)).toEqual([
      'suppress-readers',
      digest,
    ]);
    await closeResourceDetails(preview);
    const filter = panel.host.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => userEvent.type(filter, 'not listed{Enter}'));
    expect(panel.host.textContent).toContain(m.rw_curation_policy_empty({}, o));
    expect(panel.host.querySelector('[role="radio"][aria-checked="true"]')?.getAttribute('aria-labelledby')).toEndWith(
      '-policy-suppress-readers-label',
    );
    expect(commands).toHaveLength(0);
    await act(async () => userEvent.clear(filter));
    inventory = {
      kind: 'ready',
      snapshot: parseSettingsSnapshot('sha256:next-release', {
        contexts: {
          'inherit-readers': { labels: { en: 'Inherit readers' }, defaults: { 'schema:url': 'inherit' } },
          'suppress-readers': { labels: { en: 'Suppress readers' }, defaults: { 'schema:url': 'inherit' } },
        },
        properties: { 'schema:url': { labels: { en: 'URL' } } },
      })!,
    };
    await act(async () => userEvent.click(button(panel.host, m.ctxw_create({}, o))));
    await until(() => (panel.host.textContent ?? '').includes(m.ctxw_policy_changed({}, o)));
    expect(commands).toHaveLength(0);
    await act(async () => userEvent.click(button(panel.host, m.ctxw_create({}, o))));
    await until(() => commands.length === 1);
    expect(commands[0]).toMatchObject({
      operation: 'create',
      labels: { en: 'Desk', ja: '机' },
      settings: 'suppress-readers',
    });
    expect(fixture.calls.find((call) => call.method === 'POST' && call.path === '/v1/contexts')!.body).toEqual({
      labels: { en: 'Desk', ja: '机' },
      settings: 'suppress-readers',
    });
    expect(panel.host.textContent).toContain(m.ctxw_confirmed({}, o));
    const captured = panel.host.querySelector('[data-context-captured-settings]')!;
    expect(captured.textContent).not.toContain('suppress-readers');
    const saved = await openResourceDetails(captured, m.ctx_reader_settings_details({}, o));
    expect(saved.textContent).toContain('suppress-readers');
    await closeResourceDetails(saved);
  } finally {
    await panel.dispose();
  }

  const editorial = editorialContextFixture('create');
  const sent: Parameters<EditorialTransport['submit']>[0][] = [];
  const catalogue = await mount(
    <BoundEditorialContextWorkspace
      locale="en"
      transport={{
        read: editorial.transport.read,
        creation: editorial.transport.creation,
        submit: async (command) => {
          sent.push(command);
          return editorial.transport.submit(command);
        },
        settings: {
          choices: async () => ({ kind: 'ready', snapshot }),
          captured: async () => ({ kind: 'ready', snapshot }),
        },
      }}
    />,
  );
  try {
    await until(
      () => !!catalogue.host.querySelector('[role="radio"][aria-labelledby$="-policy-inherit-readers-label"]'),
    );
    await act(async () =>
      userEvent.type(catalogue.host.querySelector('input[id$="-text"]') as HTMLInputElement, 'Shelf'),
    );
    await act(async () =>
      userEvent.click(
        catalogue.host.querySelector(
          '[role="radio"][aria-labelledby$="-policy-inherit-readers-label"]',
        ) as HTMLInputElement,
      ),
    );
    await act(async () => userEvent.click(button(catalogue.host, m.editorial_create({}, o))));
    await until(() => sent.length === 1);
    expect(sent[0]).toMatchObject({ operation: 'create', labels: { en: 'Shelf' }, settings: 'inherit-readers' });
    expect(editorial.calls.find((call) => call.path === '/v1/contexts' && call.method === 'POST')!.body).toEqual({
      labels: { en: 'Shelf' },
      settings: 'inherit-readers',
    });
  } finally {
    await catalogue.dispose();
  }
});

test('acknowledged create shows the returned policy when it differs from the reviewed preview', async () => {
  let settingsReads = 0;
  const panel = await mount(
    <ContextCreateView
      locale="en"
      actions={contextFixture('create').initialCreation()}
      submit={async (command): Promise<MutationResult> => ({
        kind: 'confirmed',
        operation: 'create',
        id: '018f1234-5678-7000-8000-000000000021',
        created: {
          id: '018f1234-5678-7000-8000-000000000021',
          kind: 'community',
          labels: command.operation === 'create' ? command.labels : {},
          settings: { id: 'inherit-readers', release: 'sha256:other-release' },
          defaults: { 'schema:url': 'inherit' },
        },
        current: { kind: 'unavailable' },
      })}
      reload={noop}
      settings={{ kind: 'ready', snapshot }}
      loadSettings={async () => (settingsReads++ === 0 ? { kind: 'ready', snapshot } : { kind: 'unavailable' })}
    />,
  );
  try {
    await until(() => !!panel.host.querySelector('[role="radio"][aria-labelledby$="-policy-suppress-readers-label"]'));
    await act(async () => userEvent.type(panel.host.querySelector('input[id$="-text"]') as HTMLInputElement, 'Race'));
    await act(async () =>
      userEvent.click(
        panel.host.querySelector(
          '[role="radio"][aria-labelledby$="-policy-suppress-readers-label"]',
        ) as HTMLInputElement,
      ),
    );
    await act(async () => userEvent.click(button(panel.host, m.ctxw_create({}, o))));
    await until(() => (panel.host.textContent ?? '').includes(m.ctxw_captured_mismatch({}, o)));
    const captured = panel.host.querySelector('[data-context-captured-settings]')!;
    expect(captured.textContent).not.toContain('inherit-readers');
    expect(captured.textContent).not.toContain('sha256:other-release');
    expect(captured.textContent).not.toContain('Suppress readers');
    const saved = await openResourceDetails(captured, m.ctx_reader_settings_details({}, o));
    expect([...saved.querySelectorAll('dd code')].map((item) => item.textContent)).toEqual([
      'inherit-readers',
      'sha256:other-release',
    ]);
    await closeResourceDetails(saved);
  } finally {
    await panel.dispose();
  }
});
