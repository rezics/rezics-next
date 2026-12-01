import { expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import { communityPollInput, pollInputFromDraft } from '../src/threads/community-poll-draft';
import type { PollCommand, ThreadPoll } from '../src/threads/community-poll-request';
import { CommunityPoll, type CommunityPollTransport } from '../src/threads/community-poll';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const threadId = id(1);
const reader = { threadId, viewerId: id(2), csrfToken: 'reader-token' };
const subjectId = id(3);
const firstOption = {
  id: id(4),
  count: 0,
  target: { kind: 'subject', subjectId, title: 'Haruko', cover: null },
} as const;
const secondOption = { id: id(5), count: 2, target: { kind: 'text', label: 'Another character' } } as const;

function poll(own: ThreadPoll['own'], state: ThreadPoll['state'] = 'open'): ThreadPoll {
  return {
    question: 'Who is your favourite character?',
    state,
    closesAt: null,
    options: [firstOption, secondOption],
    own,
    actions: { vote: state === 'open', close: state === 'open' },
  };
}

test('poll authoring serializes selected catalogue identities without their display labels', () => {
  const draft = {
    question: ' Favourite character? ',
    options: [
      {
        key: 1,
        kind: 'subject' as const,
        subject: { id: subjectId, title: 'Haruko', types: [], typeLabel: 'Character', cover: null },
      },
      { key: 2, kind: 'text' as const, label: ' Someone else ' },
    ],
    closesAt: '',
  };
  const prepared = pollInputFromDraft(draft);
  expect(prepared).toEqual({
    question: 'Favourite character?',
    options: [
      { kind: 'subject', subjectId },
      { kind: 'text', label: 'Someone else' },
    ],
  });
  expect(communityPollInput({ ...prepared, options: [prepared?.options[0], prepared?.options[0]] })).toBeNull();
  expect(
    communityPollInput({
      ...prepared,
      options: [{ kind: 'subject', subjectId, title: 'Untrusted title' }, prepared?.options[1]],
    }),
  ).toBeNull();
});

async function withBrowser(
  use: (fixture: { host: HTMLElement; mount: (element: React.ReactNode) => Promise<void> }) => Promise<void>,
) {
  const browser = new Window({ url: 'https://site.test/en/threads/example' });
  const globals = {
    window: browser,
    document: browser.document,
    location: browser.location,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    Element: browser.Element,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const host = document.createElement('div');
  document.body.append(host);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(host);
  try {
    await use({ host, mount: async (element) => act(async () => root.render(element)) });
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

function button(host: HTMLElement, label: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((control) => control.textContent === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}

test('the poll reader submits the option ID, retries the exact command and withdraws a concealed choice', async () => {
  await withBrowser(async ({ host, mount }) => {
    const requests: PollCommand[] = [];
    const transport: CommunityPollTransport = {
      async read() {
        return {
          state: 'current',
          poll: poll({
            optionId: null,
            revision: requests.length > 1 ? 7 : 0,
            hasSelection: requests.length === 2,
          }),
        };
      },
      async change(command, csrf) {
        requests.push(command);
        expect(csrf).toBe(reader.csrfToken);
        return requests.length === 1 ? 'unavailable' : 'changed';
      },
    };
    await mount(<CommunityPoll owner={reader} isCurrent={() => true} transport={transport} />);
    expect(host.querySelector('a')?.getAttribute('href')).toContain(`/subjects/${subjectId}/`);
    expect(host.querySelector('[aria-label="Votes: 2"]')?.textContent).toBe('2');
    const option = host.querySelector<HTMLInputElement>('input[aria-label="Haruko"]')!;
    await act(async () => option.click());
    await act(async () => button(host, 'Submit vote').click());
    expect(requests[0]).toMatchObject({ kind: 'ballot', optionId: firstOption.id, expectedRevision: 0 });
    await act(async () => button(host, 'Retry poll action').click());
    expect(requests[1]).toEqual(requests[0]);
    expect(host.textContent).not.toContain('Your vote');
    await act(async () => button(host, 'Withdraw vote').click());
    expect(requests[2]).toMatchObject({ kind: 'ballot', optionId: null, expectedRevision: 7 });
  });
});

test('closing requires confirmation and public reading exposes results without ballot controls', async () => {
  await withBrowser(async ({ host, mount }) => {
    const requests: PollCommand[] = [];
    const transport: CommunityPollTransport = {
      async read(owner) {
        return {
          state: 'current',
          poll: poll(
            owner.viewerId ? { optionId: null, revision: 0, hasSelection: false } : null,
            requests.length ? 'closed' : 'open',
          ),
        };
      },
      async change(command) {
        requests.push(command);
        return 'changed';
      },
    };
    await mount(
      <CommunityPoll key="guest" owner={{ threadId, viewerId: null }} isCurrent={() => true} transport={transport} />,
    );
    expect(host.querySelector('h2')?.textContent).toBe('Who is your favourite character?');
    expect(host.querySelectorAll('input,button')).toHaveLength(0);
    await mount(<CommunityPoll key="account" owner={reader} isCurrent={() => true} transport={transport} />);
    await act(async () => button(host, 'Close poll').click());
    expect(requests).toEqual([]);
    await act(async () => button(host, 'Close poll now').click());
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ kind: 'close', threadId, viewerId: reader.viewerId });
    expect(host.textContent).toContain('Poll closed');
    expect(host.querySelectorAll('input,button')).toHaveLength(0);
  });
});
