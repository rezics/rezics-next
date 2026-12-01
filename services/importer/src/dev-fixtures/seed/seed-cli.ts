import { CredentialDeniedError, CredentialServiceError } from '../../api/credentials.ts';
import { formatImportTransportError, ImportTransportError } from '../../api/import-client.ts';
import { importRequestFailure, type ImportRequestDiagnostics } from '../../api/import-fetch.ts';
import { importRunFailure, importRunTransportFailure, type ImportRunResult } from '../../runtime/importer.ts';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { types } from 'node:util';
import { seedPreparationDetail } from './seed-preparation.ts';

/** Fixed local phases only: never derive diagnostic text from source records or remote errors. */
const finalizationPhases = {
  seed: [
    'vocabulary-preparation',
    'record-import',
    'release-publication',
    'tag-publication',
    'credit-vocabulary',
    'character-profile-vocabulary',
    'character-role-vocabulary',
    'bangumi-character-vocabulary',
    'bangumi-character-binding-read',
    'reseed-reviewed-vocabulary',
    'reseed-career-bindings',
    'reseed-record-import',
    'creator-current-reads',
    'character-traits',
    'books',
    'showcase-publication',
    'person-merge',
    'person-current-reads',
    'character-current-reads',
    'credit-current-reads',
    'persona',
    'result-write',
    'publication-completion',
  ],
  'record-import': [
    'plan-copy',
    'release-preparation',
    'record-admission',
    'bangumi-records',
    'bangumi-cover-handoff',
    'vndb-records',
    'bangumi-cover-continuation',
    'bangumi-character-fidelity',
    'graph-delivery',
    'current-reads',
    'creator-credits',
    'genre-readback',
    'cover-readback',
    'release-result',
  ],
  'release-publication': [
    'scheme-publication',
    'concept-preparation',
    'requirements-publication',
    'binding-refresh',
    'binding-comparison',
    'seed-rerun',
  ],
  publication: [
    'cover-current-reads',
    'target-current-reads',
    'candidate-recovery',
    'candidate-current-reads',
    'manifest-validation',
    'acceptance',
    'tag-parent-publication',
    'membership-acceptance',
    'adoption',
    'public-readback',
    'manifest-finalization',
  ],
  books: ['planning', 'record-import', 'credit-vocabulary', 'creator-current-reads', 'result'],
} as const;

type FinalizationScope = keyof typeof finalizationPhases;
type FinalizationObservation = Readonly<{ requirements?: number; bindingsChanged?: boolean }>;
type FinalizationDiagnostic = {
  scope: FinalizationScope;
  phase: string;
  remaining: readonly string[];
  observation?: FinalizationObservation;
};
const finalizationFailures = new WeakMap<object, readonly FinalizationDiagnostic[]>();
const importRunFailures = new WeakMap<object, { provider: 'bangumi' | 'vndb'; result: ImportRunResult }>();

/** Register only the local run classification; its diagnostic may contain private source or response text. */
export function seedImportRunFailure(provider: 'bangumi' | 'vndb', result: ImportRunResult): Error {
  const error = new TypeError(`Cross-media ${provider} import failed: ${result.status} (${result.diagnostic})`, {
    cause: importRunTransportFailure(result),
  });
  importRunFailures.set(error, { provider, result });
  return error;
}

export function seedImportRunDetail(error: Error) {
  const run = importRunFailures.get(error);
  return run && importRunFailure(run.result);
}

function finalizationDetail(value: FinalizationDiagnostic): string {
  const { requirements, bindingsChanged } = value.observation ?? {};
  let detail = `scope=${value.scope} phase=${value.phase} remaining=${value.remaining.join(',') || 'none'}`;
  if (requirements !== undefined) detail += ` requirements=${requirements}`;
  if (bindingsChanged !== undefined) detail += ` bindingsChanged=${bindingsChanged}`;
  return detail;
}

/** One line per phase transition, with no polling, per-record output or new replay state. */
export class SeedFinalization<Scope extends FinalizationScope> {
  readonly #scope: Scope;
  readonly #write: (line: string) => void;
  #current: FinalizationDiagnostic;

  constructor(
    scope: Scope,
    write: (line: string) => void = (line) => {
      process.stderr.write(line + '\n');
    },
  ) {
    this.#scope = scope;
    this.#write = write;
    this.#current = { scope, phase: finalizationPhases[scope][0], remaining: finalizationPhases[scope] };
  }

