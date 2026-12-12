import { AsyncLocalStorage } from 'node:async_hooks';
import { feedCost, type FeedCost } from '../../../../services/kernel/src/feed-visit-trial.ts';
import { partTrial, type PartTrial } from '../../../../services/kernel/src/content/hosted-part-trial.ts';
import type { Access, AccessConfig } from '../../../../services/kernel/src/request/access.ts';
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { sampleNativeMemory, type NativeMemoryObservation } from './native-memory.ts';
import { readBundledWebStages, webReadinessPath } from '../../scripts/bundled-web-startup.ts';
import { nativeViteEnvironment } from './vite-environment.ts';
import { testWorkerBindingsEnvName } from '../../src/test-runtime-binding-config.ts';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Pool } from 'pg';
import {
  createOwnedPostgresSocketDirectory,
  isolatedOwnedPostgresUrl,
  isolatedReyloPostgresUrl,
  listenOwnedPostgresSocketProxy,
  OwnedPostgresAttempts,
  ownedPostgresIsolated,
  settleOwnedPostgresAttempts,
  type OwnedPostgresSocketProxy,
} from './owned-postgres.ts';
import { exportJWK, generateKeyPair } from 'jose';
import { resolveBunCommand } from '../../../../scripts/gate.ts';
import type { SemanticOutcomeDriver } from '../../../../services/kernel/test/semantic/outcome-driver.ts';
import {
  currentNativeLifecycle,
  inspectNativeProcess,
  nativeProcessIsSame,
  settledWithin,
  NativeTestLifecycle,
  type NativeProcessIdentity,
  type NativeProcessOwnership,
} from './lifecycle.ts';
import type { WorkClient } from '../../../../services/kernel/src/work/client.ts';
import type { OpenSearch } from '../../../../services/kernel/src/search/opensearch.ts';
import type {
  DefaultDiscoverySearch,
  DiscoveryServingObservation,
} from '../../../../services/kernel/src/search/default-discovery.ts';
import { systemClock } from '../../../../services/kernel/src/clock.ts';
import type { ReyloAnalysisPreparation } from '../../../../services/kernel/scripts/reylo-cache.ts';
import type { NativeArchivePreview, NativeArchiveStatus } from '../../src/library/archive-entry-recovery/native.ts';
import type { NativeOfflineBookOfferConfig } from '../../src/books/reader/offline-offer.server.ts';
import { libraryEntryStateWrite } from '../../src/library/shelf-params.ts';
import { observeArchiveProgressResponse, type ArchiveProgressResponse } from './archive-progress-observation.ts';
import { archiveLabelIdentity, type ArchiveLabelIdentity } from './archive-label-observation.ts';

// Match the private browser bridge's request budget for forwarded Auth pages and assets.
const NATIVE_AUTH_PAGE_IDLE_SECONDS = 120;

export type NativeCredentials = { authorization: string; cookie?: string };
type LibraryStateRevision = { state: string; revision: number };
type BookShelfEntryObservation = LibraryStateRevision & { subjectId: string };

function libraryStateRevision(value: unknown): LibraryStateRevision | undefined {
  if (!value || typeof value !== 'object' || !('state' in value) || !('revision' in value)) return;
  const { state, revision } = value;
  if (typeof state !== 'string' || !libraryEntryStateWrite(state)) return;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) return;
  return { state, revision };
}

async function bookShelfEntries(response: Response): Promise<BookShelfEntryObservation[] | undefined> {
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { libraryEntries?: unknown } | null;
  if (!Array.isArray(body?.libraryEntries) || body.libraryEntries.length > 20) return;
  const entries: BookShelfEntryObservation[] = [];
  for (const value of body.libraryEntries as unknown[]) {
    const state = libraryStateRevision(value);
    if (!state || !value || typeof value !== 'object' || !('subjectId' in value) || typeof value.subjectId !== 'string')
      return;
    entries.push({ subjectId: value.subjectId, ...state });
  }
  return entries;
}

export type NativeKernelRequest = {
  method: string;
  url: string;
  authorization: string | null;
  idempotencyKey: string | null;
  ifMatch: string | null;
  session: string | null;
  body?: string;
  responseStatus?: number;
  threadHandleMs?: number;
  j3Path?: PartTrial;
  correction?: { start: number; end?: number };
  j3Wall?: { start: number; end?: number; authenticated: number; authMs: number };
  feedCost?: FeedCost;
  feedHandleMs?: number;
  feedProofMs?: number;
  feedProof?: {
    rows: number;
    order: string;
    next: boolean;
    lanes: number[];
    privacy: boolean;
  };
  /** A browser action may start a second lookup before Back completes. Never export the request. */
  discoveryAttempt?: {
    received: number;
    actor?: 'anonymous' | 'account';
    repeat?: boolean;
    hasText?: boolean;
    continuation?: boolean;
  };
  discovery?: {
    elapsedMs?: number;
    stages: Pick<
      DiscoveryServingObservation,
      'stage' | 'result' | 'generation' | 'generationState' | 'captureRole' | 'witness'
    >[];
  };
  validLabelUndoRevision?: boolean;
  /** Direct fixture API traffic is excluded from browser/BFF transport observations. */
  fixtureRequest?: boolean;
  archiveEntry?: ArchiveEntryResponse;
  archiveProgress?: ArchiveProgressResponse;
  archiveLabel?: ArchiveLabelIdentity;
  libraryStateCommand?: LibraryStateRevision;
  libraryStateAcknowledgement?: LibraryStateRevision;
  /** Bounded row coordinates from the installed Book shelf list response. */
  bookShelfEntries?: BookShelfEntryObservation[];
  /** Only the subject selector is retained for observed Hosted checkpoint saves. */
  hostedReadingSubjectId?: string;
  threadCreation?: {
    id?: string;
    placeId?: string;
    boardId?: string;
    title?: string;
    postId?: string;
    revisionId?: string;
    authorId?: string;
    location: string | null;
  };
  failure?: { status: number; body: string };
  authorizationDecision?: { status: number; body: string };
  /** Observed at the installed production Access methods, never inferred from HTTP success. */
  access?: { actorId: string | null; authenticated: boolean; authorized: boolean };
};
type KernelRequestChange = [index: number, request: NativeKernelRequest];

export type NativeKernelFailureInjection = {
  method: string;
  path: string;
  search?: string;
  bodyIncludes?: string;
  status: number;
  body: string;
};
export type NativeAccountOperationActor = {
  accountId: string;
  scopes: readonly string[];
};
export type NativeWebServices = Pick<
  NativeWebStack,
  'authPersona' | 'configureAcceptedAnswerPlace' | 'databaseUrl' | 'kernelOrigin'
> & {
  /** Service setup uses an issued bearer directly, before a website session can exist. */
  kernel(path: string, init?: RequestInit): Promise<Response>;
};

type NativeWebRestart = {
  publicOrigin: string;
  authIssuer?: string;
  nativeOfflineBookOffer?: NativeOfflineBookOfferConfig;
};

export type NativeWebStackOptions = {
  /** Serve the bundled TanStack client to the private browser across document navigations. */
  bundledClient?: boolean;
  /** Expose the owned Kernel and Auth for fixture writes during production Web startup. */
  onServicesReady?(services: NativeWebServices): void;
  /** Admit an explicit offline sitemap export in this isolated Worker. */
  sitemapExportToken?: string;
  /** Register the requesting application on the isolated Auth issuer, with no standing personal grants. */
  externalConsentClient?: { clientId: string; displayName: string; scopes: string[] };
  /** Observe actual Access results for the frozen personal boundary contract. */
  observePersonalAccess?: boolean;
  j3PathArm?: PartTrial['arm'];
  /** Bind one real private contribution recipient in the isolated Kernel database. */
  contributionProgressTrial?: boolean;
  /** Give the isolated showcase governor the native Global Board-creation grant. */
  localShowcaseBoardCreation?: boolean;
  /** Bind the native mixed Discovery reader to this stack's Search worker. */
  mixedDiscovery?: boolean;
  observeFeedVisit?: boolean;
  /** Collect only the bounded readiness stages and result codes for actual mixed searches. */
  observeDiscovery?: boolean;
  /** Admit the original Semantic editor's native actions and synchronize its Account Agent. */
  semanticFirstPublicEditor?: boolean;
  /** Restrict test-only native write-rate changes to an explicitly configured fixture stack. */
  writeRateOverrides?: string;
  /** Public Turnstile bindings for a browser fixture's owned verification script. */
  reportVerification?: { siteKey: string; scriptUrl: string };
  /** Collect elapsed spans from this isolated Book fixture's durable Search worker. */
  observeBookSearchPreparation?: boolean;
  /** Observe Book shelf row coordinates and entry state updates. */
  observeBookLibraryState?: boolean;
  /** Observe the exact Thread and opening identifiers returned to the native Web composer. */
  observeThreadCreation?: boolean;
  /** Observe Entry upload and preview responses for the mounted Archive fixture. */
  observeArchiveEntry?: boolean;
  /** Observe Progress intake and the first retained evidence readers in the mounted Archive fixture. */
  observeArchiveProgress?: boolean;
  /** Enable the production Commerce composition against an owned Stripe API fixture. */
  commerce?: {
    apiHost: string;
    webhookSecret: string;
    successUrl: string;
    cancelUrl: string;
    /** Allow the disposable commerce fixture to advance the HTTP Kernel command clock. */
    payoutClock?: boolean;
  };
  /** Bind Wallet, Spot and opt-in Market features to this stack's disposable test book. */
  economy?: {
    bookId: string;
    node: string;
    market?: { itemHomeId: string; feeAccountId: string; feeBps: bigint; policyVersion: bigint };
    auction?: true;
  };
  /** Browser-visible HTTPS Auth origin for native WebAuthn ceremonies. */
  issuerOrigin?: string;
  /** Test-only certificate for the reserved HTTPS website origin. */
  webTls?: { certificate: string; key: string };
  /** Enable native Website sign-in only for this fixture's exact HTTPS Web origin. */
  nativeBookSignIn?: boolean;
  /** Initial offset for the isolated native Auth trusted clock. */
  authClockOffsetSeconds?: number;
};

const archiveEntrySections = ['entries', 'labels'] as const;
type ArchiveEntryResponse = Awaited<ReturnType<typeof observeArchiveEntryResponse>>;

async function observeArchiveEntryResponse(request: Request, url: URL, response: Response) {
  const upload = request.method === 'POST' && url.pathname === '/v1/libraryArchiveMerges';
  const preview = request.method === 'GET' && /^\/v1\/libraryArchiveMerges\/[^/]+\/preview$/u.test(url.pathname);
  if (!upload && !preview) return;
  const headers = {
    json: response.headers.get('content-type')?.split(';')[0] === 'application/json',
    privateNoStore: response.headers.get('cache-control') === 'private, no-store',
  };
  const operation = upload ? ('upload' as const) : ('preview' as const);
  const firstPage = preview && url.searchParams.get('after') === '-1';
  if (!response.ok || !headers.json) return { operation, firstPage, headers, result: null };
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as NativeArchiveStatus | NativeArchivePreview | null;
  if (!body || !Array.isArray(body.coverage)) return { operation, firstPage, headers, result: null };
  return {
    operation,
    firstPage,
    headers,
    result: {
      state: ['ready', 'cancelled', 'expired'].includes(body.state) ? body.state : 'other',
      expiry: 'expiresAt' in body ? (Date.parse(body.expiresAt) > Date.now() ? 'future' : 'invalid-or-past') : null,
      coverage: archiveEntrySections.map((section) => {
        const item = body.coverage.find((row) => row.section === section);
        return {
          section,
          present: item?.capture === 'present',
          requiresMapping: item?.treatment === 'requires-explicit-mapping',
        };
      }),
      window:
        'records' in body
          ? {
              rows: body.records.length,
              hasNext: body.next !== null,
              matches: archiveEntrySections.flatMap((section) =>
                body.records
                  .filter((row) => row.section === section)
                  .map(({ ordinal, status }) => ({
                    section,
                    ordinal,
                    status: ['unresolved', 'unsupported', 'applying', 'acknowledged'].includes(status)
                      ? status
                      : 'other',
                  })),
              ),
            }
          : null,
    },
  };
}
export type NativeWebStack = {
  /** Read-only observation clients must use these owned database addresses. */
  databaseUrl: string;
  authDatabaseUrl: string;
  searchWorker?: { prefix: string; executorId: string };
  kernelOrigin: string;
  authIssuer: string;
  /** The canonical issuer advertised by discovery, before the optional proxy listener. */
  issuerOrigin: string;
  web: string;
  /** Read fixture identity. Explicit scopes issue a variant; renewal uses the original scopes. */
  authPersona(
    persona: string,
    scopes?: readonly string[] | 'renew',
  ): Promise<{ accountId: string; email: string; authorization: string }>;
  /** Confirm the production Auth host has its native operation boundary configured. */
  enableAccountOperations(): Promise<void>;
  /** Bind the isolated Kernel's production question gate to its one fixture Board. */
  configureAcceptedAnswerPlace(placeId: string): Promise<void>;
  /** Read real Auth /session proofs observed on account-operation requests. */
  accountOperationActors(): Promise<readonly NativeAccountOperationActor[]>;
  /** This fixture's separate automated workflow needs a native approval fixture port. */
  createAutomatedActor(operator: string, handle: string, authCookie: string): Promise<{ accountId: string }>;
  /** Flushes browser/Auth request observations into this receipt. */
  flushObservations(): Promise<void>;
  /** Install the Auth page app on the issuer; undefined removes the page routing. */
  routeAuthPages(handler?: (request: Request) => Response | Promise<Response>): Promise<string>;
  kernel(path: string, init?: RequestInit, persona?: string): Promise<Response>;
  request(url: string, persona?: string, headers?: Record<string, string>): Promise<Response>;
  credentials(persona: string): Promise<NativeCredentials>;
  advanceAuthClock(seconds: number): Promise<void>;
  setCommercePayoutClock(at: string): Promise<void>;
  /** Flushes kernel requests made by the production Worker into this observer. */
  refreshKernelRequests(): Promise<void>;
  kernelRequests(): readonly NativeKernelRequest[];
  /** Read the current observations, including pending requests, without draining the Kernel. */
  sampleKernelRequests(): Promise<readonly NativeKernelRequest[]>;
  /** Flush requests made by a browser page into the parent test process. */
  syncKernelRequests(): Promise<void>;
  /** Inject a single native HTTP failure at the owned Worker-to-kernel boundary. */
  injectKernelFailureOnce(failure: NativeKernelFailureInjection): Promise<void>;
  /** Fail the first ordinary read of the next successfully created subject. */
  injectCreatedSubjectReadFailureOnce(failure: { status: number; body: string }): Promise<void>;
  webOutput(): string;
  flushKernelRequests(): Promise<void>;
  workerLogs(): Promise<string>;
  peakMemoryBytes(): number;
  memoryObservation?(): NativeMemoryObservation | null;
  restartWeb(options: NativeWebRestart): Promise<void>;
  stop(): Promise<void>;
};

type WebProcess = {
  child: ChildProcess;
  identity: NativeProcessIdentity;
  stateDirectory: string;
  exited: Promise<void>;
  output(): string;
};

const webRoot = resolve(import.meta.dir, '../..');
const repositoryRoot = resolve(webRoot, '../..');
const kernelRoot = resolve(repositoryRoot, 'services/kernel');
const nativeWebsiteHost = 'web.native.rezics.com';
const nativeAuthTestIssuer = process.env.NATIVE_AUTH_TEST_ISSUER;
const webStartupTimeoutMs = 720_000;
export const bundledWebFixtureTimeoutMs = webStartupTimeoutMs + 120_000;

