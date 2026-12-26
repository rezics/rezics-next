import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { SESSION_HEADER } from '@rezics/client';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { profilePage } from './fixtures';
import recordedAccounts from '../../../kernel/recorded/accounts.json';
import recordedPage from '../../../kernel/recorded/agent-page-reader.json';

export const profileReportHandle = 'mira';
export const profileReportAccount = recordedAccounts.accounts[0]!.id;
export const profileReporter = '0192f3a0-6c1e-7b2a-9d4e-000000000811';
export const profileReportId = '0192f3a0-6c1e-7b2a-9d4e-000000000813';
export const profileReportVersion = 'ac'.repeat(32);
export const profileReportProof = 'story-public-profile-turnstile';
export const profileReportChallenge = 'Verify report challenge';
const storyAuthorization = 'Bearer recorded-story-token';
const verificationScript = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type ReportRequest = { authorization: string | null; key: string | null; body: unknown };
type ProfileReportTraffic = { reports: ReportRequest[]; reporterReads: string[] };
let current: ProfileReportTraffic | undefined;

export function profileReportTraffic(): ProfileReportTraffic {
  if (!current) throw new Error('The public profile report fixture was not initialized');
  return current;
}

function installReportChallenge() {
  const browser = window as Window & { turnstile?: unknown };
  const originalWidget = browser.turnstile;
  const widgets = new Map<string, { container: HTMLElement; expire: () => void }>();
  const widget = {
    render(container: HTMLElement, options: { callback: (token: string) => void; 'expired-callback': () => void }) {
      const id = crypto.randomUUID();
      const verify = document.createElement('button');
      verify.type = 'button';
      verify.textContent = profileReportChallenge;
      verify.onclick = () => options.callback(profileReportProof);
      container.replaceChildren(verify);
      widgets.set(id, { container, expire: options['expired-callback'] });
      return id;
    },
    reset(id: string) {
      widgets.get(id)?.expire();
    },
    remove(id: string) {
      widgets.get(id)?.container.replaceChildren();
      widgets.delete(id);
    },
  };

  const originalAppend = document.head.appendChild;
  const append: typeof originalAppend = (node) => {
    if (node instanceof HTMLScriptElement && node.src === verificationScript) {
      node.removeAttribute('src');
      browser.turnstile = widget;
      queueMicrotask(() => node.dispatchEvent(new Event('load')));
    }
    return originalAppend.call(document.head, node) as typeof node;
  };
  document.head.appendChild = append;
  return () => {
    if (document.head.appendChild === append) document.head.appendChild = originalAppend;
    if (browser.turnstile === widget) {
      if (originalWidget === undefined) delete browser.turnstile;
      else browser.turnstile = originalWidget;
    }
  };
}

export function installPublicProfileReportFixture() {
  const state: ProfileReportTraffic = { reports: [], reporterReads: [] };
  current = state;
  const releaseChallenge = installReportChallenge();
  const releaseServer = prepareStoryServerRequests();
  const originalFetch = globalThis.fetch;
  const profile = {
    ...recordedPage.reads.r1.body.accounts[0]!,
    id: profileReportAccount,
    reportProfileVersion: profileReportVersion,
  };
  let accepted = false;
  let withdrawalKey: string | null = null;
  const intercept = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== storyKernelOrigin) return originalFetch(input, init);
    if (request.method === 'POST' && url.pathname === '/v1/pages:read') {
      const { target } = (await request.clone().json()) as { target?: { account?: string } };
      if (target?.account !== profileReportHandle) return originalFetch(request);
      return Response.json({ ...profilePage({ profile }), account: profile.id });
    }
    if (
      request.method === 'GET' &&
      url.pathname === '/v1/accounts' &&
      url.searchParams.get('handle') === profileReportHandle
    )
      return Response.json({ accounts: [profile], next: null });

    const authorization = request.headers.get('authorization');
    if (request.method === 'POST' && url.pathname === '/v1/reports') {
      const body = (await request.json()) as {
        target?: { kind?: string; id?: string };
        reason?: string;
        profileVersion?: string;
        botToken?: string;
      };
      state.reports.push({ authorization, key: request.headers.get('idempotency-key'), body });
      if (
        accepted ||
        authorization !== storyAuthorization ||
        body.target?.kind !== 'account' ||
        body.target.id !== profileReportAccount ||
        body.profileVersion !== profileReportVersion ||
        body.botToken !== profileReportProof ||
        body.reason !== 'spam'
      )
        return Response.json({ code: 'forbidden' }, { status: 403 });
      accepted = true;
      return Response.json(
        { reportId: profileReportId },
        { status: 201, headers: { location: `/v1/reports/${profileReportId}`, [SESSION_HEADER]: 'profile-report' } },
      );
    }
    if (request.method === 'POST' && url.pathname === `/v1/reports/${profileReportId}:withdraw`) {
      const key = request.headers.get('idempotency-key');
      if (!accepted || authorization !== storyAuthorization || !key)
        return Response.json({ code: 'not_found' }, { status: 404 });
      if (!withdrawalKey) {
        // The first response is lost. Refresh and an exact replay can both establish what happened.
        withdrawalKey = key;
        return Response.json({ code: 'deadline_exceeded' }, { status: 503 });
      }
      if (key !== withdrawalKey) return Response.json({ code: 'conflict' }, { status: 409 });
      return Response.json({ reportId: profileReportId, outcome: 'withdrawn' });
    }
    if (request.method === 'GET' && url.pathname === `/v1/reports/${profileReportId}`) {
      const view = url.searchParams.get('view');
      if (!accepted || view !== 'reporter' || authorization !== storyAuthorization)
        return Response.json({ code: 'not_found' }, { status: 404 });
      state.reporterReads.push(view);
      return Response.json(
        {
          report: {
            id: profileReportId,
            target: { kind: 'account', id: profileReportAccount },
            currentAccountHandle: profileReportHandle,
            revisionId: null,
            reason: 'spam',
            evidence: null,
            reporterId: profileReporter,
            createdAt: '2026-12-03T00:00:00.000Z',
            resolvedAt: withdrawalKey ? '2026-12-03T00:01:00.000Z' : null,
            outcome: withdrawalKey ? 'withdrawn' : null,
            targetAvailability: 'available',
          },
        },
        { headers: { [SESSION_HEADER]: 'profile-report' } },
      );
    }
    return originalFetch(input, init);
  }) as typeof fetch;
  globalThis.fetch = intercept;
  return () => {
    if (globalThis.fetch === intercept) globalThis.fetch = originalFetch;
    releaseChallenge();
    releaseServer();
    if (current === state) current = undefined;
  };
}