  enter(phase: (typeof finalizationPhases)[Scope][number], observation?: FinalizationObservation): void {
    const phases: readonly string[] = finalizationPhases[this.#scope];
    this.#current = {
      scope: this.#scope,
      phase,
      remaining: phases.slice(phases.indexOf(phase)),
      ...(observation === undefined ? {} : { observation }),
    };
    this.#write(`Cross-media seed finalization state=started ${finalizationDetail(this.#current)}`);
  }

  complete(): void {
    this.#write(`Cross-media seed finalization state=completed scope=${this.#scope} remaining=none`);
  }

  failed(error: unknown): void {
    this.#write(`Cross-media seed finalization state=failed ${finalizationDetail(this.#current)}`);
    if ((typeof error === 'object' && error !== null) || typeof error === 'function') {
      const previous = finalizationFailures.get(error) ?? [];
      finalizationFailures.set(error, [...previous.filter((value) => value.scope !== this.#scope), this.#current]);
    }
  }
}

type CredentialFailure = CredentialDeniedError | CredentialServiceError;

/** A usable result exists, but its independently checked publication is still incomplete. */
export class SeedPublicationIncompleteError extends Error {
  constructor(
    readonly resultPath: string,
    readonly omissions: number,
    readonly artifactSha256: string,
  ) {
    super('Showcase publication is incomplete');
    this.name = 'SeedPublicationIncompleteError';
  }
}

export type SeedArtifactHandoff = Readonly<{
  version: 1;
  state: 'publication-incomplete';
  artifact: string;
  artifactSha256: string;
  omissions: number;
}>;

/** Identify only the post-write publication refusal that leaves a usable source result. */
export function seedArtifactHandoff(error: unknown): SeedArtifactHandoff | undefined {
  return error instanceof SeedPublicationIncompleteError
    ? {
        version: 1,
        state: 'publication-incomplete',
        artifact: error.resultPath,
        artifactSha256: error.artifactSha256,
        omissions: error.omissions,
      }
    : undefined;
}

export function formatSeedArtifactHandoff(error: unknown): string | undefined {
  const handoff = seedArtifactHandoff(error);
  return handoff ? `Cross-media seed artifact handoff ${JSON.stringify(handoff)}` : undefined;
}

/** Persist the report before enforcing strict publication completion. A publication refusal never removes it. */
export async function finalizeSeedResult(input: {
  resultPath: string;
  report: unknown;
  publication?: { status: 'published' | 'incomplete'; omissions: readonly unknown[] };
  progress: SeedFinalization<'seed'>;
  onWritten: () => void;
}): Promise<void> {
  input.progress.enter('result-write');
  await mkdir(dirname(input.resultPath), { recursive: true });
  const artifact = JSON.stringify(input.report, null, 2) + '\n';
  await writeFile(input.resultPath, artifact);
  input.onWritten();
  input.progress.enter('publication-completion');
  if (input.publication && input.publication.status !== 'published')
    throw new SeedPublicationIncompleteError(
      input.resultPath,
      input.publication.omissions.length,
      createHash('sha256').update(artifact).digest('hex'),
    );
  input.progress.complete();
}

function safeField(value: unknown, pattern: RegExp, limit: number): string | undefined {
  return typeof value === 'string' && value.length <= limit && pattern.exec(value)?.[0] === value ? value : undefined;
}

function details(values: Partial<ImportRequestDiagnostics>, fallbackPhase: string): string {
  const operation =
    values.operation === 'dump-download' || values.operation === 'dump-index' ? `operation=${values.operation} ` : '';
  const method = safeField(values.method, /^(GET|HEAD|POST|PUT|PATCH|DELETE)$/u, 8) ?? 'unknown';
  const origin = safeField(values.origin, /^https?:\/\/[A-Za-z0-9.:[\]_-]+(?::[0-9]{1,5})?$/u, 256);
  const path = safeField(values.path, /^\/[A-Za-z0-9._~!$&'()*+,;=:@%\/-]{0,512}$/u, 512);
  const target = `${origin ?? 'unknown-origin'}${path ?? ''}`;
  const phase = safeField(values.phase, /^[a-z-]{1,24}$/u, 24) ?? fallbackPhase;
  const status =
    Number.isInteger(values.status) && values.status! >= 100 && values.status! <= 599 ? String(values.status) : 'none';
  const code = safeField(values.code, /^[a-z0-9_-]{1,80}$/u, 80) ?? 'none';
  const network =
    safeField(values.networkCode, /^(?:E[A-Z0-9_]{1,64}|ERR_[A-Z0-9_]{1,64}|UND_ERR_[A-Z0-9_]{1,64})$/u, 72) ?? 'none';
  const correlation = safeField(values.correlationId, /^[A-Za-z0-9._:-]{1,128}$/u, 128) ?? 'none';
  return `${operation}phase=${phase} method=${method} target=${target} status=${status} type=none problem=${code} network=${network} correlation=${correlation}`;
}

function credentialCause(error: unknown): CredentialFailure | undefined {
  return error instanceof CredentialDeniedError || error instanceof CredentialServiceError ? error : undefined;
}

/** Local phase wrappers may keep a transport failure as their cause. Never inspect their diagnostic text. */
export function seedTransportError(error: unknown): ImportTransportError | undefined {
  let value = error;
  for (let depth = 0; depth < 4; depth++) {
    if (typeof value !== 'object' || value === null || types.isProxy(value)) return undefined;
    if (value instanceof ImportTransportError) return value;
    value = Object.getOwnPropertyDescriptor(value, 'cause')?.value;
  }
  return undefined;
}

/** Render only safe operation metadata. Causes and response bodies remain private to the Error chain. */
export function formatSeedError(error: unknown): string {
  const phases =
    (typeof error === 'object' && error !== null) || typeof error === 'function'
      ? finalizationFailures.get(error)
      : undefined;
  const cause = formatSeedCause(error);
  if (phases?.length) return cause + phases.map((phase) => ` finalization{${finalizationDetail(phase)}}`).join('');
  const preparation = seedPreparationDetail(error);
  return preparation ? `${cause} preparation{${preparation}}` : cause;
}

function formatSeedCause(error: unknown): string {
  if (error instanceof SeedPublicationIncompleteError)
    return `Cross-media seed publication incomplete result-write=completed artifact=${JSON.stringify(error.resultPath)} bounded-omissions=${error.omissions}`;
  if (typeof error === 'object' && error !== null) {
    const run = importRunFailures.get(error);
    if (run) {
      const failure = seedTransportError(error);
      const detail = importRunFailure(run.result);
      const generation = run.result.runId;
      const batch = detail?.batch;
      return (
        `Cross-media seed import failed provider=${run.provider} kind=${run.result.status}` +
        (generation && /^[1-9][0-9]{0,19}$/u.test(generation) ? ` generation=${generation}` : '') +
        (detail
          ? ` run{phase=${detail.phase} reason=${detail.reason}` +
            (detail.keyDigest ? ` keyDigest=${detail.keyDigest}` : '') +
            (detail.status === undefined ? '' : ` status=${detail.status}`) +
            (detail.problem ? ` problem=${detail.problem}` : '') +
            (detail.mediaState ? ` mediaState=${detail.mediaState}` : '') +
            '}'
          : '') +
        (batch
          ? ` batch{op=${batch.op ?? 'none'} fieldGroup=${batch.fieldGroup ?? 'none'}` +
            ` correlation=${batch.request_id ?? 'none'} index=${batch.command_index ?? 'none'}` +
            ` failureStage=${batch.failure_stage ?? 'none'} dominantPhase=${batch.phase ?? 'none'}}`
          : '') +
        (failure ? ` ${formatImportTransportError(failure)}` : '')
      );
    }
  }
  const transport = seedTransportError(error);
  if (transport) {
    const cause = credentialCause(transport.cause);
    return `${formatImportTransportError(transport)}${cause ? ` auth{${details(cause.diagnostics ?? {}, 'credential')}}` : ''}`;
  }
  if (error instanceof CredentialDeniedError || error instanceof CredentialServiceError)
    return `Credential request failed ${details(error.diagnostics ?? {}, 'credential')}`;
  const diagnostics = importRequestFailure(error);
  if (diagnostics?.operation) return `Cross-media seed source failure ${details(diagnostics, 'source')}`;
  return 'Cross-media seed failed';
}