function fetchNativeWebsite(input: string | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.hostname !== nativeWebsiteHost) return fetch(input, init);
  if (init?.body !== undefined)
    return Promise.reject(new Error('Native website TLS fetch only accepts bodyless requests'));
  return new Promise((resolve, reject) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    headers.host = url.host;
    const target = new URL(url);
    target.hostname = '127.0.0.1';
    const request = httpsRequest(
      target,
      { method: init?.method ?? 'GET', headers, rejectUnauthorized: false, servername: nativeWebsiteHost },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer | Uint8Array) => chunks.push(Buffer.from(chunk)));
        response.on('error', reject);
        response.on('end', () => {
          const responseHeaders = new Headers();
          for (const [name, value] of Object.entries(response.headers)) {
            if (value === undefined) continue;
            if (name === 'set-cookie' && Array.isArray(value)) {
              for (const cookie of value) responseHeaders.append(name, cookie);
            } else responseHeaders.set(name, Array.isArray(value) ? value.join(', ') : String(value));
          }
          resolve(
            new Response(Buffer.concat(chunks), {
              status: response.statusCode ?? 502,
              statusText: response.statusMessage,
              headers: responseHeaders,
            }),
          );
        });
      },
    );
    request.on('error', reject);
    if (init?.signal) {
      if (init.signal.aborted) request.destroy(init.signal.reason);
      else init.signal.addEventListener('abort', () => request.destroy(init.signal!.reason), { once: true });
    }
    request.end();
  });
}

async function freePort(): Promise<number> {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => new Response(),
  });
  const port = server.port;
  server.stop(true);
  return port;
}

// Forward milestones and module counts from webStartupLog. Other Worker output can contain request data.
function workerStartupMilestone(output: string): string {
  const milestones = output.matchAll(
    /^\[web-startup\] trace=[\w.-]+ pid=\d+ stage=(entry-start|(?:check-custody|messages-preparation)-(?:start|complete)|child-start|config-(?:selected|resolved)|server-initialization-(?:start|configured)|listen|module-graph)\b(?: environment=(ssr|client) modules=(\d{1,8})\b)?/gm,
  );
  const last = Array.from(milestones).at(-1);
  if (!last) return 'unobserved';
  return last[2] ? `${last[1]} ${last[2]}Modules=${last[3]}` : last[1]!;
}

function startWeb(
  origin: string,
  kernelOrigin: string,
  publicOrigin: string,
  authEnvironment: NodeJS.ProcessEnv,
  stateDirectory: string,
  onOwnedGroup: (child: ChildProcess, stateDirectory: string) => void,
): WebProcess & { waitUntilReady(): Promise<void> } {
  const env: NodeJS.ProcessEnv = {
    ...nativeViteEnvironment(process.env),
    ...authEnvironment,
    KERNEL_ORIGIN: kernelOrigin,
    PUBLIC_ORIGIN: publicOrigin,
    REZICS_TEST_RUNTIME: '1',
    WEB_TEST_STATE_DIR: stateDirectory,
    WEB_TEST_STATE_INSTANCE_DIR: stateDirectory,
    WEB_DEV_ALLOW_ANY_HOST: '1',
    WRANGLER_SEND_METRICS: 'false',
  };
  const child = spawn(
    process.execPath,
    ['run', 'dev', '--host', '127.0.0.1', '--port', new URL(origin).port, '--strictPort'],
    {
      cwd: webRoot,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
    },
  );
  onOwnedGroup(child, stateDirectory);
  const identity = child.pid ? inspectNativeProcess(child.pid) : undefined;
  if (!identity || identity.pgid !== identity.pid)
    throw new Error('Native web Worker did not start in an owned process group');
  const bundled = env.NATIVE_WEB_BUNDLED_CLIENT === '1';
  let stage = 'launch';
  const reportStage = (next: string) => {
    stage = next;
    process.send?.({ bundledStage: stage } satisfies HostReply);
  };
  const readStages = readBundledWebStages(reportStage);
  if (bundled) {
    reportStage(stage);
    child.stderr.on('data', readStages);
  }
  let output = '';
  for (const stream of [child.stdout, child.stderr])
    stream?.on('data', (chunk: Buffer) => {
      output = (output + chunk).slice(-12_000);
    });
  let spawnError: Error | undefined;
  child.once('error', (error) => {
    spawnError = error;
  });
  let ended = false;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()).once('error', () => resolve()));
  const startupDetail = () =>
    bundled ? `stage=${stage} exit=${child.exitCode ?? 'none'} signal=${child.signalCode ?? 'none'}` : output;
  const failIfExited = () => {
    if (spawnError)
      throw new Error(`web Worker could not start: ${spawnError.message}\n${startupDetail()}`, { cause: spawnError });
    if (ended || child.exitCode !== null || child.signalCode !== null)
      throw new Error(`web Worker exited during startup: ${startupDetail()}`);
  };
  child.once('exit', (code, signal) => {
    if (bundled && stage !== 'http-ready') {
      reportStackProgress(
        `Native web production startup exit: stage=${stage} exit=${code ?? 'none'} signal=${signal ?? 'none'}`,
      );
    }
  });
  child.once('close', () => {
    ended = true;
  });
  // Vite configuration, Paraglide and the Cloudflare plugin's Worker graph load run before the port listens.
  // On a loaded check host that took more than four minutes, so this probe allows 720 seconds; it still
  // requires the real Worker's 404 for an unknown subject.
  return {
    child,
    identity,
    stateDirectory,
    exited,
    output: () => output,
    async waitUntilReady() {
      const deadline = Date.now() + webStartupTimeoutMs;
      const started = performance.now();
      // Publication writes overlap this probe. Report through the host before its parent deadline.
      const checkpoints = process.env.NATIVE_WEB_STARTUP_READINESS === 'services' ? [0, 15_000, 45_000, 90_000] : [];
      let nextReport = bundled ? 0 : checkpoints.shift();
      let attempts = 0;
      let timeouts = 0;
      let lastStatus: number | undefined;
      while (Date.now() < deadline) {
        failIfExited();
        attempts++;
        const signal = AbortSignal.timeout(5000);
        let phase = 'headers';
        let outcome = 'unexpected-status';
        try {
          const response = await fetchNativeWebsite(`${origin}${webReadinessPath}`, {
            redirect: 'manual',
            signal,
          });
          lastStatus = response.status;
          phase = 'body';
          await response.arrayBuffer();
          failIfExited();
          if (response.status === 404) {
            if (bundled) {
              child.stderr.off('data', readStages);
              reportStage('http-ready');
            }
            return;
          }
        } catch (error) {
          failIfExited();
          if (signal.aborted) {
            timeouts++;
            outcome = 'timeout';
          } else {
            const code = (error as NodeJS.ErrnoException | null)?.code;
            outcome =
              code === 'ECONNREFUSED' || code === 'ConnectionRefused' ? 'connection-refused' : 'transport-error';
          }
        }
        const elapsedMs = Math.round(performance.now() - started);
        if (nextReport !== undefined && elapsedMs >= nextReport) {
          nextReport = bundled ? elapsedMs + 30_000 : checkpoints.shift();
          reportStackProgress(
            `Native web Worker readiness: elapsedMs=${elapsedMs} stage=${bundled ? stage : workerStartupMilestone(output)} attempts=${attempts} timeouts=${timeouts} phase=${phase} outcome=${outcome} lastStatus=${lastStatus ?? 'none'}`,
          );
        }
        await Bun.sleep(250);
      }
      throw new Error(`web Worker startup timed out: ${startupDetail()}`);
    },
  };
}

async function stopWeb(web: WebProcess | undefined): Promise<void> {
  if (!web) return;
  const { child, identity, exited } = web;
  const processGroup = child.pid;
  const groupExists = () => {
    if (!processGroup) return false;
    try {
      process.kill(-processGroup, 0);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false;
      throw error;
    }
  };
  const leaderAlive = () => nativeProcessIsSame(identity);
  const waitForGroup = async (milliseconds: number) => {
    const deadline = Date.now() + milliseconds;
    while (groupExists()) {
      if (Date.now() >= deadline) return false;
      await Bun.sleep(50);
    }
    return (
      (await settledWithin(
        exited.then(() => true),
        1_000,
      )) === true
    );
  };
  if (groupExists() && leaderAlive()) {
    try {
      process.kill(-processGroup!, 'SIGTERM');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    }
    if (!(await waitForGroup(10_000))) {
      if (leaderAlive()) {
        try {
          process.kill(-processGroup!, 'SIGKILL');
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
        }
        await waitForGroup(2_000);
      }
      throw new Error('web Worker did not stop gracefully');
    }
  }
}

function errorDetails(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const details = [error.stack ?? error.message];
  if (error.cause) details.push(errorDetails(error.cause));
  if (error instanceof AggregateError) details.push(...error.errors.map(errorDetails));
  return details.join('\n');
}

async function startDurableWorker(
  environment: NodeJS.ProcessEnv,
  observeBookSearch: boolean,
): Promise<{
  pid?: number | undefined;
  identity?: NativeProcessIdentity | undefined;
  logs(): string;
  stop(): Promise<void>;
}> {
  const child = spawn(
    process.execPath,
    [
      // The native Worker uses fixture storage, never a developer's Kernel .env.
      '--no-env-file',
      '--preload',
      'reylo/register',
      '--preload',
      resolve(webRoot, 'tests/native/native-media-storage-fetch.ts'),
      '--preload',
      './test/support/fixture-event-types.ts',
      ...(observeBookSearch ? ['--preload', './test/support/book-preparation-observer.ts'] : []),
      'src/worker.ts',
    ],
    {
      cwd: resolve(repositoryRoot, 'services/kernel'),
      env: { ...process.env, ...environment },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const identity = child.pid ? inspectNativeProcess(child.pid) : undefined;
  let output = '';
  let started!: () => void;
  let failed!: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    started = resolve;
    failed = reject;
  });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const capture = (chunk: Buffer | string) => {
    output = (output + chunk).slice(-12_000);
    if (output.includes('Worker ready')) started();
  };
  child.stderr?.on('data', capture);
  if (observeBookSearch && child.stdout) {
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (line.startsWith('book-search-timing ')) reportStackProgress(line);
      else capture(line + '\n');
    });
  } else child.stdout?.on('data', capture);
  child.once('error', failed);
  child.once('exit', (code, signal) => failed(new Error(`Durable worker exited ${code ?? signal}: ${output}`)));
  const timer = setTimeout(() => failed(new Error(`Durable worker startup timed out: ${output}`)), 120_000);
  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= (async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      // Durable workflows can remain asleep beyond the lifetime of a fixture.
      // Give production shutdown a grace period, then terminate only our worker
      // before dropping its database; never wait for scheduled work to wake up.
      try {
        const graceful = await settledWithin(
          exited.then(() => true),
          10_000,
        );
        if (graceful) return;
        child.kill('SIGKILL');
        const killed = await settledWithin(
          exited.then(() => true),
          2_000,
        );
        if (!killed) throw new Error('Native durable Worker did not exit after SIGKILL');
      } finally {
        // The exit event is the ownership boundary; inherited diagnostic pipes
        // may close later if a child forgot to release them.
      }
    })());
  try {
    await ready;
    return {
      pid: child.pid,
      identity,
      logs() {
        // Book reads worker logs only at the existing Search timeout. Flush the timing buffer alongside that snapshot.
        if (observeBookSearch && child.exitCode === null && child.signalCode === null) child.kill('SIGUSR2');
        return output;
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** CREATE DATABASE TEMPLATE waits while any other session is on the migrated database. */
async function disconnectTemplateSessions(databaseUrl: string): Promise<void> {
  const source = new URL(databaseUrl);
  const template = decodeURIComponent(source.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(template)) throw new Error('Unsafe template database name');
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const admin = new Pool({
    connectionString: adminUrl.href,
    max: 1,
    connectionTimeoutMillis: 1500,
    statement_timeout: 5000,
  });
  try {
    const terminated = await settledWithin(
      admin
        .query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [template],
        )
        .then(() => true as const),
      8_000,
    );
    if (terminated !== true) throw new Error('Disconnecting template sessions exceeded 8000ms');
  } finally {
    await settledWithin(
      admin.end().then(() => true),
      1_000,
    );
  }
}

function publishedPostgresUrl(container: string): string {
  const portResult = Bun.spawnSync(['docker', 'port', container, '5432/tcp']);
  if (portResult.exitCode !== 0)
    throw new Error(`Could not get owned PostgreSQL port: ${portResult.stderr.toString()}`);
  const port = Number(portResult.stdout.toString().match(/127\.0\.0\.1:(\d+)/)?.[1]);
  if (!Number.isInteger(port) || port <= 0)
    throw new Error(`Could not parse owned PostgreSQL port: ${portResult.stdout.toString()}`);
  return `postgres://rezics:rezics@127.0.0.1:${port}/rezics?sslmode=disable`;
}

function postgresContainerLogs(container: string): string {
  const inspect = Bun.spawnSync([
    'docker',
    'inspect',
    '-f',
    '{{.HostConfig.NetworkMode}} {{.State.Status}}',
    container,
  ]);
  const logs = Bun.spawnSync(['docker', 'logs', '--tail', '80', container]);
  return `network ${inspect.stdout.toString().trim()}\n${logs.stdout}${logs.stderr}`;
}

async function waitForOwnedPostgres(container: string, databaseUrl: string, socketDirectory?: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  const socketPath = socketDirectory ? join(socketDirectory, '.s.PGSQL.5432') : undefined;
  while (true) {
    const inspect = Bun.spawnSync([
      'docker',
      'inspect',
      '-f',
      '{{.State.Running}} {{.State.Status}} {{.State.Error}}',
      container,
    ]);
    const status = inspect.stdout.toString().trim();
    if (inspect.exitCode !== 0 || !status.startsWith('true')) {
      throw new Error(
        `Disposable PostgreSQL container is not running (${status || inspect.stderr.toString()}).\n${postgresContainerLogs(container)}`,
      );
    }
    if (socketPath && !existsSync(socketPath)) {
      if (Date.now() >= deadline)
        throw new Error(`Disposable PostgreSQL did not create ${socketPath}.\n${postgresContainerLogs(container)}`);
      await Bun.sleep(500);
      continue;
    }
    const probe = new Pool({
      ...(socketDirectory
        ? {
            host: socketDirectory,
            port: 5432,
            user: 'rezics',
            password: 'rezics',
            database: 'rezics',
            ssl: false,
          }
        : { connectionString: databaseUrl }),
      connectionTimeoutMillis: 1500,
      max: 1,
    });
    try {
      await probe.query('SELECT 1');
      return;
    } catch (error) {
      if (Date.now() >= deadline)
        throw new Error(
          `Disposable PostgreSQL did not become ready at ${databaseUrl}.\n${postgresContainerLogs(container)}`,
          { cause: error },
        );
      await Bun.sleep(500);
    } finally {
      await probe.end();
    }
  }
}

/** Published owned template: stable `/rezics` on dialable TCP, with no socket host. */
function ownedTcpTemplateUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (
    url.protocol !== 'postgres:' ||
    url.username !== 'rezics' ||
    url.hostname !== '127.0.0.1' ||
    url.pathname !== '/rezics'
  )
    return false;
  const entries = [...url.searchParams.entries()];
  return entries.length === 1 && entries[0]![0] === 'sslmode' && entries[0]![1] === 'disable';
}

/**
 * Reuse the host analysis for this process's migrated TCP template.
 * Returns undefined when the shared producer cannot handle the input; schema and generation failures propagate.
 */
async function adoptOwnedKernelAnalysisCache(
  container: string | undefined,
  socketDirectory: string | undefined,
  incomingDatabaseUrl: string | undefined,
): Promise<ReyloAnalysisPreparation | undefined> {
  const databaseUrl = process.env.DATABASE_URL;
  if (incomingDatabaseUrl || !container || socketDirectory || !databaseUrl || !ownedTcpTemplateUrl(databaseUrl))
    return undefined;
  const { schemaDumps } = await import('../../../../services/kernel/scripts/database.ts');
  const { prepareReyloAnalysisCache } = await import('../../../../services/kernel/scripts/reylo-cache.ts');
  const previousContainer = process.env.KERNEL_DATABASE_CONTAINER;
  process.env.KERNEL_DATABASE_CONTAINER = container;
  let dumps: Record<string, string>;
  try {
    dumps = schemaDumps(databaseUrl, kernelRoot);
  } finally {
    if (previousContainer === undefined) delete process.env.KERNEL_DATABASE_CONTAINER;
    else process.env.KERNEL_DATABASE_CONTAINER = previousContainer;
  }
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    KERNEL_DATABASE_CONTAINER: container,
  };
  delete environment.REYLO_CONFIG;
  const analysis = await prepareReyloAnalysisCache(environment, {
    workspace: kernelRoot,
    schemaWorkspace: kernelRoot,
    schemaDumps: () => dumps,
    allowDirectDatabase: true,
    requireAnalysis: true,
  });
  if (!analysis.available || !analysis.environment.REYLO_CONFIG) {
    analysis.dispose();
    return undefined;
  }
  return analysis;
}

