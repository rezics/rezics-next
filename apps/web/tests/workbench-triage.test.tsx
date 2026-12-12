import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import type { WorkbenchCase } from '../src/moderation/workbench-queue/read';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/moderation/workbench' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const saved = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const React = await import('react');
const { act } = React;
const { createRoot } = await import('react-dom/client');
const { m } = await import('../src/paraglide/messages.js');
const { workbenchSearch } = await import('../src/moderation/workbench-queue/scope');
const { WorkbenchView } = await import('../src/moderation/workbench-queue/view');
const { WorkbenchTriageCase, workbenchTriageOutcome, workbenchTriageTime } =
  await import('../src/moderation/workbench-triage');

const reportId = '0192f3a0-6c1e-7b2a-9d4e-000000000401';
const appealId = '0192f3a0-6c1e-7b2a-9d4e-000000000501';
const evidence = 'Private evidence for the moderator list.';
const statement = 'Please restore the post.';
const pending: WorkbenchCase = {
  kind: 'report',
  id: reportId,
  createdAt: '2026-10-28T10:00:00.000Z',
  outcome: null,
  reason: 'spam',
  evidence,
  statement: null,
  decisionId: null,
  target: { kind: 'post', id: 'post-1' },
};
const resolved: WorkbenchCase = {
  ...pending,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000402',
  outcome: 'actioned',
  evidence: null,
};
const appeal: WorkbenchCase = {
  kind: 'appeal',
  id: appealId,
  createdAt: '2026-10-29T10:00:00.000Z',
  outcome: null,
  reason: null,
  evidence: null,
  statement,
  decisionId: 'decision-1',
  target: { kind: 'post', id: 'post-1' },
};
const search = workbenchSearch({ place: 'reading-club', queue: 'reports' });
const ready = {
  state: 'ready' as const,
  realms: [] as [],
  realmsNext: null,
  boards: [] as [],
  boardsNext: null,
  next: null,
};

let mounted: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => mounted?.unmount());
  mounted = undefined;
});
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function mount(node: React.ReactNode) {
  const host = document.createElement('main');
  document.body.replaceChildren(host);
  const root = createRoot(host);
  mounted = root;
  await act(async () => {
    root.render(node);
  });
  return { host, root };
}

function button(host: Element, label: string) {
  return [...host.querySelectorAll('button')].find((item) => item.textContent === label);
}

test('submitted, resolved and appeal rows expose only the selected record in each queue', async () => {
  function queue(item: WorkbenchCase, kind: 'reports' | 'resolved' | 'appeals') {
    return (
      <WorkbenchView
        page={{ ...ready, search: workbenchSearch({ ...search, queue: kind }), cases: [item] }}
        onSearch={() => {}}
      />
    );
  }
  const { host, root } = await mount(queue(pending, 'reports'));
  expect(host.textContent).toContain(m.report_spam());
  expect(host.textContent).toContain(m.reporter_status_pending());
  expect(host.textContent).toContain(evidence);
  const link = host.querySelector<HTMLAnchorElement>('a[href*="/moderation/cases/"]')!;
  expect(link.getAttribute('aria-label')).toContain(reportId);
  expect(link.closest('li')!.textContent).not.toContain(reportId);
  expect(new URL(link.href).searchParams.get('boardId')).toBe(search.place);
  expect(link.href).not.toContain(evidence);

  await act(async () => root.render(queue(resolved, 'resolved')));
  expect(host.textContent).toContain(m.moderation_actioned());
  expect(host.textContent).not.toContain(evidence);
  await act(async () => root.render(queue(appeal, 'appeals')));
  expect(host.textContent).not.toContain(m.moderation_actioned());
  const appealLink = host.querySelector<HTMLAnchorElement>('a[href*="case="]')!;
  expect(new URL(appealLink.href).searchParams.get('case')).toBe(appeal.id);
  expect(appealLink.href).not.toContain(statement);
  expect(appealLink.href).not.toContain('decision-1');
  expect(host.textContent).toContain(statement);
  expect(host.textContent).not.toContain('decision-1');
  await act(async () => button(host, m.moderation_workbench_triage_inspect())!.click());
  expect(host.textContent).toContain('decision-1');
  expect(host.textContent?.split(statement)).toHaveLength(2);
  expect(host.textContent).not.toContain(m.moderation_reason_label());
  expect(workbenchTriageOutcome(null).presence).toBe('absent');
});

test('inspecting details returns focus, and a new read identity retires the panel', async () => {
  function App({ identity, item = pending }: { identity: string; item?: WorkbenchCase }) {
    return <WorkbenchTriageCase item={item} identity={identity} locale="en" />;
  }
  const { host, root } = await mount(<App identity="queue:gen-1" />);
  const inspect = button(host, m.moderation_workbench_triage_inspect());
  expect(inspect).toBeDefined();
  inspect?.focus();
  await act(async () => {
    inspect?.click();
  });
  expect(host.textContent).toContain(m.moderation_workbench_triage_details());
  expect(host.textContent).toContain(m.moderation_queue_details_report_id());
  expect(host.querySelector('a')).toBeNull();
  const close = button(host, m.moderation_workbench_triage_close());
  await act(async () => {
    close?.click();
  });
  expect(host.textContent).not.toContain(m.moderation_workbench_triage_details());
  expect(document.activeElement === inspect).toBe(true);
  await act(async () => {
    inspect?.click();
  });
  expect(host.textContent).toContain(m.moderation_workbench_triage_details());
  await act(async () => {
    root.render(<App identity="queue:gen-2" />);
  });
  expect(host.textContent).not.toContain(m.moderation_workbench_triage_details());
  expect(button(host, m.moderation_workbench_triage_inspect())).toBeDefined();
});

test('empty and denied pages drop prior cases; invalid time and absent evidence stay honest', async () => {
  const { host, root } = await mount(
    <WorkbenchView page={{ ...ready, search, generation: 'gen-1', cases: [pending] }} onSearch={() => {}} />,
  );
  expect(host.textContent).toContain(evidence);
  await act(async () => {
    root.render(
      <WorkbenchView
        page={{ ...ready, state: 'denied', search, generation: 'gen-2', cases: [] }}
        onSearch={() => {}}
      />,
    );
  });
  expect(host.textContent).toContain(m.moderation_workbench_denied());
  expect(host.textContent).not.toContain(evidence);
  expect(host.querySelector('a[href*="/moderation/cases/"]')).toBeNull();
  await act(async () => {
    root.render(<WorkbenchView page={{ ...ready, search, cases: [], next: 'more' }} onSearch={() => {}} />);
  });
  expect(host.textContent).toContain(m.moderation_workbench_empty_next());
  expect(button(host, m.threads_next_page())).toBeDefined();
  await act(async () => {
    root.render(<WorkbenchTriageCase item={{ ...pending, createdAt: 'bad', evidence: null }} identity="other" />);
  });
  expect(host.textContent).toContain(m.report_spam());
  expect(host.querySelector('time')).toBeNull();
  expect(host.textContent).not.toContain(evidence);
});

test('valid report times remain readable in all eight interface locales with their original instant', () => {
  for (const locale of ['en', 'de', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant']) {
    const time = workbenchTriageTime(pending.createdAt, locale);
    expect(time?.iso).toBe(pending.createdAt);
    expect(time?.readable).toContain('UTC');
  }
});
