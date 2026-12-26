import { parseArgs } from 'node:util';
import { acquireSource, decodeRecord, readRecordFile } from './acquire.ts';
import { submitImageProposal, type ImageProposal } from './image.ts';
import { OnDemandInputError } from './input.ts';
import { lookupEditionsByIsbn, inspectSubject, readProposalStatus } from './lookup.ts';
import { submitPlaceBoundary, submitPlaceProposal } from './place-proposal.ts';
import { acquireWikidataPlace, readWikidataPlace, type WikidataPlaceRecord } from './wikidata-place.ts';
import {
  parsePreparedCitedProposal,
  prepareCitedProposal,
  submitCitedProposal,
  type CitedStatementInput,
} from './proposal.ts';

const help = `Usage: bun services/importer/src/on-demand/cli.ts COMMAND [options]

  acquire --url HTTPS_URL [--cite HTTPS_URL] [--record-id ID]
  acquire --file PATH --cite HTTPS_URL [--record-id ID]
  lookup  --api ORIGIN --isbn ISBN13
  inspect --api ORIGIN --subject UUID
  prepare --subject UUID --statement PATH --cite HTTPS_URL --key KEY
  submit  --api ORIGIN --proposal PATH
  status  --api ORIGIN --receipt PATH
  image-submit --api ORIGIN --request PATH --property schema:image|rezics:galleryImage --key KEY
               [--role ROLE] [--ratio W:H] [--focus-x PCT] [--focus-y PCT] [--zoom PCT]
  place-acquire --item QID [--languages en,ja] [--file PATH]
  place-submit --api ORIGIN --subject UUID --snapshot PATH --key KEY
  place-boundary-submit --api ORIGIN --subject UUID --snapshot PATH --key KEY

Acquire reads one UTF-8 record up to 1 MiB and returns text, citation, record ID and SHA-256.
Lookup returns Edition choices. Inspect a specific Subject before choosing the target for prepare.
Prepare reads one native statement JSON file and adds the public URL citation.
Submit reads the prepared JSON and uses the Account bearer in REZICS_IMPORTER_TOKEN.
To retry an uncertain submission, submit the same prepared file to the same origin.
Status reads current review and selection from a saved statement or image receipt.
Image submit imports a sourced image and proposes it once available.
For schema:image choose a role and frame. Each ratio side is 1–64, focus is 0–100 and zoom is 100–300.
For pending or uncertain delivery, repeat the exact command with the same file and key.
Place acquire reads official Wikidata or a captured Wikibase record with the same item ID.
Place submit sends the retained snapshot and explicit Subject for Geo review.
Results are JSON. Use --help for this message.
`;

const commands = {
  acquire: ['url', 'file', 'cite', 'record-id'],
  lookup: ['api', 'isbn'],
  inspect: ['api', 'subject'],
  status: ['api', 'receipt'],
  prepare: ['subject', 'statement', 'cite', 'key'],
  submit: ['api', 'proposal'],
  'image-submit': ['api', 'request', 'property', 'key', 'role', 'ratio', 'focus-x', 'focus-y', 'zoom'],
  'place-acquire': ['item', 'languages', 'file'],
  'place-submit': ['api', 'subject', 'snapshot', 'key'],
  'place-boundary-submit': ['api', 'subject', 'snapshot', 'key'],
} as const;

type Command = keyof typeof commands;
type CliOptions = { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; signal?: AbortSignal };
type CliResult = { exitCode: number; stdout?: string; stderr?: string };

function json(value: unknown, exitCode = 0): CliResult {
  return { exitCode, stdout: `${JSON.stringify(value)}\n` };
}

async function readJson(path: string, signal?: AbortSignal): Promise<unknown> {
  const text = decodeRecord(await readRecordFile(path, signal));
  try {
    return JSON.parse(text);
  } catch {
    throw new OnDemandInputError('Expected a JSON input file.');
  }
}