async function startStack(): Promise<
  Omit<NativeWebStack, 'kernel' | 'request' | 'routeAuthPages' | 'kernelRequests' | 'sampleKernelRequests'> & {
    websiteReady: Promise<void>;
    routeAuthPages(origin?: string): Promise<string>;
    takeKernelRequestChanges(): KernelRequestChange[];
  }
> {
  const mixedDiscovery = process.env.NATIVE_WEB_MIXED_DISCOVERY === '1';
  const observeDiscovery = mixedDiscovery && process.env.NATIVE_WEB_OBSERVE_DISCOVERY === '1';
  let kernelServer: ReturnType<typeof Bun.serve> | undefined;
  let authServer: ReturnType<typeof Bun.serve> | undefined;
  const activeKernelRequests = new Set<Promise<Response>>();
  const injectedKernelFailures: NativeKernelFailureInjection[] = [];
  const createdSubjectReadFailures = new Map<string, { status: number; body: string }>();
  let pendingCreatedSubjectReadFailure: { status: number; body: string } | undefined;
  let durableWorker:
    | {
        pid?: number | undefined;
        identity?: NativeProcessIdentity | undefined;
        logs(): string;
        stop(): Promise<void>;
      }
    | undefined;
  let webProcess: WebProcess | undefined;
  let driver: SemanticOutcomeDriver | undefined;
  let postgresContainer: string | undefined;
  let postgresSocketDirectory: string | undefined;
  let postgresSocketProxy: OwnedPostgresSocketProxy | undefined;
  let runtimeDirectory: string | undefined;
  let analysisCache: { dispose(): void } | undefined;
  let consentServer: { env: Record<string, string>; close(): Promise<void> } | undefined;
  let closeAuth: (() => Promise<void>) | undefined;
  let closePageWorkflows: (() => Promise<void>) | undefined;
  let commerceWorkClient: Promise<WorkClient> | undefined;
  let search: OpenSearch | undefined;
  let discovery: DefaultDiscoverySearch | undefined;
  let previousDiscovery: string | undefined;
  const searchPrefix = `native-web-${randomBytes(12).toString('hex')}-`;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const postgresAttemptsDirectory = originalDatabaseUrl
    ? undefined
    : process.env.NATIVE_WEB_POSTGRES_ATTEMPTS_DIRECTORY;
  const originalReyloConfig = process.env.REYLO_CONFIG;
  let stopped: Promise<void> | undefined;
  let peakMemory = process.memoryUsage().rss;
  let memory: NativeMemoryObservation | null = null;
  const hostIdentity = inspectNativeProcess(process.pid);
  const testIssuer = nativeAuthTestIssuer;
  const testWebsiteHost = process.env.NATIVE_WEB_TEST_HOST || undefined;
  const testWebsiteCertificate = process.env.NATIVE_WEB_TEST_TLS_CERT || undefined;
  const testWebsiteKey = process.env.NATIVE_WEB_TEST_TLS_KEY || undefined;
  const testWebsiteTls = Boolean(testWebsiteHost || testWebsiteCertificate || testWebsiteKey);
  const testNativeBookSignIn = process.env.NATIVE_WEB_TEST_NATIVE_BOOK_SIGN_IN === '1';
  if (testNativeBookSignIn && !testWebsiteTls)
    throw new Error('Native Book sign-in requires the HTTPS website fixture');
  if (
    testWebsiteTls &&
    (!testIssuer || testWebsiteHost !== nativeWebsiteHost || !testWebsiteCertificate || !testWebsiteKey)
  )
    throw new Error('Native website TLS requires the reserved host and the Auth test issuer');
  const sampleMemory = (phase?: string) => {
    memory = sampleNativeMemory([
      { role: 'fixture-host', pid: process.pid, identity: hostIdentity },
      { role: 'durable-worker', pid: durableWorker?.pid, identity: durableWorker?.identity },
      { role: 'web-worker', pid: webProcess?.child.pid, identity: webProcess?.identity },
    ]);
    peakMemory = Math.max(peakMemory, memory.processes.observedRssBytes ?? process.memoryUsage().rss);
    if (phase) reportStackProgress(`Native web stack memory ${phase}: ${JSON.stringify(memory)}`);
  };
  const memorySampler = setInterval(sampleMemory, 250);
  const accounts = new Map<string, Promise<{ accountId: string; bearer: string }>>();
  let governorScopes: readonly string[] | undefined;
  const kernelRequestChanges = new Map<number, NativeKernelRequest>();
  let nextKernelRequestIndex = 0;
  const accountOperationActors: NativeAccountOperationActor[] = [];
  const getAccount = (persona: string): Promise<{ accountId: string; bearer: string }> => {
    let account = accounts.get(persona);
    if (!account) {
      account =
        persona === 'governor'
          ? governorScopes
            ? driver!.fixtures.person(persona, { scopes: governorScopes })
            : Promise.reject(new Error('Native governance credentials are not initialized'))
          : persona === 'verified-agent'
            ? getAccount('editor').then((operator) => driver!.fixtures.verifiedAutomated(persona, operator))
            : driver!.fixtures.person(persona);
      accounts.set(persona, account);
    }
    return account;
  };
  const stop = () =>
    (stopped ??= (async () => {
      const errors: unknown[] = [];
      const attempt = async (close: () => unknown | Promise<unknown>) => {
        try {
          await close();
        } catch (error) {
          errors.push(error);
        }
      };
      clearInterval(memorySampler);
      console.info('Native web stack cleanup: stopping listeners and durable worker');
      await Promise.all([
        attempt(() => stopWeb(webProcess)),
        attempt(() => authServer?.stop(true)),
        attempt(async () => {
          // Match the production HTTP host: drain handlers before closing the
          // pools they use, including requests whose clients disconnected.
          await kernelServer?.stop(false);
          await Promise.allSettled([...activeKernelRequests]);
          console.info('Native web stack cleanup: kernel HTTP handlers drained');
        }),
        attempt(() => durableWorker?.stop()),
      ]);
      await attempt(() => discovery?.close());
      await attempt(() => consentServer?.close());
      consentServer = undefined;
      if (commerceWorkClient)
        await attempt(async () => {
          await (await commerceWorkClient!).close();
        });
      webProcess = undefined;
      kernelServer = undefined;
      durableWorker = undefined;
      if (search) {
        // Both the HTTP service and the default worker are now drained. Resolve
        // only this stack's namespace, and delete explicit physical index names.
        await attempt(async () => {
          const { body } = await search!.request<{ indices: { name: string }[] }>(
            'GET',
            `/_resolve/index/${searchPrefix}*`,
            undefined,
            { query: { expand_wildcards: 'all' } },
          );
          for (const { name } of body.indices) {
            await attempt(async () => {
              if (!name.startsWith(searchPrefix)) throw new Error('Index escaped native stack prefix');
              await search!.request('DELETE', `/${encodeURIComponent(name)}`);
            });
          }
        });
        const { OpenSearchError } = await import('../../../../services/kernel/src/search/opensearch.ts');
        const { SEARCH_TEMPLATE, HIT_TEMPLATE, SUGGEST_TEMPLATE, FACET_TEMPLATE } =
          await import('../../../../services/kernel/src/search/query.ts');
        for (const name of [SEARCH_TEMPLATE, HIT_TEMPLATE, SUGGEST_TEMPLATE, FACET_TEMPLATE]) {
          await attempt(async () => {
            try {
              await search!.request('DELETE', `/_scripts/${searchPrefix}${name}`);
            } catch (error) {
              if (!(error instanceof OpenSearchError && error.status === 404)) throw error;
            }
          });
        }
      }
      // Auth holds the harness's kernel Access and registration ports. Drain it
      // while those ports and their pool still exist, then release the kernel.
      console.info('Native web stack cleanup: closing Auth fixture');
      await attempt(() => closePageWorkflows?.());
      await attempt(() => closeAuth?.());
      console.info('Native web stack cleanup: closing kernel fixture');
      await attempt(() => driver?.close());
      console.info('Native web stack cleanup: kernel fixture closed');
      await attempt(() => {
        analysisCache?.dispose();
        analysisCache = undefined;
      });
      if (runtimeDirectory) await attempt(() => rm(runtimeDirectory!, { recursive: true, force: true }));
      if (postgresSocketProxy) {
        await attempt(() => postgresSocketProxy!.close());
        postgresSocketProxy = undefined;
      }
      if (postgresAttemptsDirectory) {
        console.info('Native web stack cleanup: settling owned PostgreSQL attempts');
        await attempt(() => settleOwnedPostgresAttempts(process.pid, postgresAttemptsDirectory));
      }
      if (postgresSocketDirectory) {
        await attempt(() => rm(postgresSocketDirectory!, { recursive: true, force: true }));
        postgresSocketDirectory = undefined;
      }
      if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = originalDatabaseUrl;
      if (originalReyloConfig === undefined) delete process.env.REYLO_CONFIG;
      else process.env.REYLO_CONFIG = originalReyloConfig;
      if (errors.length) throw new AggregateError(errors, 'Native web stack cleanup failed');
      console.info('Native web stack cleanup: complete');
    })());
  try {
    reportStackProgress('Native web stack startup: registering kernel SQL modules');
    const { testReceiptKeys } = await import('../../../../services/kernel/test/support/receipt-keys.ts');
    process.env.KERNEL_RECEIPT_KEYS = [...testReceiptKeys().keys]
      .map(([version, key]) => `${version}:${Buffer.from(key).toString('base64url')}`)
      .join(',');
    // Match the kernel test preload before evaluating anything that imports SQL.
    await import(new URL('../../../../services/kernel/node_modules/reylo/src/register.js', import.meta.url).href);
    reportStackProgress('Native web stack startup: kernel SQL modules registered');
    if (!process.env.DATABASE_URL) {
      reportStackProgress('Native web stack startup: starting PostgreSQL');
      if (!postgresAttemptsDirectory) throw new Error('Owned PostgreSQL requires an attempt evidence directory');
      const { migrate } = await import('../../../../services/kernel/scripts/database.ts');
      const { startPostgresContainer } = await import('../../../../services/kernel/scripts/check.ts');
      const hosted = process.env.NATIVE_WEB_STACK_HOST === '1';
      // A process in a private netns reaches the owned database through its filesystem socket.
      postgresSocketDirectory = ownedPostgresIsolated() ? await createOwnedPostgresSocketDirectory() : undefined;
      if (hosted && postgresSocketDirectory) process.send?.({ postgresSocketDirectory } satisfies HostReply);
      postgresContainer = startPostgresContainer(undefined, {
        durable: mixedDiscovery,
        attemptNonces: new OwnedPostgresAttempts(postgresAttemptsDirectory),
        ...(postgresSocketDirectory ? { socketDirectory: postgresSocketDirectory } : {}),
        ...(process.env.REZICS_CHECK_RUN ? { runId: process.env.REZICS_CHECK_RUN } : {}),
      });
      const databaseUrl = postgresSocketDirectory
        ? isolatedOwnedPostgresUrl(postgresSocketDirectory)
        : publishedPostgresUrl(postgresContainer);
      const transport = postgresSocketDirectory ? `unix socket ${postgresSocketDirectory}` : 'published host port';
      reportStackProgress(
        `Native web stack startup: PostgreSQL ${transport} at ${databaseUrl.replace(/:[^:@]+@/, ':***@')}`,
      );
      await waitForOwnedPostgres(postgresContainer, databaseUrl, postgresSocketDirectory);
      process.env.DATABASE_URL = databaseUrl;
      reportStackProgress('Native web stack startup: PostgreSQL ready; migrating database');
      migrate(databaseUrl);
      reportStackProgress('Native web stack startup: PostgreSQL migration complete');
    }
    reportStackProgress('Native web stack startup: preparing SQL analysis');
    const sharedAnalysis = await adoptOwnedKernelAnalysisCache(
      postgresContainer,
      postgresSocketDirectory,
      originalDatabaseUrl,
    );
    if (sharedAnalysis?.environment.REYLO_CONFIG) {
      analysisCache = sharedAnalysis;
      process.env.REYLO_CONFIG = sharedAnalysis.environment.REYLO_CONFIG;
      const { analyzedFiles, totalFiles, writtenEntries } = sharedAnalysis;
      reportStackProgress(
        `Native web stack startup: SQL analysis cache ready ${analyzedFiles}/${totalFiles}, entries ${writtenEntries}`,
      );
    } else {
      // Socket and external databases keep an isolated live copy. Its name is not a host-cache key.
      runtimeDirectory = await mkdtemp(join(tmpdir(), 'native-kernel-runtime-'));
      const { writeReyloProject } = await import('../../../../services/kernel/scripts/reylo-project.ts');
      // PostgreSQL cannot clone a template while other sessions are connected to it.
      reportStackProgress('Native web stack startup: disconnecting template sessions');
      await disconnectTemplateSessions(process.env.DATABASE_URL!);
      const source = new URL(process.env.DATABASE_URL!);
      const template = decodeURIComponent(source.pathname.slice(1));
      const analysisDatabase = `native_web_analysis_${randomBytes(16).toString('hex')}`;
      const adminUrl = new URL(source);
      adminUrl.pathname = '/postgres';
      const admin = new Pool({
        connectionString: adminUrl.href,
        max: 1,
        connectionTimeoutMillis: 1500,
        statement_timeout: 15_000,
      });
      try {
        // Inform the supervisor before allocation, so even failed setup is cleaned.
        process.send?.({ analysisDatabase } satisfies HostReply);
        const created = await settledWithin(
          admin
            .query(`CREATE DATABASE "${analysisDatabase}" TEMPLATE "${template.replaceAll('"', '""')}"`)
            .then(() => true as const),
          20_000,
        );
        if (created !== true) throw new Error('CREATE DATABASE for SQL analysis exceeded 20000ms');
      } finally {
        const ended = await settledWithin(
          admin.end().then(() => true as const),
          1_000,
        );
        if (ended !== true) throw new Error('SQL analysis admin pool end exceeded 1000ms');
      }
      reportStackProgress('Native web stack startup: SQL analysis database cloned');
      const socketHost = source.searchParams.get('host');
      let analysisUrl: string;
      if (socketHost?.startsWith('/')) {
        reportStackProgress('Native web stack startup: proxying SQL analysis through loopback');
        // Child process: Reylo's sqlModuleSync blocks this host in Atomics.wait.
        postgresSocketProxy = await listenOwnedPostgresSocketProxy(socketHost);
        analysisUrl = isolatedReyloPostgresUrl(postgresSocketProxy.port, analysisDatabase);
      } else {
        analysisUrl = process.env.DATABASE_URL!.replace(/\/rezics(?=\?|$)/, `/${analysisDatabase}`);
      }
      if (analysisUrl === process.env.DATABASE_URL) throw new Error('Native SQL analysis needs its own database copy');
      process.env.REYLO_CONFIG = writeReyloProject(runtimeDirectory, analysisUrl);
    }
    sampleMemory('analysis-ready');
    process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS ??= '2000';
    await import('../../../../services/kernel/test/support/fixture-event-types.ts');
    const { workerTestEnv } = await import('../../../../services/kernel/test/support/worker-env.ts');
    const { sharedAuth, closeOwnedSemanticAuth, advanceNativeAuthClock } =
      await import('../../../../services/kernel/test/semantic/outcome-auth.ts');
    closeAuth = closeOwnedSemanticAuth;
    const auth = await sharedAuth(new URL(process.env.DATABASE_URL!), undefined, true);
    reportStackProgress('Native web stack startup: semantic Auth initialized');
    // Observe the harness's actual issuance, retaining its Auth cookie for the
    // website code flow. Never copy fixture passwords or manufacture sessions.
    const authCookies = new Map<string, string>();
    // Keep the actual production host transport in this listener. In particular,
    // its account-operation routes must use the host's own configured native port.
    const authHandler = auth.host.handler.bind(auth.host);
    const originalServiceHandler = auth.service.handler.bind(auth.service);
    const nativeIssuancePaths = new Set(['/signin', '/signin/key', '/token', '/.well-known/jwks.json']);
    let pageOrigin: string | undefined;
    let signupHandler: ((request: Request) => Promise<Response>) | undefined;
    const pagePaths = new Set([
      '/login',
      '/signup',
      '/consent',
      '/recovery',
      '/security',
      '/step-up',
      '/account/delete',
      '/organizations/new',
    ]);
    function routesToAuthPage(method: string, path: string): boolean {
      // The development app serves its source modules at Vite's standard paths.
      // Production bundles instead use only /auth-assets/.
      return (
        (['GET', 'HEAD'].includes(method) && pagePaths.has(path)) ||
        ['/auth-assets/', '/@vite/', '/@id/', '/@fs/', '/src/', '/node_modules/', '/_serverFn/'].some((prefix) =>
          path.startsWith(prefix),
        ) ||
        path === '/@react-refresh'
      );
    }
    const installAuthPageBridge = () => {
      auth.service.handler = async (request) => {
        const serviceRequest = testIssuer
          ? new Request(new URL(new URL(request.url).pathname + new URL(request.url).search, testIssuer), request)
          : request;
        const url = new URL(serviceRequest.url);
        if (testIssuer && serviceRequest.method === 'GET' && url.pathname === '/__native-turnstile.js')
          return new Response(
            `window.turnstile={ready:function(callback){callback()},render:function(node,options){queueMicrotask(function(){options.callback('native-test-token')});return 'native-widget'},reset:function(){},remove:function(){}};`,
            { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } },
          );
        if (pageOrigin && routesToAuthPage(serviceRequest.method, url.pathname)) {
          const target = new URL(url.pathname + url.search, pageOrigin);
          const forwarded = new Request(target, serviceRequest);
          forwarded.headers.set('x-native-auth-url', serviceRequest.url);
          return fetch(forwarded, { redirect: 'manual' });
        }
        if (
          pageOrigin &&
          ((serviceRequest.method === 'POST' && url.pathname === '/signup') || url.pathname === '/registration-page')
        )
          return signupHandler!(serviceRequest);
        if (
          serviceRequest.method === 'POST' &&
          ['/account-operations/approve', '/account-operations/execute'].includes(url.pathname)
        ) {
          const cookie = serviceRequest.headers.get('cookie');
          if (cookie) {
            const session = await authHandler(
              new Request(`${auth.issuer}/session`, {
                headers: { cookie },
                redirect: 'manual',
              }),
            );
            if (session.ok) {
              const proof = (await session.json()) as {
                account_id?: unknown;
                scope?: unknown;
              };
              if (typeof proof.account_id === 'string' && Array.isArray(proof.scope)) {
                accountOperationActors.push({
                  accountId: proof.account_id,
                  scopes: proof.scope.filter((scope): scope is string => typeof scope === 'string').sort(),
                });
              }
            }
          }
        }
        const response = nativeIssuancePaths.has(url.pathname)
          ? await originalServiceHandler(serviceRequest)
          : await authHandler(serviceRequest);
        if (
          url.pathname === '/token' &&
          serviceRequest.headers.get('content-type') === 'application/json' &&
          response.ok
        ) {
          const token = (await response.clone().json()) as { access_token: string };
          const cookie = serviceRequest.headers.get('cookie');
          if (cookie) authCookies.set(token.access_token, cookie);
        }
        return response;
      };
    };
    // Observe issuance before the semantic driver binds this transport and creates personas.
    installAuthPageBridge();
    // The semantic harness reads DATABASE_URL during module evaluation.
    const { createSemanticDriver } = await import('../../../../services/kernel/test/semantic/outcome-driver.ts');
    const { createKernel } = await import('../../../../services/kernel/src/http/kernel.ts');
    const { readContentConfig } = await import('../../../../services/kernel/src/content/config.ts');
    const { composeLibraryDomain } = await import('../../../../services/kernel/src/composition/library.ts');
    const [{ createCommerceWork }, { readCommerceConfig }, { createStripePort }, { createWorkClient }] =
      await Promise.all([
        import('../../../../services/kernel/src/commerce/enqueue.ts'),
        import('../../../../services/kernel/src/commerce/config.ts'),
        import('../../../../services/kernel/src/commerce/stripe.ts'),
        import('../../../../services/kernel/src/work/client.ts'),
      ]);
    const commerce = process.env.NATIVE_WEB_COMMERCE === '1' ? readCommerceConfig(process.env) : null;
    const useCommercePayoutClock = commerce !== null && process.env.NATIVE_WEB_COMMERCE_PAYOUT_CLOCK === '1';
    let commercePayoutTime: string | undefined;
    const economyBookId = process.env.NATIVE_WEB_ECONOMY_BOOK_ID;
    const economyNode = process.env.NATIVE_WEB_ECONOMY_NODE;
    const enableAuction = process.env.NATIVE_WEB_ECONOMY_AUCTION === '1';
    const economy =
      economyBookId === undefined && economyNode === undefined
        ? undefined
        : await (async () => {
            const { isEconomyBookId } = await import('../../../../services/kernel/src/economy/contract.ts');
            if (!economyBookId?.startsWith('test:') || !isEconomyBookId(economyBookId) || !economyNode?.trim())
              throw new Error('Native Web Economy needs an isolated test book and its owner node');
            const [{ createNativeEconomyWallet }, { createNativeEconomySpot }] = await Promise.all([
              import('../../../../services/kernel/src/composition/economy.ts'),
              import('../../../../services/kernel/src/composition/economy-spot.ts'),
            ]);
            const binding = { bookId: economyBookId, node: economyNode };
            const marketEnv = {
              KERNEL_ECONOMY_MARKET_ITEM_HOME_ID: process.env.NATIVE_WEB_ECONOMY_MARKET_ITEM_HOME_ID,
              KERNEL_ECONOMY_MARKET_FEE_ACCOUNT_ID: process.env.NATIVE_WEB_ECONOMY_MARKET_FEE_ACCOUNT_ID,
              KERNEL_ECONOMY_MARKET_FEE_BPS: process.env.NATIVE_WEB_ECONOMY_MARKET_FEE_BPS,
              KERNEL_ECONOMY_MARKET_POLICY_VERSION: process.env.NATIVE_WEB_ECONOMY_MARKET_POLICY_VERSION,
            };
            const market = Object.values(marketEnv).some((value) => value !== undefined)
              ? await import('../../../../services/kernel/src/composition/economy-market.ts').then((module) => ({
                  create: module.createNativeEconomyMarket,
                  config: module.readEconomyMarketConfig(marketEnv)!,
                }))
              : undefined;
            if (enableAuction && !market)
              throw new Error('Native Web auctions need the Market test item home and fee account');
            const auction = enableAuction
              ? await import('../../../../services/kernel/src/composition/economy-auction.ts')
              : undefined;
            return {
              binding,
              createNativeEconomyWallet,
              createNativeEconomySpot,
              market,
              auction,
            };
          })();

    const { readSearchConfig } = await import('../../../../services/kernel/src/search/work.ts');
    const searchConfig = readSearchConfig({ ...process.env, KERNEL_SEARCH_PREFIX: searchPrefix });
    const { createOpenSearch } = await import('../../../../services/kernel/src/search/opensearch.ts');
    const { createSearchService } = await import('../../../../services/kernel/src/search/service.ts');
    const { subjectSource } = await import('../../../../services/kernel/src/semantic/search-source.ts');
    if (searchConfig) search = createOpenSearch(searchConfig.url);
    if (mixedDiscovery && !search) throw new Error('Native mixed Discovery requires OPENSEARCH_URL');
    const discoveryModules = mixedDiscovery
      ? await Promise.all([
          import('../../../../services/kernel/src/search/default-discovery.ts'),
          import('../../../../services/kernel/src/composition/discovery.ts'),
          import('../../../../services/kernel/src/composition/search-access.ts'),
        ])
      : undefined;
    const discoveryTarget = search && searchConfig && { search, prefix: searchConfig.prefix };
    const accessRequest = new AsyncLocalStorage<NativeKernelRequest>();
    const j3PathArm = process.env.NATIVE_WEB_J3_PATH_ARM;
    const observeAccess = (base: Access): Access => {
      if (process.env.NATIVE_WEB_OBSERVE_PERSONAL_ACCESS !== '1') return base;
      const overrides: Partial<Access> = {};
      // Decorate the installed object, keeping all root registrations and ports.
      // A derived adapter would bypass observation of root-only read decisions.
      // No authority input, decision, clock or registration changes here.
      for (const name of [
        'authenticate',
        'prepare',
        'preparePage',
        'authorize',
        'authorizePage',
        'authorizeExplicit',
        'prepareReadDecisions',
        'replayAuthorization',
      ] as const) {
        const operation = base[name];
        if (!operation) continue;
        Object.assign(overrides, {
          [name]: (...args: unknown[]) => {
            const observed = accessRequest.getStore();
            const authStart = observed?.j3Wall && name === 'authenticate' ? performance.now() : undefined;
            const record = (value: unknown): unknown => {
              if (!observed) return value;
              const proof = (observed.access ??= { actorId: null, authenticated: false, authorized: false });
              if (name === 'authenticate') {
                const actor = value as { accountId: string };
                proof.actorId = actor.accountId;
                proof.authenticated = true;
                if (observed.j3Wall && authStart !== undefined) {
                  observed.j3Wall.authenticated++;
                  observed.j3Wall.authMs += performance.now() - authStart;
                }
              }
              if (name === 'authorize' || name === 'authorizePage') proof.authorized ||= value === true;
              if (name === 'authorizeExplicit') proof.authorized ||= (value as { allowed: boolean }).allowed;
              if (name === 'prepareReadDecisions') {
                const decisions = value as {
                  decide: (...input: unknown[]) => Promise<Record<string, { allowed: boolean }>>;
                };
                return {
                  ...decisions,
                  async decide(...input: unknown[]) {
                    const result = await decisions.decide(...input);
                    proof.authorized ||= Object.values(result).some((decision) => decision.allowed);
                    return result;
                  },
                };
              }
              return value;
            };
            const result = Reflect.apply(operation, base, args);
            return result instanceof Promise ? result.then(record) : record(result);
          },
        });
      }
      return Object.assign(base, overrides);
    };
    let kernel: ReturnType<typeof createKernel> | undefined;
    let kernelDependencies: Parameters<typeof createKernel>[0] | undefined;
    let kernelAccess: Access | undefined;
    const enableContributionTrial = process.env.NATIVE_WEB_CONTRIBUTION_TRIAL === '1';
    let contributionTrialView: Parameters<typeof createKernel>[0]['contributionTrialView'];
    let contributionTrialEnvironment: Record<string, string> | undefined;
    reportStackProgress('Native web stack startup: disconnecting template sessions');
    await disconnectTemplateSessions(process.env.DATABASE_URL!);
    reportStackProgress('Native web stack startup: creating native kernel and Auth fixtures');
    driver = await createSemanticDriver(
      (dependencies) => {
        if (search && !dependencies.tokens) throw new Error('Native kernel did not supply session keys');
        if (commerce) {
          const databaseUrl = dependencies.pool.options.connectionString;
          if (typeof databaseUrl !== 'string') throw new Error('Native Commerce needs the owned kernel database URL');
          commerceWorkClient = createWorkClient(databaseUrl);
          void commerceWorkClient.catch(() => {});
        }
        const factory = dependencies.access;
        const observedDependencies = factory
          ? {
              ...dependencies,
              access:
                typeof factory === 'function'
                  ? (config: AccessConfig) => observeAccess(factory(config))
                  : observeAccess(factory),
            }
          : dependencies;
        const searchService =
          search && searchConfig
            ? createSearchService({
                pool: dependencies.pool,
                client: search,
                prefix: searchConfig.prefix,
                source: subjectSource(dependencies.pool, dependencies.routeKey),
                cursors: dependencies.tokens!,
              })
            : observedDependencies.search;
        const library = {
          pool: dependencies.pool,
          routeKey: dependencies.routeKey,
          ...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),
          ...(searchService === undefined ? {} : { search: searchService }),
        };
        composeLibraryDomain(library);
        kernelDependencies = {
          ...observedDependencies,
          ...(useCommercePayoutClock && {
            clock: () =>
              commercePayoutTime === undefined ? (dependencies.clock ?? systemClock)() : new Date(commercePayoutTime),
          }),
          requestDeadlineMs: 30_000,
          ...(enableContributionTrial && {
            contributionTrialView(deadline: number) {
              if (!contributionTrialView) throw new Error('Native contribution trial has no recipient');
              return contributionTrialView(deadline);
            },
          }),
          onAccessReady(access, viewerActions) {
            kernelAccess = access;
            observedDependencies.onAccessReady?.(access, viewerActions);
            composeLibraryDomain({ ...library, access });
            if (discoveryModules && discoveryTarget) {
              const [{ createDefaultDiscoverySearch }, { createDiscoveryProducerEntry }, { composeSearchAccess }] =
                discoveryModules;
              const native = {
                pool: dependencies.pool,
                routeKey: dependencies.routeKey,
                access,
                clock: dependencies.clock ?? systemClock,
                deadlineNow: dependencies.deadlineNow ?? Date.now,
              };
              discovery = createDefaultDiscoverySearch(
                {
                  ...native,
                  ...discoveryTarget,
                  keys: dependencies.tokens!,
                  spaceEntryActions: viewerActions,
                  facetAccess: composeSearchAccess(),
                  ...(observeDiscovery && {
                    observeServing({ stage, result, generation, generationState, captureRole, witness }) {
                      const stages = accessRequest.getStore()?.discovery?.stages;
                      if (stages && stages.length < 32)
                        stages.push({
                          stage,
                          result,
                          generation,
                          ...(generationState && { generationState }),
                          ...(captureRole && { captureRole }),
                          ...(witness && { witness }),
                        });
                    },
                  }),
                },
                createDiscoveryProducerEntry({ ...native, tokens: dependencies.tokens! }),
              );
            }
          },
          ...(discoveryModules && {
            discovery: (...args) => {
              if (!discovery) throw new Error('Native mixed Discovery has not composed Access');
              const attempt = observeDiscovery && accessRequest.getStore()?.discoveryAttempt;
              if (attempt) {
                const identity = JSON.stringify([args[0], args[1]]);
                attempt.actor = args[0] === 'anonymous' ? 'anonymous' : 'account';
                attempt.hasText = args[1].text !== undefined;
                attempt.continuation = args[1].cursor !== undefined;
                attempt.repeat = previousDiscovery === identity;
                previousDiscovery = identity;
              }
              return discovery.search(...args);
            },
            ...(process.env.NATIVE_WEB_OBSERVE_FEED_VISIT === '1' && {
              // Mirror server.ts for the F1 stack, including the retained owner and its final disclosure.
              feedDiscovery: (...args: Parameters<DefaultDiscoverySearch['feed']>) => {
                if (!discovery) throw new Error('Native mixed Discovery has not composed Access');
                return discovery.feed(...args);
              },
            }),
          }),
          ...(commerce
            ? {
                commerce: {
                  ...commerce,
                  stripe: createStripePort({ ...commerce.stripe, clock: () => new Date() }),
                  work: {
                    async enqueueStripeEvent(ref) {
                      await createCommerceWork(await commerceWorkClient!).enqueueStripeEvent(ref);
                    },
                  },
                },
              }
            : {}),
          ...(economy === undefined
            ? {}
            : {
                economy: economy.createNativeEconomyWallet(dependencies.pool, economy.binding),
                economySpot: economy.createNativeEconomySpot(dependencies.pool, economy.binding),
                ...(economy.market && {
                  economyMarket: economy.market.create(dependencies.pool, {
                    ...economy.binding,
                    ...economy.market.config,
                  }).port,
                  ...(economy.auction && {
                    economyAuction: economy.auction.createNativeEconomyAuction(dependencies.pool, {
                      ...economy.binding,
                      ...economy.market.config,
                      mode: 'test',
                      assetIds: ['points'],
                      feeBps: 0n,
                      policyVersion: 1n,
                    }).port,
                  }),
                }),
              }),
          ...(searchService === undefined ? {} : { search: searchService }),
        };
        kernel = createKernel(kernelDependencies);
        return kernel;
      },
      {
        linkProjection: 'external',
        strictCleanup: true,
        localShowcaseBoardCreation: process.env.NATIVE_WEB_LOCAL_SHOWCASE_BOARD_CREATION === '1',
      },
    );
    reportStackProgress('Native web stack startup: native kernel and Auth fixtures ready');
    sampleMemory('kernel-auth-ready');

    if (enableContributionTrial) {
      const [
        { contributionProgressTrialFixture },
        { GLOBAL_CONTEXT },
        { readPartition },
        { partitionOf, routeOf },
        { readFirstPostTrialConfig },
        { createFirstPostTrialComposition },
      ] = await Promise.all([
        import('./progression-settings-fixture.ts'),
        import('../../../../services/kernel/src/access/gates/catalogue.ts'),
        import('../../../../services/kernel/src/partition/partition.ts'),
        import('../../../../services/kernel/src/route/route.ts'),
        import('../../../../services/kernel/src/incentive/trial-config.ts'),
        import('../../../../services/kernel/src/composition/incentive-first-post.ts'),
      ]);
      const { recipient, credit } = contributionProgressTrialFixture;
      const { accountId } = await getAccount(recipient);
      const route = routeOf(accountId);
      if (route === null) throw new Error('Native contribution trial requires a routed account');
      const { pool } = driver.fixtures;
      const [global, account] = await Promise.all([
        readPartition(pool, partitionOf(GLOBAL_CONTEXT.route)),
        readPartition(pool, partitionOf(route)),
      ]);
      if (!global || global.node !== account?.node)
        throw new Error('Native contribution trial requires collocated homes');
      contributionTrialEnvironment = {
        KERNEL_ECONOMY_BOOK_ID: credit.bookId,
        KERNEL_ECONOMY_NODE: global.node,
        KERNEL_FIRST_POST_TRIAL: JSON.stringify({
          accountId,
          startsAt: new Date().toISOString(),
          programId: credit.programId,
          assetId: credit.assetId,
          issuanceSource: credit.issuanceSource,
          amount: credit.amount,
        }),
      };
      const trial = readFirstPostTrialConfig(contributionTrialEnvironment);
      if (!trial) throw new Error('Native contribution trial configuration is unavailable');
      contributionTrialView = createFirstPostTrialComposition(trial).view(pool);
    }

    if (process.env.NATIVE_WEB_SEMANTIC_FIRST_PUBLIC_EDITOR === '1') {
      const editor = await getAccount('editor');
      await driver.fixtures.grantAccount(editor, [
        'context:accept',
        'context:adopt',
        'zone:create',
        'moderation:takedown',
      ]);
      const { synchronizeAccountAgent } =
        await import('../../../../services/kernel/src/access/account-agent-effect.ts');
      await synchronizeAccountAgent(driver.fixtures.pool, editor.accountId);
    }
    await driver.fixtures.openFeatures(['search']);
    authServer = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(request, server) {
        if (pageOrigin && routesToAuthPage(request.method, new URL(request.url).pathname))
          server.timeout(request, NATIVE_AUTH_PAGE_IDLE_SECONDS);
        return auth.service.handler(request);
      },
    });
    const { createCurrentConsentReader } = await import('../../../../services/auth/src/current-consent.ts');
    const { startConsentServer } = await import('../../../../services/kernel/test/community/membership-fixture.ts');
    const consentReader = createCurrentConsentReader({
      database: auth.database,
    });
    consentServer = await startConsentServer(
      async (input) => (await consentReader.readCurrentConsent(input))?.scopes ?? null,
      join(repositoryRoot, '.temp'),
    );

    const webPort = await freePort();
    const webOrigin = testWebsiteTls ? `https://${nativeWebsiteHost}:${webPort}` : `http://127.0.0.1:${webPort}`;
    const nativeMediaStorageToken = randomBytes(32).toString('base64url');
    const testWriteRateOverrides = process.env.NATIVE_WEB_STACK_WRITE_RATE_OVERRIDES;
    const observeBookSearch = process.env.NATIVE_BOOK_SEARCH_TIMING === '1';
    const markBookReady = (stage: 'durable-worker-ready' | 'web-worker-ready') => {
      if (observeBookSearch)
        reportStackProgress(
          `book-search-timing ${JSON.stringify({ stage, atMs: performance.timeOrigin + performance.now() })}`,
        );
    };
    const executorId = `native-web-${randomBytes(8).toString('hex')}`;
    const workerEnv = {
      ...workerTestEnv({
        ...consentServer.env,
        AUTH_ISSUER: driver.fixtures.runtime.authIssuer,
        AUTH_AUDIENCE: driver.fixtures.runtime.authAudience,
        AUTH_JWKS_URL: driver.fixtures.runtime.authJwksUrl,
        KERNEL_ROUTE_KEY: driver.fixtures.runtime.routeKey,
        KERNEL_SESSION_KEYS: driver.fixtures.runtime.sessionKeys,
        NATIVE_MEDIA_STORAGE_ORIGIN: webOrigin,
        NATIVE_MEDIA_STORAGE_TOKEN: nativeMediaStorageToken,
        ...(testWriteRateOverrides ? { KERNEL_WRITE_RATE_OVERRIDES: testWriteRateOverrides } : {}),
        OPENSEARCH_URL: searchConfig?.url,
        KERNEL_SEARCH_PREFIX: searchPrefix,
      }),
      DATABASE_URL: driver.fixtures.runtime.databaseUrl,
      ...contributionTrialEnvironment,
      KERNEL_EXECUTOR_ID: executorId,
      ...(process.env.REYLO_CONFIG ? { REYLO_CONFIG: process.env.REYLO_CONFIG } : {}),
    };
    reportStackProgress('Native web stack startup: starting durable-work worker');
    durableWorker = await startDurableWorker(workerEnv, observeBookSearch);
    markBookReady('durable-worker-ready');
    reportStackProgress('Native web stack startup: durable-work worker ready');
    sampleMemory('durable-worker-ready');

    let sourceApp = kernel!;
    let acceptedAnswerPlaceId: string | undefined;
    const observeBookLibraryState = process.env.NATIVE_WEB_OBSERVE_BOOK_LIBRARY_STATE === '1';
    const observeThreadCreation = process.env.NATIVE_WEB_OBSERVE_THREAD_CREATION === '1';
    const server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request) => {
        const url = new URL(request.url);
        const observed: NativeKernelRequest = {
          method: request.method,
          url: `${url.pathname}${url.search}`,
          authorization: request.headers.get('authorization'),
          idempotencyKey: request.headers.get('idempotency-key'),
          ifMatch: request.headers.get('if-match'),
          session: request.headers.get('rezics-session-token'),
          fixtureRequest: request.headers.get('x-native-fixture-request') === '1',
          ...(request.method === 'POST' &&
          (['/v1/copies', '/v1/subjects', '/v1/viewerActions'].includes(url.pathname) ||
            /^\/v1\/subjects\/[^/]+\/candidates$/u.test(url.pathname))
            ? { body: await request.clone().text() }
            : request.method === 'PATCH'
              ? { body: await request.clone().text() }
              : {}),
        };
        const bookLibraryStateRoute =
          observeBookLibraryState && request.method === 'PUT' && !observed.fixtureRequest
            ? /^\/v1\/libraryEntries\/([^/?]+)$/u.exec(observed.url)
            : null;
        if (bookLibraryStateRoute) {
          const command = libraryStateRevision(
            await request
              .clone()
              .json()
              .catch(() => undefined),
          );
          if (command) observed.libraryStateCommand = command;
        }
        if (request.method === 'PUT' && url.pathname === '/v1/libraryHostedReading' && !observed.fixtureRequest) {
          const command = (await request
            .clone()
            .json()
            .catch(() => null)) as { subjectId?: unknown } | null;
          if (typeof command?.subjectId === 'string') observed.hostedReadingSubjectId = command.subjectId;
        }
        const requestIndex = nextKernelRequestIndex++;
        kernelRequestChanges.set(requestIndex, observed);
        const createdReadFailure = request.method === 'GET' ? createdSubjectReadFailures.get(url.pathname) : undefined;
        if (createdReadFailure) {
          createdSubjectReadFailures.delete(url.pathname);
          observed.responseStatus = createdReadFailure.status;
          observed.failure = createdReadFailure;
          return new Response(createdReadFailure.body, {
            status: createdReadFailure.status,
            headers: { 'content-type': 'application/problem+json' },
          });
        }
        const failureIndex = injectedKernelFailures.findIndex(
          (failure) =>
            failure.method === request.method &&
            (failure.path.endsWith('*')
              ? url.pathname.startsWith(failure.path.slice(0, -1))
              : failure.path === url.pathname) &&
            (failure.search === undefined || failure.search === url.search) &&
            (failure.bodyIncludes === undefined || observed.body?.includes(failure.bodyIncludes) === true),
        );
        if (failureIndex >= 0) {
          const [failure] = injectedKernelFailures.splice(failureIndex, 1);
          observed.responseStatus = failure!.status;
          observed.failure = { status: failure!.status, body: failure!.body };
          return new Response(failure!.body, {
            status: failure!.status,
            headers: { 'content-type': 'application/problem+json' },
          });
        }
        const handling = (async () => {
          if (observeDiscovery && url.pathname === '/v1/subjects:search') {
            observed.discovery = { stages: [] };
            if (!observed.fixtureRequest) observed.discoveryAttempt = { received: Date.now() };
          }
          const timedThread = !observed.fixtureRequest && request.method === 'GET' && url.pathname.startsWith('/v1/threads/');
          const feed = process.env.NATIVE_WEB_OBSERVE_FEED_VISIT === '1' && !observed.fixtureRequest &&
            request.method === 'GET' && url.pathname === '/v1/feedItems';
          const start = observed.discovery || timedThread || feed ? performance.now() : 0;
          const pathProbe: PartTrial | undefined = (j3PathArm === 'scalar' || j3PathArm === 'batch') &&
              !observed.fixtureRequest && request.method === 'GET' &&
              /^\/v1\/hostedCatalogues\/[^/]+\/occurrences\/[^/]+\/partPath$/u.test(url.pathname)
            ? { arm: j3PathArm, started: 0, closed: 0, sql: 0, readMs: 0, handleMs: 0 }
            : undefined;
          if (pathProbe) observed.j3Path = pathProbe;
          if ((j3PathArm === 'scalar' || j3PathArm === 'batch') && !observed.fixtureRequest &&
              request.method === 'GET' && (url.pathname.startsWith('/v1/hostedCatalogues/') ||
                url.pathname === '/v1/libraryHostedReading/metadata'))
            observed.j3Wall = { start: performance.now(), authenticated: 0, authMs: 0 };
          const pathStart = pathProbe ? performance.now() : 0;
          if (!observed.fixtureRequest) observed.correction = { start: performance.now() };
          const cost: FeedCost | undefined = feed ? { start, overflow: 0, spans: [] } : undefined;
          if (cost) observed.feedCost = cost;
          const response = await accessRequest.run(observed, () => pathProbe
            ? partTrial.run(pathProbe, () => sourceApp.handle(request))
            : cost ? feedCost.run(cost, () => sourceApp.handle(request)) : sourceApp.handle(request));
          if (pathProbe) pathProbe.handleMs = performance.now() - pathStart;
          if (observed.correction) observed.correction.end = performance.now();
          if (observed.j3Wall) observed.j3Wall.end = performance.now();
          if (feed) {
            const ended = performance.now();
            observed.feedHandleMs = ended - start;
            if (response.status === 200) {
              // Keep only a local comparison fingerprint in IPC. Never emit it in the receipt.
              try {
                const wire = await response.clone().json() as import('@rezics/client').FeedPage;
                const rows = wire.feedItems;
                if (rows.length <= 20 && rows.every((r) => typeof r.id === 'string')) {
                  observed.feedProof = {
                    rows: rows.length,
                    next: typeof wire.next === 'string' && wire.next.length > 0,
                    order: new Bun.CryptoHasher('sha256')
                      .update(JSON.stringify(rows.map((r) => [r.source, r.id]))).digest('hex'),
                    lanes: [wire.sources.continue, wire.sources.following, wire.sources.discovery]
                      .map((s) => ['not_requested', 'ready', 'preparing', 'unavailable'].indexOf(s)),
                    privacy: observed.authorization
                      ? response.headers.get('cache-control') === 'private, no-store'
                      : !Object.hasOwn(wire, 'viewerFollows') && !Object.hasOwn(wire, 'viewerPersonalActions') &&
                        rows.every((r) => r.source === 'discovery'),
                  };
                }
              } catch {
                // The original response reaches Web. Missing proof remains charged.
              }
            }
            observed.feedProofMs = performance.now() - ended;
          }
          if (observed.discovery) observed.discovery.elapsedMs = performance.now() - start;
          if (timedThread) observed.threadHandleMs = Math.round(performance.now() - start);
          if (
            observeThreadCreation &&
            !observed.fixtureRequest &&
            request.method === 'POST' &&
            url.pathname === '/v1/threads' &&
            response.status === 201
          ) {
            const { thread } = (await response
              .clone()
              .json()
              .catch(() => ({}))) as {
              thread?: {
                id: string;
                boardId: string;
                placeId: string;
                title: string;
                firstPost?: { id: string; revisionId: string; authorId: string };
              };
            };
            observed.threadCreation = {
              id: thread?.id,
              boardId: thread?.boardId,
              placeId: thread?.placeId,
              title: thread?.title,
              postId: thread?.firstPost?.id,
              revisionId: thread?.firstPost?.revisionId,
              authorId: thread?.firstPost?.authorId,
              location: response.headers.get('location'),
            };
          }
          observed.responseStatus = response.status;
          if (
            observeBookLibraryState &&
            !observed.fixtureRequest &&
            request.method === 'GET' &&
            url.pathname === '/v1/libraryEntries' &&
            response.status === 200
          ) {
            observed.bookShelfEntries = await bookShelfEntries(response);
          }
          if (bookLibraryStateRoute && response.status === 200) {
            const body = (await response
              .clone()
              .json()
              .catch(() => null)) as {
              libraryEntry?: { subjectId?: unknown };
            } | null;
            const entry = body?.libraryEntry;
            if (entry && entry.subjectId === bookLibraryStateRoute[1]) {
              const acknowledgement = libraryStateRevision(entry);
              if (acknowledgement) observed.libraryStateAcknowledgement = acknowledgement;
            }
          }
          if (process.env.NATIVE_WEB_OBSERVE_ARCHIVE_ENTRY === '1' && !observed.fixtureRequest) {
            observed.archiveEntry = await observeArchiveEntryResponse(request, url, response).catch(() => undefined);
          }
          if (
            process.env.NATIVE_WEB_OBSERVE_ARCHIVE_ENTRY === '1' &&
            response.ok &&
            (/^\/v1\/libraryArchiveMerges\/[^/]+\/(?:apply|results)$/u.test(url.pathname) ||
              url.pathname === '/v1/libraryLabelAssignments' ||
              /^\/v1\/libraryLabels(?:\/[^/]+)?$/u.test(url.pathname))
          ) {
            observed.archiveLabel = archiveLabelIdentity(
              await response
                .clone()
                .json()
                .catch(() => null),
            );
          }
          if (process.env.NATIVE_WEB_OBSERVE_ARCHIVE_PROGRESS === '1' && !observed.fixtureRequest) {
            observed.archiveProgress = await observeArchiveProgressResponse(request, response).catch(() => undefined);
          }
          if (request.method === 'POST' && /^\/v1\/libraryLabels\/[^/]+:unassign$/u.test(url.pathname)) {
            const revision = response.headers.get('Library-Label-Assignment-Revision');
            observed.validLabelUndoRevision =
              !!revision && /^[1-9]\d*$/.test(revision) && Number.isSafeInteger(Number(revision));
          }
          if (
            request.method === 'POST' &&
            url.pathname === '/v1/subjects' &&
            !observed.fixtureRequest &&
            response.status === 201 &&
            pendingCreatedSubjectReadFailure
          ) {
            const failure = pendingCreatedSubjectReadFailure;
            pendingCreatedSubjectReadFailure = undefined;
            const created = (await response.clone().json()) as { subject?: { id?: unknown } };
            if (typeof created.subject?.id === 'string')
              createdSubjectReadFailures.set(`/v1/subjects/${created.subject.id}`, failure);
          }
          if (!response.ok)
            observed.failure = {
              status: response.status,
              body: await response.clone().text(),
            };
          if (url.pathname.includes(':authorizeDownload'))
            observed.authorizationDecision = { status: response.status, body: await response.clone().text() };
          return response;
        })();
        activeKernelRequests.add(handling);
        try {
          return await handling;
        } finally {
          activeKernelRequests.delete(handling);
          // An earlier IPC reply may have copied the request before Access and response evidence was available.
          kernelRequestChanges.set(requestIndex, observed);
        }
      },
    });
    kernelServer = server;
    const kernelOrigin = server.url.origin;
    const { actionCatalogue } = await import('../../../../services/kernel/src/http/request.ts');
    governorScopes = [...driver.fixtures.governorScopes];
    const { mountedWebsiteConfiguration } = await import('../../../../services/auth/scripts/website-composition.ts');
    const { scopes } = mountedWebsiteConfiguration(actionCatalogue(sourceApp));
    const externalConsentClient = process.env.NATIVE_WEB_EXTERNAL_CONSENT_CLIENT;
    if (externalConsentClient) {
      await auth.service.internal.registerClient({ ...JSON.parse(externalConsentClient), firstParty: false });
    }
    const key = await generateKeyPair('ES256', { extractable: true });
    const kid = `native-web-${randomBytes(8).toString('hex')}`;
    await auth.service.internal.registerWebsiteClient({
      publicJwks: {
        keys: [
          {
            ...(await exportJWK(key.publicKey)),
            kid,
            alg: 'ES256',
            use: 'sig',
          },
        ],
      } as Parameters<typeof auth.service.internal.registerWebsiteClient>[0]['publicJwks'],
      redirectUris: [`${webOrigin}/auth/callback`],
      postLogoutRedirectUris: [`${webOrigin}/`],
      scopes,
    });
    const authEnvironment = {
      AUTH_ISSUER: auth.issuer,
      API_RESOURCE: auth.audience,
      WEBSITE_CLIENT_ID: 'rezics-website',
      WEBSITE_CLIENT_KEY: JSON.stringify({
        ...(await exportJWK(key.privateKey)),
        kid,
        alg: 'ES256',
        use: 'sig',
      }),
      WEBSITE_SCOPES: scopes.join(' '),
      ...(testIssuer ? { AUTH_TEST_LOOPBACK_ORIGIN: authServer.url.origin } : {}),
      NATIVE_MEDIA_STORAGE_TOKEN: nativeMediaStorageToken,
    };
    const webCookies = new Map<string, Promise<string | undefined>>();
    const webStateRoot = process.env.NATIVE_WEB_BUNDLED_CLIENT === '1' ? join(repositoryRoot, '.temp') : tmpdir();
    mkdirSync(webStateRoot, { recursive: true });
    const webStateDirectory = await mkdtemp(join(webStateRoot, 'native-web-state-'));
    const responseCookie = (response: Response, name: string) => {
      const value = response.headers
        .getSetCookie()
        .find((line) => line.startsWith(`${name}=`))
        ?.split(';')[0];
      if (!value) throw new Error(`Native web sign-in did not issue ${name}: ${response.status}`);
      return value;
    };
    const websiteCookie = async (bearer: string) => {
      const cookie = authCookies.get(bearer);
      if (!cookie) throw new Error('The semantic harness did not issue an Auth session for this persona');
      const login = await fetchNativeWebsite(`${webOrigin}/auth/sign-in`, { redirect: 'manual' });
      const authorize = new URL(login.headers.get('location')!, webOrigin);
      if (authorize.origin !== auth.issuer)
        throw new Error(`Native web sign-in left its Auth listener: ${login.status}`);
      const authorizeTransport = testIssuer
        ? new URL(authorize.pathname + authorize.search, authServer!.url.origin)
        : authorize;
      const authorized = await fetch(authorizeTransport, { headers: { cookie }, redirect: 'manual' });
      // A revoked persona still carries its original bearer to the Worker. Auth
      // can refuse a new browser session; that must not replace the served read.
      if (authorized.status === 400 || authorized.status === 401 || authorized.status === 403) return undefined;
      const callback = new URL(authorized.headers.get('location')!, auth.issuer);
      if (callback.origin !== webOrigin || callback.pathname !== '/auth/callback')
        throw new Error(`Native Auth did not return to the owned web callback: ${authorized.status}`);
      const completed = await fetchNativeWebsite(callback, {
        headers: { cookie: responseCookie(login, '__Host-rezics_login') },
        redirect: 'manual',
      });
      return responseCookie(completed, '__Host-rezics_session');
    };
    let publicOrigin = 'https://rezics.example.test';
    let authPageOrigin: string | undefined;
    let nativeOfflineBookOffer: NativeWebRestart['nativeOfflineBookOffer'];
    const launch = async () => {
      const worker = startWeb(
        webOrigin,
        kernelOrigin,
        publicOrigin,
        {
          ...authEnvironment,
          SITE_ORIGINS: [...new Set([webOrigin, publicOrigin])].join(','),
          NATIVE_SIGN_IN_ORIGIN: testNativeBookSignIn ? webOrigin : undefined,
          ...(nativeOfflineBookOffer ? { NATIVE_OFFLINE_BOOK_OFFER: JSON.stringify(nativeOfflineBookOffer) } : {}),
          ...(authPageOrigin ? { AUTH_ISSUER: authPageOrigin } : {}),
        },
        webStateDirectory,
        (child, stateDirectory) => reportOwnedProcessGroup('web Worker', child, stateDirectory),
      );
      // Own and sample the process as soon as it spawns, including while the first document compiles.
      webProcess = worker;
      await worker.waitUntilReady();
    };
    reportStackProgress('Native web stack startup: starting production web Worker');
    const websiteReady = launch().then(() => {
      markBookReady('web-worker-ready');
      reportStackProgress('Native web stack startup: production web Worker ready');
      sampleMemory('web-worker-ready');
    });
    if (process.env.NATIVE_WEB_STARTUP_READINESS === 'services') {
      // The supervisor joins this same probe through IPC. Retain an early rejection for that join.
      void websiteReady.catch(() => {});
    } else {
      await websiteReady;
    }

    return {
      websiteReady,
      databaseUrl: driver.fixtures.runtime.databaseUrl,
      ...(searchConfig && { searchWorker: { prefix: searchConfig.prefix, executorId } }),
      authDatabaseUrl: auth.database.options.connectionString!,
      kernelOrigin,
      authIssuer: authServer.url.origin,
      issuerOrigin: auth.issuer,
      web: webOrigin,
      async authPersona(persona, scopes) {
        const account = await getAccount(persona);
        if (scopes === 'renew') await driver!.fixtures.renewCredential(account);
        const { accountId, bearer } =
          scopes === undefined || scopes === 'renew' ? account : await driver!.fixtures.scopeVariant(account, scopes);
        const result = await auth.database.query<{ email: string }>('SELECT email FROM "user" WHERE id=$1', [
          accountId,
        ]);
        if (!result.rows[0]?.email) throw new Error(`Native ${persona} has no sign-in email`);
        return {
          accountId,
          email: result.rows[0].email,
          authorization: `Bearer ${bearer}`,
        };
      },
      async advanceAuthClock(seconds) {
        advanceNativeAuthClock(seconds);
      },
      async setCommercePayoutClock(at) {
        if (!useCommercePayoutClock) throw new Error('The native Commerce payout clock is disabled');
        const time = Date.parse(at);
        if (!Number.isFinite(time) || new Date(time).toISOString() !== at) {
          throw new Error('The native Commerce payout clock requires a canonical UTC instant');
        }
        commercePayoutTime = at;
      },
      async enableAccountOperations() {
        const probe = await authHandler(
          new Request(`${auth.issuer}/account-operations/approve`, {
            method: 'GET',
            headers: {
              origin: auth.issuer,
              'content-type': 'application/json',
            },
          }),
        );
        if (probe.status === 503)
          throw new Error(
            'Native Auth account operations returned 503 account_operation_denied: the shared Auth host has no accountOperations bind after createAuthHost construction',
          );
        if (probe.status !== 400)
          throw new Error(`Native Auth account-operation configuration probe returned ${probe.status}, expected 400`);
      },
      async configureAcceptedAnswerPlace(placeId) {
        const content = readContentConfig({ CONTENT_ACCEPTED_ANSWER_PLACE_ID: placeId });
        if (!content.acceptedAnswerPlaceId)
          throw new Error('Native question fixture requires an exact configured publication place');
        await Promise.allSettled([...activeKernelRequests]);
        if (acceptedAnswerPlaceId === placeId) return;
        if (acceptedAnswerPlaceId)
          throw new Error('Native question fixture already has a configured publication place');
        if (!kernelDependencies || !kernelAccess) throw new Error('Native question fixture has no composed Kernel');
        // Auth and the other composed services keep the original Access and pools.
        // Only the served HTTP app changes, using the same Content configuration as production.
        const { onAccessReady: _alreadyComposed, ...dependencies } = kernelDependencies;
        sourceApp = createKernel({
          ...dependencies,
          access: kernelAccess,
          content: { ...dependencies.content, acceptedAnswerPlaceId: content.acceptedAnswerPlaceId },
        });
        acceptedAnswerPlaceId = content.acceptedAnswerPlaceId;
      },
      accountOperationActors() {
        return accountOperationActors.slice();
      },
      async createAutomatedActor() {
        throw new Error(
          'SemanticOutcomeDriver.fixtures has no native workflow-approval port for automated account creation; expose the existing createWorkflowApprovals boundary instead of using the account-operation client',
        );
      },
      async flushObservations() {
        await this.syncKernelRequests();
      },
      async routeAuthPages(origin) {
        if (origin && !signupHandler) {
          // Replace the fixture's workflow executor once, on the same database and
          // native registration ports, adding only public signup's Siteverify port.
          // Two Auth workflow executors cannot coexist in one process.
          const { createAccountWorkflows } = await import('../../../../services/auth/src/index.ts');
          const { registerAuthMaintenance } = await import('../../../../services/auth/src/maintenance.ts');
          const { createRegistrationPorts } =
            await import('../../../../services/kernel/test/support/registration-ports.ts');
          const runtime = driver!.fixtures.runtime;
          const keys = new Map(
            runtime.sessionKeys.split(',').map((entry) => {
              const [id, key] = entry.split(':');
              return [Number(id), Buffer.from(key!, 'base64url')] as const;
            }),
          );
          const { ports } = createRegistrationPorts({
            pool: driver!.fixtures.pool,
            authPool: auth.database,
            routeKey: Buffer.from(runtime.routeKey, 'base64url'),
            referenceKeys: { current: Math.max(...keys.keys()), keys },
          });
          await auth.host.workflows.close();
          let maintenance: ReturnType<typeof registerAuthMaintenance> | undefined;
          const workflows = createAccountWorkflows({
            database: auth.database,
            systemDatabaseUrl: auth.database.options.connectionString!,
            systemDatabasePool: auth.database,
            stagingKey: randomBytes(32),
            auth: auth.service,
            access: ports,
            executorId: auth.host.config.executorId,
            handleSignals: false,
            registerWorkflows: () => {
              maintenance = registerAuthMaintenance(auth.service);
            },
            turnstile: {
              secret: '1x0000000000000000000000000000000AA',
              // An explicit test provider boundary, as in Auth's own signup tests.
              fetch: (async (_url, init) => {
                const form = new URLSearchParams(String(init?.body));
                return Response.json({
                  success: form.get('response') === 'native-test-token',
                  action: 'signup',
                  hostname: new URL(auth.issuer).hostname,
                });
              }) as typeof fetch,
            },
          });
          closePageWorkflows = () => workflows.close();
          await workflows.start();
          await maintenance!.start(auth.host.config.maintenanceSchedule);
          auth.host.workflows = workflows;
          signupHandler = workflows.handler;
        }
        pageOrigin = origin;
        return auth.issuer;
      },
      async credentials(persona) {
        const { bearer } = await getAccount(persona);
        let cookie = webCookies.get(persona);
        if (!cookie) {
          cookie = websiteCookie(bearer);
          webCookies.set(persona, cookie);
        }
        const session = await cookie;
        return {
          authorization: `Bearer ${bearer}`,
          ...(session ? { cookie: session } : {}),
        };
      },
      takeKernelRequestChanges() {
        const changes = [...kernelRequestChanges];
        kernelRequestChanges.clear();
        return changes;
      },
      async syncKernelRequests() {
        await Promise.allSettled(activeKernelRequests);
      },
      async refreshKernelRequests() {
        await this.syncKernelRequests();
      },
      async flushKernelRequests() {
        await this.syncKernelRequests();
      },
      async injectKernelFailureOnce(failure) {
        if (
          !failure.method ||
          !failure.path.startsWith('/v1/') ||
          (failure.search !== undefined && !failure.search.startsWith('?')) ||
          (failure.bodyIncludes !== undefined && failure.bodyIncludes.length === 0) ||
          !Number.isInteger(failure.status) ||
          failure.status < 400 ||
          failure.status > 599
        )
          throw new Error('Native failure injection requires a kernel path and non-success status');
        injectedKernelFailures.push({ ...failure });
      },
      async injectCreatedSubjectReadFailureOnce(failure) {
        if (!Number.isInteger(failure.status) || failure.status < 400 || failure.status > 599 || !failure.body)
          throw new Error('Created-subject read failure requires a non-success status and body');
        if (pendingCreatedSubjectReadFailure) throw new Error('A created-subject read failure is already armed');
        pendingCreatedSubjectReadFailure = { ...failure };
      },
      webOutput() {
        return webProcess?.output() ?? '';
      },
      workerLogs() {
        return Promise.resolve(durableWorker?.logs() ?? '');
      },
      peakMemoryBytes() {
        sampleMemory();
        return peakMemory;
      },
      memoryObservation: () => memory,
      async restartWeb(options) {
        await stopWeb(webProcess);
        webProcess = undefined;
        webCookies.clear();
        publicOrigin = options.publicOrigin;
        authPageOrigin = options.authIssuer;
        nativeOfflineBookOffer = options.nativeOfflineBookOffer ?? nativeOfflineBookOffer;
        try {
          await launch();
        } catch (error) {
          await stopWeb(webProcess);
          throw error;
        }
      },
      stop,
    };
  } catch (error) {
    try {
      await stop();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Native web stack startup and cleanup failed', { cause: error });
    }
    throw error;
  }
}
// The semantic harness owns process-local Auth and can only dispose it terminally.
// Give every stack its own process so stop can close Auth as well as the kernel,
// and a second (or failed) stack never reuses an earlier stack's database or sessions.
type Observation = {
  peakMemory: number;
  memory: NativeMemoryObservation | null;
  webOutput: string;
};
type HostObservation = Observation & { kernelRequestChanges: KernelRequestChange[] };
type HostReady = Pick<
  NativeWebStack,
  'kernelOrigin' | 'authIssuer' | 'issuerOrigin' | 'web' | 'databaseUrl' | 'authDatabaseUrl' | 'searchWorker'
