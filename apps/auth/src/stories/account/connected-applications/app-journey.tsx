import { Listings, Publish } from './app-catalogue';
import type { DirectoryApp } from '@rezics/auth-contract';
import type { Decorator } from '@storybook/react-vite';
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AuthShell } from '../../../frame';
import { AccountHome } from '../../../account-home-view';
import { Sharing } from '../../../sharing-view';
import type { SharingTransport } from '../../../sharing-request';
import { SecurityPage } from '../../../security-page';
import { AuthStory, emptyInventory, storyAccount } from '../../support/auth-story';
import { initial } from '../security/fixtures';
import { DeveloperExample } from './developer-console-fixture';
import { DirectoryExample } from './app-directory-fixture';
import { ConnectedExample, exampleTransport } from './sharing-fixture';

function transferSecurity(accountId: string) {
  const page = initial.page!;
  return (
    <AuthStory>
      <SecurityPage
        initial={{ ...initial, accountId, page: { ...page, viewer: { ...page.viewer, account_id: accountId } } }}
        inventorySource={emptyInventory}
        identitySource={async () => ({ kind: 'ready', accountId, email: null })}
      />
    </AuthStory>
  );
}

function destination(path: string, accountId: string, sharing: SharingTransport) {
  if (accountId !== storyAccount) return path === '/security' ? transferSecurity(accountId) : null;
  if (path === '/')
    return (
      <AuthShell>
        <AccountHome
          source={async () => ({ kind: 'ready', accountId, email: 'reader@example.test', unreviewed: false })}
        />
      </AuthShell>
    );
  if (path === '/developers') return <DeveloperExample scenario="ready" />;
  if (path === '/security') return <ConnectedExample sharing={sharing} />;
  if (path === '/sharing')
    return (
      <AuthShell>
        <Sharing transport={sharing} />
      </AuthShell>
    );
  if (path === '/apps' || path.startsWith('/apps?app_id='))
    return <DirectoryExample scenario="listings" query={path.slice(5)} />;
  return null;
}

type Visit = { path: string; node: HTMLDivElement; content: ReactNode; origin?: HTMLAnchorElement };

// Each fixture owns its mock transports. Keep the departed page mounted outside the document
// so returning restores its cursor and draft without duplicate headings or a second read.
export function AppJourney({
  start,
  children,
  accountId = storyAccount,
  sharing,
}: {
  start: string;
  children: ReactNode;
  accountId?: string;
  sharing?: SharingTransport;
}) {
  const [published, publish] = useState<DirectoryApp[]>([]);
  const transport = useMemo(() => sharing ?? exampleTransport('connected'), [sharing]);
  const mount = useRef<HTMLDivElement>(null);
  const [root] = useState(() => document.createElement('div'));
  const [visits, setVisits] = useState<Visit[]>([]);
  const [key] = useState(() => crypto.randomUUID());
  const current = visits.at(-1);
  const entries = useRef<Visit[][]>([[]]);
  const position = useRef(0);
  const focus = useRef<HTMLAnchorElement | string | null>(null);
  useLayoutEffect(() => {
    function back(event: PopStateEvent) {
      const next = event.state?.[key] ?? 0;
      if (next === position.current) return;
      const restored = entries.current[next];
      if (!restored) return;
      const origin = entries.current[position.current]?.[restored.length]?.origin;
      focus.current = origin && (restored.at(-1)?.node ?? root).contains(origin) ? origin : '';
      position.current = next;
      setVisits(restored);
    }
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [key, root]);
  useLayoutEffect(() => {
    const node = current?.node ?? root;
    mount.current!.replaceChildren(node);
    const target = focus.current;
    if (target === null) return;
    focus.current = null;
    const frame = requestAnimationFrame(() => {
      const element = typeof target === 'string' ? document.getElementById(target) || node.querySelector('h1') : target;
      if (element) {
        if (element.tabIndex < 0) element.tabIndex = -1;
        element.focus({ preventScroll: true });
        (element.closest('#connections') ?? element).scrollIntoView({
          block: typeof target === 'string' || element.closest('#connections') ? 'start' : 'center',
        });
      }
      if (!target) window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [current, root, visits]);
  function follow(event: MouseEvent<HTMLDivElement>) {
    const link = (event.target as Element).closest('a');
    const href = link?.getAttribute('href');
    if (
      !link ||
      !href?.startsWith('/') ||
      link.target ||
      link.hasAttribute('download') ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const [path, hash = ''] = href.split('#');
    if (!path) return;
    const content = destination(path, accountId, transport);
    if (!content) return;
    event.preventDefault();
    const index = visits.findIndex((v) => v.path === path);
    const existing = path === start ? -1 : index;
    let next: Visit[];
    if (path === start || existing >= 0) {
      focus.current = visits[existing + 1]?.origin ?? hash;
      next = visits.slice(0, existing + 1);
    } else {
      const visit = { path, node: document.createElement('div'), content, origin: link };
      focus.current = hash;
      next = [...visits, visit];
    }
    entries.current.splice(++position.current, Infinity, next);
    setVisits(next);
    window.history.pushState({ ...window.history.state, [key]: position.current }, '');
  }
  return (
    <Publish value={publish}>
      <Listings value={published}>
        <div onClick={follow}>
          <div ref={mount} />
          {createPortal(children, root)}
          {visits.map((v) => createPortal(v.content, v.node, v.path))}
        </div>
      </Listings>
    </Publish>
  );
}

export function appDecorator(path: string, accountId = storyAccount): Decorator {
  return (Story, { args, id }) =>
    args.scenario === 'signedOut' ? (
      <Story />
    ) : (
      <AppJourney key={id} start={path + (args.query ?? '')} accountId={accountId}>
        <Story />
      </AppJourney>
    );
}
