import { Listings, DeveloperSource } from './app-catalogue';
import { developerOrganizationTarget, isDeveloperOrganizationId } from '@rezics/auth-contract';
import type { Decorator } from '@storybook/react-vite';
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { developerOrganizationSelection } from '../../../developer-apps';
import { AuthShell } from '../../../frame';
import { AccountHome } from '../../../account-home-view';
import { AccountData } from '../../../account-data-view';
import { Sharing } from '../../../sharing-view';
import { SecurityPage } from '../../../security-page';
import { AuthStory, emptyInventory, storyAccount } from '../../support/auth-story';
import { initial } from '../security/fixtures';
import { ActivityExample } from '../security/activity-example';
import { PrivacyContactExample } from '../account-site/privacy-contact-example';
import {
  createCatalogue,
  teamPath,
  teamScenario,
  DeveloperExample,
  PersonalData,
  type Scenario,
} from './developer-console-fixture';
import { DirectoryExample } from './app-directory-fixture';
import { ConnectedExample, sharingFixture, type SharingFixture } from './sharing-fixture';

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

function destination(
  path: string,
  accountId: string,
  sharing: SharingFixture,
  signedOut: boolean,
  activity: ReactNode,
) {
  if (accountId !== storyAccount) return path === '/security' ? transferSecurity(accountId) : null;
  if (signedOut && path === '/security')
    return (
      <AuthStory>
        <SecurityPage
          initial={{ kind: 'signed-out' }}
          inventorySource={emptyInventory}
          identitySource={async () => ({ kind: 'signed-out' })}
        />
      </AuthStory>
    );
  if (path === '/')
    return (
      <AuthShell>
        <AccountHome
          source={async () =>
            signedOut
              ? { kind: 'signed-out' }
              : { kind: 'ready', accountId, email: 'reader@example.test', unreviewed: false }
          }
        />
      </AuthShell>
    );
  if (path === '/privacy-contact') return <PrivacyContactExample />;
  if (path === '/apps' || path.startsWith('/apps?app_id='))
    return <DirectoryExample scenario="listings" query={path.slice(5)} />;
  if (path === '/developers' || path.startsWith('/developers?'))
    return (
      <DeveloperExample
        scenario={signedOut ? 'signedOut' : 'ready'}
        organizationId={developerOrganizationSelection(path.slice('/developers'.length))}
      />
    );
  if (path === '/activity') {
    if (signedOut) return <ActivityExample source={async () => ({ kind: 'signedOut' })} />;
    return activity ?? <ActivityExample initiallyReviewed />;
  }
  if (signedOut && path === '/data')
    return (
      <AuthShell>
        <AccountData identity={async () => ({ kind: 'signed-out' })} />
      </AuthShell>
    );
  if (path === '/data') return <PersonalData connections={sharing.rows} />;
  if (path === '/security') return <ConnectedExample sharing={sharing} />;
  if (path === '/sharing')
    return (
      <AuthShell>
        <Sharing
          transport={
            signedOut ? async () => ({ ok: false, status: 401, body: null, retryAfter: null }) : sharing.transport
          }
        />
      </AuthShell>
    );
  return null;
}

type Visit = { path: string; node: HTMLDivElement; content: ReactNode; origin?: HTMLElement };

// Each fixture owns its mock transports. Keep the departed page mounted outside the document
// so returning restores its cursor and draft without duplicate headings or a second read.
export function AppJourney({
  start,
  children,
  accountId = storyAccount,
  sharing,
  activity,
  scenario = 'ready',
}: {
  start: string;
  children: ReactNode;
  accountId?: string;
  sharing?: SharingFixture;
  activity?: ReactNode;
  scenario?: Scenario;
}) {
  const [revision, setRevision] = useState(0);
  const catalogue = useMemo(() => createCatalogue(scenario, () => setRevision((n) => n + 1)), [scenario]);
  const published = useMemo(() => catalogue.listings(), [catalogue, revision]);
  const connections = useMemo(() => sharing ?? sharingFixture('connected'), [sharing]);
  const mount = useRef<HTMLDivElement>(null);
  const [root] = useState(() => document.createElement('div'));
  const [visits, setVisits] = useState<Visit[]>([]);
  const [key] = useState(() => crypto.randomUUID());
  const current = visits.at(-1);
  const entries = useRef<Visit[][]>([[]]);
  const position = useRef(0);
  const focus = useRef<HTMLElement | string | null>(null);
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
      const element =
        typeof target === 'string'
          ? document.getElementById(target) || node.querySelector('h1')
          : target.isConnected
            ? target
            : node.querySelector('h1');
      if (element && element.isConnected) {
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
    navigate(href, link, event);
  }
  function navigate(href: string, link: HTMLElement, event: { preventDefault: () => void }) {
    const [path, hash = ''] = href.split('#');
    if (!path) return;
    const content = destination(path, accountId, connections, scenario === 'signedOut', activity);
    if (!content) return;
    event.preventDefault();
    const index = visits.findIndex((v) => v.path === path);
    const existing = path === start ? -1 : index;
    let next: Visit[];
    if (path === start || existing >= 0) {
      focus.current = hash || (visits[existing + 1]?.origin ?? '');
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
    <DeveloperSource value={catalogue.request}>
      <Listings value={published}>
        <div
          onClick={follow}
          onSubmit={(event) => {
            const form = event.target;
            if (
              event.defaultPrevented ||
              !(form instanceof HTMLFormElement) ||
              form.getAttribute('action') !== '/developers'
            )
              return;
            const id = new FormData(form).get('organization_id');
            if (isDeveloperOrganizationId(id))
              navigate(developerOrganizationTarget(id), form.querySelector('input') ?? form, event);
          }}
        >
          <div ref={mount} />
          {/* A disconnect invalidates optional grants. Re-enter sharing through a fresh read. */}
          {start !== '/sharing' || !current ? createPortal(children, root) : null}
          {visits.map((v) => (v.path === '/sharing' && v !== current ? null : createPortal(v.content, v.node, v.path)))}
        </div>
      </Listings>
    </DeveloperSource>
  );
}

export function appDecorator(path: string, accountId = storyAccount): Decorator {
  return (Story, { args, id }) => (
    <AppJourney
      key={id}
      scenario={path === '/developers' ? args.scenario : 'ready'}
      start={path === '/developers' && teamScenario(args.scenario) ? teamPath : path + (args.query ?? '')}
      accountId={accountId}
    >
      <Story />
    </AppJourney>
  );
}