>;
type HostReply =
  | {
      ready: HostReady;
      observation: HostObservation;
    }
  | { id: number; value?: unknown; error?: string; observation: HostObservation }
  | { startupError: string }
  | { progress: string }
  | { bundledStage: string }
  | { ownedGroup: { label: string; pid: number; stateDirectory?: string } }
  | { postgresSocketDirectory: string }
  | { analysisDatabase: string };
type HostCall = {
  id: number;
  method:
    | 'credentials'
    | 'authPersona'
    | 'scopedAuthPersona'
    | 'enableAccountOperations'
    | 'configureAcceptedAnswerPlace'
    | 'accountOperationActors'
    | 'createAutomatedActor'
    | 'routeAuthPages'
    | 'advanceAuthClock'
    | 'setCommercePayoutClock'
    | 'waitForWebsite'
    | 'restartWeb'
    | 'injectKernelFailureOnce'
    | 'injectCreatedSubjectReadFailureOnce'
    | 'observe'
    | 'sampleKernelRequests'
    | 'workerLogs'
    | 'stop';
  argument?: string;
  options?: NativeWebRestart;
};

function reportStackProgress(message: string): void {
  console.info(message);
  if (process.env.NATIVE_WEB_STACK_HOST === '1') process.send?.({ progress: message } satisfies HostReply);
}

