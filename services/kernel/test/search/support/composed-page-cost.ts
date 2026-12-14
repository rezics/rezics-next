import { AsyncLocalStorage } from 'node:async_hooks';
import assert from 'node:assert/strict';
import type { PublicFilterCost } from '../../../src/semantic/public-filter-source-contract.ts';
import {
  installPublicFilterCoveragePage,
  openPublicFilterCoveragePage,
} from '../../../src/search/public-filter-coverage-page.ts';
import type { DefaultPublicFilterRuntime } from '../../../src/search/public-runtime.ts';
import type {
  PublicFilterConsumerCaptureInput,
  PublicFilterConsumerJob,
} from '../../../src/search/public-filter-consumer-contract.ts';
import type { OpenSearch } from '../../../src/search/opensearch.ts';
import { measurePublicFilterIteratorSteps } from '../../../src/search/public-filter-consumer.ts';

type PageRead = {
  slots: number;
  snapshot: 'prepared' | 'pit';
  rounds: number;
  finished: boolean;
  cost?: PublicFilterCost;
};
type PageSample = {
  reads: PageRead[];
  engineSearches: number;
  iteratorSteps: number;
  requestBytes: number;
  responseBytes: number;
  profileSearches: number;
  profileRequestBytes: number;
  profileResponseBytes: number;
};

const measured = new AsyncLocalStorage<PageSample>();

type EngineRequest = { method: Parameters<OpenSearch['request']>[0]; path: string; profile?: true };
const foregroundEngineRequests = new AsyncLocalStorage<(request: EngineRequest) => void>();

export async function captureForegroundEngineRequests<T>(
  read: () => Promise<T>,
  observe?: (request: EngineRequest) => void,
) {
  const requests: EngineRequest[] = [];
  const value = await foregroundEngineRequests.run((request) => {
    requests.push(request);
    observe?.(request);
  }, read);
  return { value, requests };
}

type ReadStage = {
  filter: PublicFilterConsumerCaptureInput['filterDocument'];
  slots: number;
  snapshot: Parameters<DefaultPublicFilterRuntime['bindRequest']>[0]['snapshot'] | 'terminal';
  stage: 'terminal' | 'bind' | 'capture' | 'query' | 'consume' | 'finish';
  status?: string;
  reason?: string;
  sourceReason?: string;
  coverage?: string;
  job?: string;
  repair?: PublicFilterConsumerJob;
  inputKeys?: number;
  candidates?: number;
  frontierWrites?: number;
  atRefusal?: PublicFilterCost;
  refusal?: { expired: boolean; sites: string[] };
};
const warmup = new AsyncLocalStorage<ReadStage[]>();

// Preserve the failing boundary even when the native error translator rethrows.
// Report only Kernel module names and line numbers, never messages or stack contents.
function refusal(deadline: number, error?: unknown) {
  const frames = error instanceof Error ? error.stack?.split('\n').slice(1) : undefined;
  const sites: string[] = [];
  for (const frame of frames ?? []) {
    const site = /\/src\/(?:search|semantic)\/([a-z/-]+\.ts:\d+):\d+/.exec(frame)?.[1];
    if (site) sites.push(site);
    if (sites.length === 4) break;
  }
  return { expired: Date.now() >= deadline, sites };
}

export async function observeComposedWarmup<T>(read: () => Promise<T>) {
  const stages: ReadStage[] = [];
  return { value: await warmup.run(stages, read), stages };
}

export async function captureComposedPage<T>(read: () => Promise<T>) {
  const sample: PageSample = {
    reads: [],
    engineSearches: 0,
    iteratorSteps: 0,
    requestBytes: 0,
    responseBytes: 0,
    profileSearches: 0,
    profileRequestBytes: 0,
    profileResponseBytes: 0,
  };
  const value = await measured.run(sample, read);
  return { value, sample };
}

