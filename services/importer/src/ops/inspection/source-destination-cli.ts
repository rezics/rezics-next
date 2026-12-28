import { InspectionFailure } from './inspection-open.ts';
import {
  SourceDestinationError,
  destinationSourceId,
  normalizeApiOrigin,
  openDestinationReview,
  type SourceDestinationReview,
} from '../../runtime/source-destination.ts';

const MAX_ARGUMENTS_WITH_COMMAND = 64;
const MAX_ARGUMENT_BYTES = 4096;
const MAX_TOTAL_ARGUMENT_BYTES = 16_384;

export const DESTINATION_USAGE = [
  'Usage: rezics-import destination --state <sqlite-path> --source <configured-source-id> --api <https-origin> [--json]',
  '       rezics-import destination --help',
  'Read-only review of one exact source destination. It never contacts Auth or the API.',
  'Ordinary import records the origin on first use. An existing history cannot be rebound.',
  'Same-origin server replacement cannot be detected without a separately released deployment identity.',
].join('\n');

export type DestinationCliResult = Readonly<{ code: number; stdout: string; stderr: string; openHandles: number }>;
export type DestinationCliOptions = Readonly<{
  signal?: AbortSignal;
  testOrigin?: string;
}>;

type Parsed =
  | 'help'
  | {
      state: string;
      source: string;
      api: string;
      json: boolean;
    };

class UsageFailure extends SourceDestinationError {
  constructor(message: string) {
    super(message, 'usage');
  }
}

function boundedArguments(argv: readonly string[]): void {
  if (!Array.isArray(argv) || argv.length + 1 > MAX_ARGUMENTS_WITH_COMMAND)
    throw new UsageFailure('Destination arguments exceed the supported count.');
  let totalBytes = Buffer.byteLength('destination', 'utf8');
  for (const argument of argv) {
    if (typeof argument !== 'string' || argument.length > MAX_ARGUMENT_BYTES || argument.includes('\0'))
      throw new UsageFailure('Destination arguments exceed the supported size.');
    totalBytes += Buffer.byteLength(argument, 'utf8');
    if (totalBytes > MAX_TOTAL_ARGUMENT_BYTES)
      throw new UsageFailure('Destination arguments exceed the supported size.');
  }
}

function jsonSafe(value: unknown): string {
  return JSON.stringify(value).replace(
    /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu,
    (character) => `\\u${character.codePointAt(0)!.toString(16).padStart(4, '0')}`,
  );
}

function terminalSafe(value: string): string {
  return value.replace(
    /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

export function parseDestinationArgs(argv: readonly string[]): Parsed {
  boundedArguments(argv);
  if (argv.length === 0 || (argv.length === 1 && argv[0] === '--help')) return 'help';
  const values = new Map<string, string>();
  const valueFlags = new Set(['--state', '--source', '--api']);
  let json = false;
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index]!;
    if (flag === '--help') throw new UsageFailure('Destination help cannot be mixed with other flags.');
    if (flag === '--json') {
      if (json) throw new UsageFailure('Destination flags cannot be repeated.');
      json = true;
      continue;
    }
    if (!valueFlags.has(flag) || values.has(flag))
      throw new UsageFailure('Unknown, import-only or repeated destination flag.');
    const value = argv[++index];
    if (value === undefined || value.length === 0 || value.startsWith('--'))
      throw new UsageFailure(`Destination flag ${flag} requires one value.`);
    values.set(flag, value);
  }
  const state = values.get('--state');
  const source = values.get('--source');
  const api = values.get('--api');
  if (!state || !state.trim() || state === '-' || !source || !api)
    throw new UsageFailure(
      'Destination review requires --state <sqlite-path> --source <configured-source-id> --api <https-origin>.',
    );
  destinationSourceId(source);
  return { state, source, api, json };
}

export function renderDestinationReview(document: SourceDestinationReview): string {
  const recorded = document.recorded === 'first-use' ? 'recorded on first use' : 'not recorded';
  const lines = [
    `Source: ${JSON.stringify(document.source)}`,
    `Selected origin: ${document.selectedOrigin}`,
    `Destination status: ${document.status}`,
    `Recorded origin: ${document.origin ?? 'none'} (${recorded})`,
    document.activeGeneration
      ? `Active generation: ${document.activeGeneration.id} (${document.activeGeneration.status})`
      : 'Active generation: none',
    `Pending work: envelopes ${document.pendingWork.envelopes}, deferred covers ${document.pendingWork.deferredCovers}`,
    document.note,
  ];
  return `${lines.map(terminalSafe).join('\n')}\n`;
}

function failure(error: unknown, json: boolean): DestinationCliResult {
  const code =
    error instanceof SourceDestinationError ? error.exitCode : error instanceof InspectionFailure ? error.code : 1;
  const message =
    error instanceof SourceDestinationError || error instanceof InspectionFailure
      ? error.message
      : 'Unable to read the source destination.';
  if (json) return { code, stdout: `${jsonSafe({ version: 1, error: message })}\n`, stderr: '', openHandles: 0 };
  return { code, stdout: '', stderr: `${terminalSafe(message)}\n`, openHandles: 0 };
}

export async function runDestinationCli(
  argv: readonly string[],
  options: DestinationCliOptions = {},
): Promise<DestinationCliResult> {
  const jsonRequested = Array.isArray(argv) && argv.includes('--json');
  let parsed: Parsed;
  try {
    parsed = parseDestinationArgs(argv);
  } catch (error) {
    const result = failure(error, jsonRequested);
    if (result.code === 2 && !jsonRequested) return { ...result, stderr: `${result.stderr}${DESTINATION_USAGE}\n` };
    return result;
  }
  if (parsed === 'help') return { code: 0, stdout: `${DESTINATION_USAGE}\n`, stderr: '', openHandles: 0 };
  if (options.signal?.aborted)
    return failure(new SourceDestinationError('Destination command was cancelled.', 'usage', 130), parsed.json);
  try {
    const document = await openDestinationReview({
      statePath: parsed.state,
      source: parsed.source,
      origin: normalizeApiOrigin(parsed.api, options.testOrigin),
    });
    return {
      code: 0,
      stdout: parsed.json ? `${jsonSafe(document)}\n` : renderDestinationReview(document),
      stderr: '',
      openHandles: 0,
    };
  } catch (error) {
    return failure(error, parsed.json);
  }
}