function reportOwnedProcessGroup(label: string, child: ChildProcess, stateDirectory?: string): void {
  if (process.env.NATIVE_WEB_STACK_HOST !== '1' || !child.pid) return;
  process.send?.({
    ownedGroup: {
      label,
      pid: child.pid,
      ...(stateDirectory ? { stateDirectory } : {}),
    },
  } satisfies HostReply);
}

async function prepareNativeWebCache(
  lifecycle: NativeTestLifecycle,
  env: NodeJS.ProcessEnv,
): Promise<{
  directory: string;
  dispose?: () => Promise<void>;
}> {
  const { prepareSharedWebDevCache, webTestDepCacheReadyEnvName } = await import('../../scripts/with-dev-server.ts');
  lifecycle.assertOpen('prepare native Web dependencies');
  const inherited = env.WEB_VITE_CACHE_DIR;
  if (env[webTestDepCacheReadyEnvName] === '1' && inherited) return { directory: inherited };

  // Cold prebundling retains memory in Vite. Finish it before the native services and browser can overlap it.
  const temporary = join(repositoryRoot, '.temp');
  mkdirSync(temporary, { recursive: true });
  const stateDirectory = mkdtempSync(join(temporary, 'native-web-cache-'));
  const preparation = prepareSharedWebDevCache(
    { ...env, WEB_TEST_STATE_DIR: stateDirectory },
    { signal: lifecycle.signal },
  );
  const remove = async () => {
    await preparation.catch(() => {});
    await rm(stateDirectory, { recursive: true, force: true });
  };
  const release = lifecycle.register({ label: 'native Web dependency cache', close: remove, force: remove });
  const dispose = async () => {
    await remove();
    release();
  };
  try {
    const cache = await preparation;
    lifecycle.assertOpen('launch the native Web fixture after preparing dependencies');
    console.info(`Native Web dependency cache ${cache.reused ? 'reused' : 'created'} ${cache.lockHash}`);
    return { directory: cache.directory, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

export async function startNativeWebStack(options: NativeWebStackOptions = {}): Promise<NativeWebStack> {
  const lifecycle = currentNativeLifecycle();
  if (!lifecycle) {
    const standalone = new NativeTestLifecycle('standalone native web stack');
    const timeout =
      (options.bundledClient ?? process.env.NATIVE_WEB_BUNDLED_CLIENT === '1') ? bundledWebFixtureTimeoutMs : 360_000;
    const stack = await standalone.run('start native web stack', timeout, () => startNativeWebStack(options), false);
    return {
      ...stack,
      async stop() {
        try {
          await stack.stop();
        } finally {
          await standalone.close();
        }
      },
    };
  }
  lifecycle.assertOpen('start native web stack');
  if (options.issuerOrigin !== undefined) {
    const issuer = new URL(options.issuerOrigin);
    if (
      issuer.protocol !== 'https:' ||
      issuer.hostname !== 'auth.native.rezics.com' ||
      !issuer.port ||
      issuer.origin !== options.issuerOrigin
    )
      throw new Error('Native Auth test issuer must be the reserved HTTPS auth.native.rezics.com origin');
  }
  const environment = { ...process.env };
  const originalDatabaseUrl = environment.DATABASE_URL;
  const bundledClient = options.bundledClient ?? environment.NATIVE_WEB_BUNDLED_CLIENT === '1';
  // Production preview reads the compiled Worker and assets directly from Cloudflare Build Output.
  const viteCache = bundledClient ? undefined : await prepareNativeWebCache(lifecycle, environment);
  let analysisDatabase: string | undefined;
  let postgresSocketDirectory: string | undefined;
  const stateDirectories = new Set<string>();
  let nativeStack: NativeWebStack | undefined;
  const ownedGroups = new Map<number, NativeProcessOwnership>();
  const hostEnvironment: NodeJS.ProcessEnv = {
    ...environment,
    // Staged preview resolves the public site key after the Worker bundle has been emitted.
    TURNSTILE_SITE_KEY:
      options.reportVerification?.siteKey ?? environment.TURNSTILE_SITE_KEY ?? (bundledClient ? '' : undefined),
    ...(options.economy?.auction ? { NODE_ENV: 'test' } : {}),
    NATIVE_WEB_STACK_HOST: '1',
    NATIVE_WEB_BUNDLED_CLIENT: bundledClient ? '1' : undefined,
    NATIVE_WEB_STARTUP_READINESS: options.onServicesReady ? 'services' : 'website',
    NATIVE_WEB_SITEMAP_EXPORT_TOKEN: options.sitemapExportToken,
    NATIVE_WEB_EXTERNAL_CONSENT_CLIENT: JSON.stringify(options.externalConsentClient),
    NATIVE_BOOK_SEARCH_TIMING: options.observeBookSearchPreparation ? '1' : undefined,
    NATIVE_WEB_OBSERVE_BOOK_LIBRARY_STATE: options.observeBookLibraryState ? '1' : undefined,
    NATIVE_WEB_OBSERVE_THREAD_CREATION: options.observeThreadCreation ? '1' : undefined,
    NATIVE_WEB_OBSERVE_ARCHIVE_ENTRY: options.observeArchiveEntry ? '1' : undefined,
    NATIVE_WEB_OBSERVE_ARCHIVE_PROGRESS: options.observeArchiveProgress ? '1' : undefined,
    WEB_VITE_CACHE_DIR: viteCache?.directory,
    NATIVE_WEB_COMMERCE: options.commerce ? '1' : '0',
    NATIVE_WEB_COMMERCE_PAYOUT_CLOCK: options.commerce?.payoutClock ? '1' : undefined,
    NATIVE_WEB_ECONOMY_BOOK_ID: options.economy?.bookId,
    NATIVE_WEB_ECONOMY_NODE: options.economy?.node,
    NATIVE_WEB_ECONOMY_MARKET_ITEM_HOME_ID: options.economy?.market?.itemHomeId,
    NATIVE_WEB_ECONOMY_MARKET_FEE_ACCOUNT_ID: options.economy?.market?.feeAccountId,
    NATIVE_WEB_ECONOMY_MARKET_FEE_BPS: options.economy?.market?.feeBps.toString(),
    NATIVE_WEB_ECONOMY_MARKET_POLICY_VERSION: options.economy?.market?.policyVersion.toString(),
    NATIVE_WEB_ECONOMY_AUCTION: options.economy?.auction ? '1' : undefined,
    NATIVE_WEB_SEMANTIC_FIRST_PUBLIC_EDITOR: options.semanticFirstPublicEditor ? '1' : '0',
    NATIVE_WEB_LOCAL_SHOWCASE_BOARD_CREATION: options.localShowcaseBoardCreation ? '1' : '0',
    NATIVE_WEB_OBSERVE_PERSONAL_ACCESS: options.observePersonalAccess ? '1' : '0',
    NATIVE_WEB_J3_PATH_ARM: options.j3PathArm ?? 'off',
    NATIVE_WEB_CONTRIBUTION_TRIAL: options.contributionProgressTrial ? '1' : '0',
    NATIVE_WEB_OBSERVE_FEED_VISIT: options.observeFeedVisit ? '1' : '0',
    NATIVE_WEB_MIXED_DISCOVERY: options.mixedDiscovery ? '1' : '0',
    NATIVE_WEB_OBSERVE_DISCOVERY: options.observeDiscovery ? '1' : '0',
    ...(options.commerce
      ? {
          STRIPE_SECRET_KEY: 'sk_test_native_purchases',
          STRIPE_MANAGED_PAYMENTS: 'false',
          STRIPE_API_HOST: options.commerce.apiHost,
          STRIPE_WEBHOOK_SECRETS: options.commerce.webhookSecret,
          CHECKOUT_SUCCESS_URL: options.commerce.successUrl,
          CHECKOUT_CANCEL_URL: options.commerce.cancelUrl,
        }
      : {}),
  };
  // Rate changes apply only to this explicitly configured native fixture stack.
  if (options.writeRateOverrides) hostEnvironment.NATIVE_WEB_STACK_WRITE_RATE_OVERRIDES = options.writeRateOverrides;
  else delete hostEnvironment.NATIVE_WEB_STACK_WRITE_RATE_OVERRIDES;
  if (options.reportVerification) {
    const bindings = JSON.parse(hostEnvironment[testWorkerBindingsEnvName] ?? '{}') as Record<string, string>;
    hostEnvironment[testWorkerBindingsEnvName] = JSON.stringify({
      ...bindings,
      TURNSTILE_SITE_KEY: options.reportVerification.siteKey,
      TURNSTILE_SCRIPT_URL: options.reportVerification.scriptUrl,
    });
  }
  hostEnvironment.NATIVE_AUTH_TEST_ISSUER = options.issuerOrigin;
  hostEnvironment.NATIVE_WEB_TEST_HOST = options.webTls ? nativeWebsiteHost : undefined;
  hostEnvironment.NATIVE_WEB_TEST_TLS_CERT = options.webTls?.certificate;
  hostEnvironment.NATIVE_WEB_TEST_TLS_KEY = options.webTls?.key;
  hostEnvironment.NATIVE_WEB_TEST_NATIVE_BOOK_SIGN_IN = options.nativeBookSignIn ? '1' : undefined;
  hostEnvironment.NATIVE_AUTH_TEST_CLOCK_OFFSET_SECONDS =
    options.authClockOffsetSeconds === undefined ? undefined : String(options.authClockOffsetSeconds);
  const postgresAttemptsDirectory = originalDatabaseUrl
    ? undefined
    : await mkdtemp(join(tmpdir(), 'native-web-postgres-attempts-'));
  hostEnvironment.NATIVE_WEB_POSTGRES_ATTEMPTS_DIRECTORY = postgresAttemptsDirectory;
  let host: ChildProcess;
  let exited: Promise<void>;
  let hostOwnership: NativeProcessOwnership;
  try {
    host = fork(import.meta.filename, [], {
      execPath: resolveBunCommand(['bun'], repositoryRoot)[0]!,
      execArgv: [],
      cwd: repositoryRoot,
      env: hostEnvironment,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      detached: true,
    });
    // Process exit is the ownership boundary. Stdio close can wait for inherited pipes.
    exited = new Promise<void>((resolve) => host.once('exit', () => resolve()).once('error', () => resolve()));
    hostOwnership = lifecycle.ownProcessGroup('native web stack host', host);
  } catch (error) {
    if (postgresAttemptsDirectory) {
      try {
        await rmdir(postgresAttemptsDirectory);
      } catch (cleanup) {
        throw new AggregateError(
          [error, cleanup],
          `Native host startup left PostgreSQL custody at ${postgresAttemptsDirectory}`,
          {
            cause: error,
          },
        );
      }
    }
    throw error;
  }
  let pageBridge: ReturnType<typeof Bun.serve> | undefined;
  let output = '';
  for (const stream of [host.stdout, host.stderr])
    stream?.on('data', (chunk: Buffer) => {
      output = (output + chunk).slice(-12_000);
    });
  if (host.stderr) {
    createInterface({ input: host.stderr }).on('line', (line) => {
      if (
        options.observePersonalAccess &&
        line.length <= 256 &&
        line.startsWith('{"event":"library.logical-everything-unready",')
      )
        console.warn(line);
      // A failed history request may leave the fixture host healthy.
      if (line.length <= 4096 && line.startsWith('{"event":"deadline_exceeded",') && line.includes('"post_history":'))
        console.error(line);
    });
  }
  let terminating: Promise<void> | undefined;
  const cleanupExternalState = async (hostGroupStopped: boolean) => {
    const errors: unknown[] = [];
    if (analysisDatabase && originalDatabaseUrl) {
      const adminUrl = new URL(originalDatabaseUrl);
      adminUrl.pathname = '/postgres';
      const admin = new Pool({
        connectionString: adminUrl.href,
        max: 1,
        connectionTimeoutMillis: 1500,
        statement_timeout: 5000,
      });
      let dropped = false;
      try {
        const result = await settledWithin(
          admin.query(`DROP DATABASE IF EXISTS "${analysisDatabase}" WITH (FORCE)`).then(() => true),
          7_000,
        );
        if (!result) throw new Error('Owned native analysis database cleanup exceeded 7000ms');
        dropped = true;
      } catch (error) {
        errors.push(error);
      }
      try {
        const ended = await settledWithin(
          admin.end().then(() => true),
          1_000,
        );
        if (!ended) throw new Error('Owned native analysis connection cleanup exceeded 1000ms');
      } catch (error) {
        errors.push(error);
      }
      if (dropped) analysisDatabase = undefined;
    }
    if (postgresAttemptsDirectory) {
      try {
        if (!hostGroupStopped) throw new Error('Native Web host group can still submit PostgreSQL creates');
        await settleOwnedPostgresAttempts(hostOwnership.identity.pid, postgresAttemptsDirectory);
        await rmdir(postgresAttemptsDirectory);
      } catch (error) {
        errors.push(
          new Error(`Owned PostgreSQL cleanup could not be proven for ${postgresAttemptsDirectory}`, { cause: error }),
        );
      }
    }
    if (postgresSocketDirectory) {
      try {
        await rm(postgresSocketDirectory, { recursive: true, force: true });
        postgresSocketDirectory = undefined;
      } catch (error) {
        errors.push(error);
      }
    }
    for (const directory of stateDirectories) {
      try {
        await rm(directory, { recursive: true, force: true });
      } catch (error) {
        errors.push(error);
      }
    }
    stateDirectories.clear();
    if (viteCache?.dispose) {
      try {
        await viteCache.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Native external state cleanup failed');
  };
  const terminate = () =>
    (terminating ??= (async () => {
      const owners = [hostOwnership, ...ownedGroups.values()];
      const graceful = await Promise.allSettled(owners.map((owner) => owner.close()));
      let hostGroupStopped = graceful[0]?.status === 'fulfilled';
      if (graceful.some((result) => result.status === 'rejected')) {
        const forced = await Promise.allSettled(owners.map((owner) => owner.force()));
        hostGroupStopped ||= forced[0]?.status === 'fulfilled';
      }
      const stopped = await Promise.race([exited.then(() => true), Bun.sleep(4_000).then(() => false)]);
      if (!stopped) {
        const forced = await Promise.allSettled(owners.map((owner) => owner.force()));
        hostGroupStopped ||= forced[0]?.status === 'fulfilled';
        const killed = await Promise.race([exited.then(() => true), Bun.sleep(4_000).then(() => false)]);
        if (!killed) throw new Error('Owned native web stack host survived bounded shutdown');
      }
      await cleanupExternalState(hostGroupStopped);
    })());

  let releaseStackResource = lifecycle.register({
    label: 'native web stack fixture',
    close: async () => {
      if (nativeStack) await nativeStack.stop();
      else await terminate();
    },
    force: terminate,
  });
  let serial = 0;
  const requests: NativeKernelRequest[] = [];
  let observation: Observation = { peakMemory: 0, memory: null, webOutput: '' };
  let closed: Promise<void> | undefined;
  let pageBridgeRelease: (() => void) | undefined;
  let dead: Error | undefined;
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  let ready!: (value: HostReady) => void;
  let failed!: (error: Error) => void;
  const startup = new Promise<HostReady>((resolve, reject) => {
    ready = resolve;
    failed = reject;
  });
  const fail = (error: Error) => {
    dead = error;
    failed(error);
    for (const call of pending.values()) call.reject(error);
    pending.clear();
  };
  let bundledStage: { name: string; since: number } | undefined;
  const recordBundledStage = (next: string) => {
    const now = performance.now();
    const previous = bundledStage
      ? ` previous=${bundledStage.name} previousMs=${Math.round(now - bundledStage.since)}`
      : '';
    console.info(`Native web production startup: stage=${next}${previous}`);
    bundledStage = { name: next, since: now };
  };
  const reportInterruptedStage = () => {
    if (bundledStage) recordBundledStage('interrupted');
  };
  if (bundledClient) lifecycle.signal.addEventListener('abort', reportInterruptedStage, { once: true });
  host.on('message', (reply: HostReply) => {
    if ('ownedGroup' in reply) {
      const { label, pid } = reply.ownedGroup;
      const stateDirectory = reply.ownedGroup.stateDirectory;
      if (stateDirectory) stateDirectories.add(stateDirectory);
      if (!ownedGroups.has(pid)) {
        try {
          ownedGroups.set(pid, lifecycle.ownProcessId(label, pid));
        } catch (error) {
          try {
            process.kill(pid, 0);
            fail(error instanceof Error ? error : new Error(String(error)));
          } catch (probeError) {
            if ((probeError as NodeJS.ErrnoException).code !== 'ESRCH')
              fail(error instanceof Error ? error : new Error(String(error)));
          }
        }
      }
      return;
    }
    if ('postgresSocketDirectory' in reply) {
      postgresSocketDirectory = reply.postgresSocketDirectory;
      return;
    }
    if ('bundledStage' in reply) {
      recordBundledStage(reply.bundledStage);
      if (reply.bundledStage === 'http-ready') bundledStage = undefined;
      return;
    }
    if ('progress' in reply) {
      console.info(reply.progress);
      return;
    }
    if ('analysisDatabase' in reply) {
      analysisDatabase = reply.analysisDatabase;
      return;
    }
    if ('startupError' in reply) return fail(new Error(reply.startupError));
    const { kernelRequestChanges, ...summary } = reply.observation;
    for (const [index, request] of kernelRequestChanges) requests[index] = request;
    observation = summary;
    if ('ready' in reply) return ready(reply.ready);
    const call = pending.get(reply.id);
    pending.delete(reply.id);
    if (reply.error) call?.reject(new Error(reply.error));
    else call?.resolve(reply.value);
  });
  host.on('error', fail);
  host.on('exit', (code) => fail(new Error(`Native stack host exited ${code}\n${output}`)));
  const call = (method: HostCall['method'], argument?: string): Promise<unknown> => {
    if (method !== 'stop' && !(method === 'routeAuthPages' && argument === undefined && lifecycle.signal.aborted))
      lifecycle.assertOpen(`call native web stack ${method}`);
    if (dead) return Promise.reject(dead);
    const id = ++serial;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      host.send({ id, method, argument } satisfies HostCall);
    });
  };
  try {
    const owned = await startup;
    const { kernelOrigin, web, databaseUrl } = owned;
    lifecycle.assertOpen('finish native web stack startup');
    // Retain the existing fixture's observable setup environment. The host has
    // its own environment, including Reylo config and pool timeout overrides.
    let releaseEnvironment = () => {};
    if (originalDatabaseUrl === undefined) {
      process.env.DATABASE_URL = databaseUrl;
      const restoreEnvironment = () => {
        if (process.env.DATABASE_URL === databaseUrl) delete process.env.DATABASE_URL;
        releaseEnvironment();
      };
      releaseEnvironment = lifecycle.register({
        label: 'native web stack parent environment',
        close: restoreEnvironment,
        force: restoreEnvironment,
      });
    }
    const credentials = (persona: string) => call('credentials', persona) as Promise<NativeCredentials>;
    const authenticatedHeaders = async (input: HeadersInit | undefined, persona?: string) => {
      const headers = new Headers(input);
      if (persona && persona !== 'anonymous') {
        const issued = await credentials(persona);
        headers.set('authorization', issued.authorization);
        if (issued.cookie) headers.set('cookie', [headers.get('cookie'), issued.cookie].filter(Boolean).join('; '));
      }
      return headers;
    };
    const observe = async (response: Response) => {
      await call('observe');
      return response;
    };
    const api: NativeWebStack = {
      ...owned,
      async credentials(persona) {
        lifecycle.assertOpen('read native account credentials');
        return credentials(persona);
      },
      async authPersona(persona, scopes) {
        lifecycle.assertOpen('read native account identity');
        const result =
          scopes === undefined
            ? await call('authPersona', persona)
            : await call('scopedAuthPersona', JSON.stringify({ persona, scopes }));
        return result as {
          accountId: string;
          email: string;
          authorization: string;
        };
      },
      advanceAuthClock(seconds) {
        lifecycle.assertOpen('advance native Auth clock');
        return call('advanceAuthClock', String(seconds)).then(() => undefined);
      },
      async setCommercePayoutClock(at) {
        lifecycle.assertOpen('set native Commerce payout clock');
        await call('setCommercePayoutClock', at);
      },
      async enableAccountOperations() {
        lifecycle.assertOpen('check native account-operation boundary');
        await call('enableAccountOperations');
      },
      async configureAcceptedAnswerPlace(placeId) {
        lifecycle.assertOpen('configure the native question Board');
        await call('configureAcceptedAnswerPlace', placeId);
      },
      async accountOperationActors() {
        return (await call('accountOperationActors')) as readonly NativeAccountOperationActor[];
      },
      async createAutomatedActor(operator, handle, authCookie) {
        return (await call('createAutomatedActor', JSON.stringify({ operator, handle, authCookie }))) as {
          accountId: string;
        };
      },
      async flushObservations() {
        await api.syncKernelRequests();
      },
      async routeAuthPages(handler) {
        if (handler !== undefined) lifecycle.assertOpen('route native Auth pages');
        pageBridgeRelease?.();
        pageBridgeRelease = undefined;
        await pageBridge?.stop(true);
        pageBridge = handler
          ? Bun.serve({
              hostname: '127.0.0.1',
              port: 0,
              idleTimeout: NATIVE_AUTH_PAGE_IDLE_SECONDS,
              fetch(request) {
                const url = request.headers.get('x-native-auth-url');
                if (!url) return new Response('Missing issuer URL', { status: 400 });
                const forwarded = new Request(url, request);
                forwarded.headers.delete('x-native-auth-url');
                return handler(forwarded);
              },
            })
          : undefined;
        if (pageBridge) {
          const bridge = pageBridge;
          pageBridgeRelease = lifecycle.register({
            label: 'native Auth page bridge',
            close: () => bridge.stop(true),
            force: () => bridge.stop(true),
          });
        }
        return (await call('routeAuthPages', pageBridge?.url.origin)) as string;
      },
      kernelRequests: () => requests.slice(),
      async sampleKernelRequests() {
        await call('sampleKernelRequests');
        return requests.slice();
      },
      async syncKernelRequests() {
        await call('observe');
      },
      async injectKernelFailureOnce(failure) {
        await call('injectKernelFailureOnce', JSON.stringify(failure));
      },
      async injectCreatedSubjectReadFailureOnce(failure) {
        await call('injectCreatedSubjectReadFailureOnce', JSON.stringify(failure));
      },
      webOutput: () => observation.webOutput,
      async flushKernelRequests() {
        await call('observe');
      },
      peakMemoryBytes: () => observation.peakMemory,
      memoryObservation: () => observation.memory,
      async kernel(path, init = {}, persona) {
        lifecycle.assertOpen('send native kernel request');
        const url = new URL(path, kernelOrigin);
        if (url.origin !== kernelOrigin) throw new Error('Kernel request must use the owned listener');
        const headers = await authenticatedHeaders(init.headers, persona);
        headers.set('x-native-fixture-request', '1');
        return observe(await fetch(url, { ...init, headers, redirect: 'manual' }));
      },
      async request(url, persona, suppliedHeaders) {
        lifecycle.assertOpen('send native Worker request');
        const requested = new URL(url, web);
        const target = new URL(web);
        // Assign the path rather than resolving it: a leading // is still a
        // document path, never authority to contact a different listener.
        target.pathname = requested.pathname;
        target.search = requested.search;
        const headers = await authenticatedHeaders(suppliedHeaders, persona);
        // Keep the HTTP Response itself: observing never reads its body, replaces
        // its headers, changes its status, or follows a Worker redirect.
        return observe(await fetchNativeWebsite(target, { headers, redirect: 'manual' }));
      },
      async refreshKernelRequests() {
        await call('observe');
      },
      async restartWeb(options) {
        lifecycle.assertOpen('restart native web Worker');
        const id = ++serial;
        await new Promise<void>((resolve, reject) => {
          pending.set(id, { resolve: () => resolve(), reject });
          host.send({ id, method: 'restartWeb', options } satisfies HostCall);
        });
      },
      workerLogs() {
        return call('workerLogs') as Promise<string>;
      },
      stop() {
        return (closed ??= (async () => {
          for (const owner of [hostOwnership, ...ownedGroups.values()]) owner.capture();
          const shutdown = (async () => {
            try {
              await call('stop');
            } finally {
              pageBridgeRelease?.();
              pageBridgeRelease = undefined;
              await pageBridge?.stop(true);
              await terminate();
            }
          })();
          try {
            const finished = await settledWithin(
              shutdown.then(() => true),
              25_000,
            );
            if (!finished) {
              pageBridge?.stop(true);
              await terminate();
              throw new Error('Native web stack shutdown exceeded 25000ms');
            }
          } catch (error) {
            try {
              pageBridgeRelease?.();
              pageBridgeRelease = undefined;
              pageBridge?.stop(true);
              await terminate();
            } catch (cleanup) {
              throw new AggregateError([error, cleanup], 'Native web stack shutdown and cleanup failed');
            }
            throw new Error(
              `Native web stack cleanup failed (exit=${host.exitCode}, signal=${host.signalCode}): ${output}`,
              { cause: error },
            );
          } finally {
            if (originalDatabaseUrl === undefined) {
              if (process.env.DATABASE_URL === databaseUrl) delete process.env.DATABASE_URL;
              releaseEnvironment();
            }
          }
        })());
      },
    };
    nativeStack = api;
    releaseStackResource();
    releaseStackResource = lifecycle.register({
      label: 'native web stack fixture',
      close: () => api.stop(),
      force: terminate,
    });
    if (options.onServicesReady) {
      options.onServicesReady({
        databaseUrl: api.databaseUrl,
        kernelOrigin,
        kernel: api.kernel,
        authPersona: api.authPersona,
        configureAcceptedAnswerPlace: api.configureAcceptedAnswerPlace,
      });
      await call('waitForWebsite');
      lifecycle.assertOpen('finish native website startup');
    }
    return api;
  } catch (error) {
    try {
      if (nativeStack) await nativeStack.stop();
      else await terminate();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Native web stack startup and cleanup failed', { cause: error });
    }
    throw error;
  }
}

if (process.env.NATIVE_WEB_STACK_HOST === '1' && process.send) {
  const send = (reply: HostReply, exitCode?: number) => {
    process.send!(reply, (error) => {
      // The process owns Reylo's analysis connection as well as the IPC channel.
      // Terminal cleanup ends both, after its result has reached the supervisor.
      if (exitCode !== undefined) process.exit(error ? 1 : exitCode);
    });
  };
  try {
    const stack = await startStack();
    const observation = (): HostObservation => ({
      peakMemory: stack.peakMemoryBytes(),
      memory: stack.memoryObservation?.() ?? null,
      webOutput: stack.webOutput(),
      kernelRequestChanges: stack.takeKernelRequestChanges(),
    });
    process.on('message', async ({ id, method, argument, options }: HostCall) => {
      try {
        if (method === 'sampleKernelRequests') return send({ id, observation: observation() });
        let value: unknown;
        if (method === 'credentials') value = await stack.credentials(argument!);
        else if (method === 'authPersona') value = await stack.authPersona(argument!);
        else if (method === 'scopedAuthPersona') {
          const input = JSON.parse(argument!) as { persona: string; scopes: string[] | 'renew' };
          value = await stack.authPersona(input.persona, input.scopes);
        } else if (method === 'enableAccountOperations') await stack.enableAccountOperations();
        else if (method === 'configureAcceptedAnswerPlace') await stack.configureAcceptedAnswerPlace(argument!);
        else if (method === 'accountOperationActors') value = stack.accountOperationActors();
        else if (method === 'createAutomatedActor') {
          const input = JSON.parse(argument!) as {
            operator: string;
            handle: string;
            authCookie: string;
          };
          value = await stack.createAutomatedActor(input.operator, input.handle, input.authCookie);
        } else if (method === 'routeAuthPages') value = await stack.routeAuthPages(argument);
        else if (method === 'advanceAuthClock') await stack.advanceAuthClock(Number(argument));
        else if (method === 'setCommercePayoutClock') await stack.setCommercePayoutClock(argument!);
        else if (method === 'injectKernelFailureOnce')
          stack.injectKernelFailureOnce(JSON.parse(argument!) as NativeKernelFailureInjection);
        else if (method === 'injectCreatedSubjectReadFailureOnce')
          stack.injectCreatedSubjectReadFailureOnce(JSON.parse(argument!) as { status: number; body: string });
        else if (method === 'observe') await stack.syncKernelRequests();
        else if (method === 'waitForWebsite') await stack.websiteReady;
        else if (method === 'restartWeb') await stack.restartWeb(options!);
        else if (method === 'workerLogs') value = await stack.workerLogs();
        else if (method === 'stop') await stack.stop();
        send({ id, value, observation: observation() } satisfies HostReply, method === 'stop' ? 0 : undefined);
      } catch (error) {
        send(
          {
            id,
            error: errorDetails(error),
            observation: observation(),
          } satisfies HostReply,
          method === 'stop' ? 1 : undefined,
        );
      }
    });
    send({
      ready: {
        kernelOrigin: stack.kernelOrigin,
        authIssuer: stack.authIssuer,
        issuerOrigin: stack.issuerOrigin,
        web: stack.web,
        databaseUrl: stack.databaseUrl,
        authDatabaseUrl: stack.authDatabaseUrl,
        ...(stack.searchWorker && { searchWorker: stack.searchWorker }),
      },
      observation: observation(),
    } satisfies HostReply);
  } catch (error) {
    send(
      {
        startupError: errorDetails(error),
      } satisfies HostReply,
      1,
    );
  }
}