/** Observe only the foreground HTTP call and its children, including engine work outside the consumer meter. */
export async function observeEngineRequest<T>(client: OpenSearch, ...args: Parameters<OpenSearch['request']>) {
  const [method, path, body, options] = args;
  foregroundEngineRequests.getStore()?.({
    method,
    path,
    ...(typeof body === 'object' && body !== null && 'profile' in body && body.profile === true && { profile: true }),
  });
  const sample = measured.getStore();
  if (!sample) return client.request<T>(...args);
  const search = /\/_search(?:\/template)?$/.test(path);
  // OpenSearch settles the serialized input first, then actual response bytes before JSON decoding.
  // Keep the caller's existing allowance and deadline. The transport's own hard cap applies in both cases.
  const original = options?.work;
  const deadline = Math.min(
    original?.deadline ?? Number.MAX_SAFE_INTEGER,
    options?.timeoutMs === undefined ? Number.MAX_SAFE_INTEGER : Date.now() + options.timeoutMs,
  );
  let input = true;
  if (search) sample.engineSearches++;
  const result = await client.request<T>(method, path, body, {
    ...options,
    work: {
      bytes: original?.bytes ?? Number.MAX_SAFE_INTEGER,
      deadline,
      settle(bytes) {
        original?.settle(bytes);
        if (input) sample.requestBytes += bytes;
        else sample.responseBytes += bytes;
        input = false;
      },
    },
  });
  if (!search) return result;
  if (typeof result.body === 'object' && result.body !== null && 'profile' in result.body) {
    sample.iteratorSteps += measurePublicFilterIteratorSteps(result.body);
    return result;
  }

  // Measure the same immutable candidate query. Check every serving field against
  // the real first response, including the successor PIT, before attributing its profile.
  assert(path === '/_search' && body && typeof body === 'object' && 'pit' in body);
  const fields = options?.query?.filter_path;
  assert(typeof fields === 'string');
  let diagnosticInput = true;
  sample.profileSearches++;
  const profiled = await client.request<Record<string, unknown>>(
    method,
    path,
    { ...body, profile: true },
    {
      ...options,
      query: { ...options?.query, filter_path: fields + ',profile' },
      work: {
        bytes: original?.bytes ?? Number.MAX_SAFE_INTEGER,
        deadline,
        settle(bytes) {
          if (diagnosticInput) sample.profileRequestBytes += bytes;
          else sample.profileResponseBytes += bytes;
          diagnosticInput = false;
        },
      },
    },
  );
  assert.equal(profiled.status, result.status);
  const { profile, ...served } = profiled.body;
  assert.deepEqual(served, result.body);
  const steps = measurePublicFilterIteratorSteps({ ...served, profile });
  sample.iteratorSteps += steps;
  return { ...result, measuredIteratorSteps: steps };
}

export function observeComposedReads(runtime: DefaultPublicFilterRuntime): DefaultPublicFilterRuntime {
  const sample = measured.getStore();
  const stages = warmup.getStore();
  if (!sample && !stages) return runtime;
  return {
    ...runtime,
    ...(runtime.readTerminalSubject && {
      readTerminalSubject: async (
        ...args: Parameters<NonNullable<DefaultPublicFilterRuntime['readTerminalSubject']>>
      ) => {
        const result = await runtime.readTerminalSubject!(...args);
        if (!result || !stages) return result;
        const trace: ReadStage = {
          stage: 'terminal',
          slots: args[0].pageSize!,
          snapshot: 'terminal',
          filter: args[0].filterDocument,
          candidates: result.hits.length,
          status: 'exhausted',
        };
        stages.push(trace);
        return {
          ...result,
          async finish() {
            try {
              const accepted = await result.finish();
              if (!accepted) {
                trace.status = 'final-refused';
                trace.refusal = refusal(args[1].deadline);
              }
              return accepted;
            } catch (error) {
              trace.status = 'final-error';
              trace.refusal = refusal(args[1].deadline, error);
              throw error;
            }
          },
        };
      },
    }),
    async bindRequest(...args) {
      const slots = args[0].plan.pageSize;
      assert(slots !== undefined);
      const trace: ReadStage = {
        filter: args[0].plan.filterDocument,
        slots,
        snapshot: args[0].snapshot,
        stage: 'bind',
      };
      stages?.push(trace);
      const bound = await runtime.bindRequest(...args);
      const capture = bound.capture;
      trace.stage = 'capture';
      trace.status = capture.status;
      trace.inputKeys = capture.cost.inputKeys;
      trace.frontierWrites = capture.cost.frontierWrites;
      if (capture.status === 'preparing') {
        trace.candidates = capture.cost.candidates;
        trace.job = capture.repair.job;
        trace.repair = capture.repair;
      }
      if ('reason' in capture) trace.reason = capture.reason;
      if ('sourceReason' in capture && capture.sourceReason !== undefined) trace.sourceReason = capture.sourceReason;
      if (capture.status !== 'captured') return bound;
      trace.snapshot = capture.queried.snapshot.kind;
      const read: PageRead = { slots, snapshot: capture.queried.snapshot.kind, rounds: 0, finished: false };
      sample?.reads.push(read);
      const operations = { ...bound.operations };
      installPublicFilterCoveragePage(operations, (context, initial) => {
        const page = openPublicFilterCoveragePage(bound.operations, context, initial);
        const witness = page.captureWitness?.();
        if (witness) trace.coverage = witness.stage;
        return {
          ...page,
          async finish() {
            trace.stage = 'finish';
            delete trace.status;
            await page.finish();
            read.finished = true;
            trace.status = 'finished';
          },
          async query(...queryArgs) {
            trace.stage = 'query';
            delete trace.status;
            const result = await page.query(...queryArgs);
            trace.status = result.status;
            trace.candidates = result.cost.candidates;
            if ('reason' in result) trace.reason = result.reason;
            read.rounds++;
            // The native page meter is cumulative through consume, FINAL and disposal.
            // Retain its handle once per read. Summing snapshots would double-count refills.
            read.cost = result.cost;
            return result;
          },
          async consume(...consumeArgs) {
            trace.stage = 'consume';
            delete trace.status;
            await page.consume(...consumeArgs);
            trace.status = 'consumed';
          },
          failure(error) {
            if (stages) {
              trace.refusal ??= refusal(context.deadline, error);
              trace.atRefusal ??= { ...(read.cost ?? capture.cost) };
            }
            const result = page.failure(error);
            trace.reason ??= result.reason;
            return result;
          },
        };
      });
      return { operations, capture };
    },
  };
}