export async function runOnDemandCli(argv: readonly string[], options: CliOptions = {}): Promise<CliResult> {
  if (argv.length === 0 || argv[0] === 'help' || argv.includes('--help') || argv.includes('-h'))
    return { exitCode: 0, stdout: help };
  try {
    const [command, ...args] = argv;
    if (!command || !Object.hasOwn(commands, command)) throw new OnDemandInputError('Unknown command. Use --help.');
    let values: Record<string, string | undefined>;
    try {
      const flags = Object.fromEntries(commands[command as Command].map((name) => [name, { type: 'string' as const }]));
      const parsed = parseArgs({ args, options: flags, tokens: true });
      const names = parsed.tokens.flatMap((token) => (token.kind === 'option' ? [token.name] : []));
      if (new Set(names).size !== names.length) throw new TypeError();
      values = parsed.values as typeof values;
    } catch {
      throw new OnDemandInputError('Invalid options for this command. Use --help.');
    }
    const required = (name: string): string => {
      const value = values[name];
      if (!value) throw new OnDemandInputError(`This command requires --${name}.`);
      return value;
    };
    const requestOptions = {
      ...(options.fetch ? { fetch: options.fetch } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    };
    const accountToken = (): string => {
      const token = (options.env ?? process.env).REZICS_IMPORTER_TOKEN;
      if (!token || !/^[A-Za-z0-9._~+/=-]+$/u.test(token))
        throw new OnDemandInputError('Set REZICS_IMPORTER_TOKEN to an Account bearer token.');
      return token;
    };
    switch (command) {
      case 'acquire': {
        if ((values.url === undefined) === (values.file === undefined))
          throw new OnDemandInputError('Provide exactly one of --url and --file.');
        const recordId = values['record-id'] === undefined ? {} : { recordId: required('record-id') };
        const input =
          values.url === undefined
            ? { file: required('file'), citation: required('cite'), ...recordId }
            : {
                url: required('url'),
                ...(values.cite !== undefined ? { citation: required('cite') } : {}),
                ...recordId,
              };
        return json(await acquireSource(input, requestOptions));
      }
      case 'lookup': {
        const output = await lookupEditionsByIsbn(required('isbn'), { apiOrigin: required('api'), ...requestOptions });
        return json(output, output.kind === 'editions' ? 0 : 1);
      }
      case 'inspect': {
        const output = await inspectSubject(required('subject'), { apiOrigin: required('api'), ...requestOptions });
        return json(output, output.kind === 'current' ? 0 : 1);
      }
      case 'status': {
        const apiOrigin = required('api');
        const output = await readProposalStatus(await readJson(required('receipt'), options.signal), {
          apiOrigin,
          ...requestOptions,
        });
        return json(output, output.kind === 'proposal-status' ? 0 : 1);
      }
      case 'prepare': {
        const subjectId = required('subject');
        const citation = required('cite');
        const idempotencyKey = required('key');
        const statement = (await readJson(required('statement'), options.signal)) as CitedStatementInput;
        return json(prepareCitedProposal({ subjectId, citation, idempotencyKey, statement }));
      }
      case 'submit': {
        const apiOrigin = required('api');
        const path = required('proposal');
        const token = accountToken();
        const prepared = parsePreparedCitedProposal(await readJson(path, options.signal));
        const output = await submitCitedProposal(prepared, { apiOrigin, token: async () => token, ...requestOptions });
        return json(output, output.kind === 'proposed-awaiting-review' ? 0 : 1);
      }
      case 'image-submit': {
        const apiOrigin = required('api');
        const property = required('property');
        if (property !== 'schema:image' && property !== 'rezics:galleryImage')
          throw new OnDemandInputError('Choose schema:image or rezics:galleryImage.');
        const idempotencyKey = required('key');
        const request = (await readJson(required('request'), options.signal)) as ImageProposal['request'];
        const token = accountToken();
        const output = await submitImageProposal(
          {
            request,
            property,
            idempotencyKey,
            ...(values.role !== undefined ? { role: values.role } : {}),
            ...(values.ratio !== undefined ? { aspectRatio: values.ratio } : {}),
            ...(values['focus-x'] !== undefined ? { focusX: values['focus-x'] } : {}),
            ...(values['focus-y'] !== undefined ? { focusY: values['focus-y'] } : {}),
            ...(values.zoom !== undefined ? { zoom: values.zoom } : {}),
          },
          { apiOrigin, token: async () => token, ...requestOptions },
        );
        return json(output, output.kind === 'proposed-awaiting-review' ? 0 : 1);
      }
      case 'place-acquire': {
        const externalId = required('item');
        const selection = values.languages === undefined ? {} : { languages: required('languages').split(',') };
        if (values.file === undefined)
          return json(await acquireWikidataPlace(externalId, { ...selection, ...requestOptions }));
        const text = decodeRecord(await readRecordFile(required('file'), options.signal));
        return json(readWikidataPlace({ externalId, text, ...selection }));
      }
      case 'place-submit':
      case 'place-boundary-submit': {
        const apiOrigin = required('api');
        const subjectId = required('subject');
        const idempotencyKey = required('key');
        const token = accountToken();
        const snapshot = await readJson(required('snapshot'), options.signal);
        const transport = { apiOrigin, token: async () => token, ...requestOptions };
        const output =
          command === 'place-submit'
            ? await submitPlaceProposal(
                { subjectId, snapshot: snapshot as WikidataPlaceRecord, idempotencyKey },
                transport,
              )
            : await submitPlaceBoundary({ subjectId, boundary: snapshot, idempotencyKey }, transport);
        return json(output, output.kind === 'proposed-awaiting-review' ? 0 : 1);
      }
      default:
        throw new OnDemandInputError('Unknown command. Use --help.');
    }
  } catch (error) {
    if (options.signal?.aborted) return { exitCode: 1, stderr: 'Operation interrupted.\n' };
    if (error instanceof OnDemandInputError) return { exitCode: 2, stderr: `${error.message}\n` };
    return { exitCode: 1, stderr: 'On-demand import failed.\n' };
  }
}

if (import.meta.main) {
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  try {
    const output = await runOnDemandCli(process.argv.slice(2), { signal: controller.signal });
    if (output.stdout) process.stdout.write(output.stdout);
    if (output.stderr) process.stderr.write(output.stderr);
    process.exitCode = output.exitCode;
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
}
