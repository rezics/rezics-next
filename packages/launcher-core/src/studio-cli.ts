import { maxGameSubmissionBytes } from '@rezics/launcher-contract';
import { readFileSync, statSync } from 'node:fs';
import { api, response, transport, UsageError, writeOptions } from './registry-http.ts';

const usage = `bun run studio <command>
  inspect SUBMISSION_JSON
  member MEMBER_JSON
  submit SUBMISSION_JSON
  approve SUBMISSION_JSON ACCOUNT_ID
  find TITLE_PREFIX [CURSOR]
  review PACKAGE_ID RELEASE_ID
  audit PACKAGE_ID RELEASE_ID [CURSOR]
  bind BINDING_JSON
  channel PACKAGE_ID stable|preview|test
  change CHANNEL_JSON
  observe CONSENTED_STAGES_JSON
  insights BUILD_WINDOW_JSON [SECOND_BUILD_WINDOW_JSON]
Online commands use REZICS_API_ORIGIN. Private commands need REZICS_TOKEN.
Set a fresh UUID in REZICS_COMMAND_KEY for each write. Inspect the exact submission before approval.`;

type Launcher = ReturnType<typeof api>;
type Submission = Parameters<Launcher['studio']['submissions']['post']>[0];
function load<T>(file: string): T {
  if (statSync(file).size > maxGameSubmissionBytes) throw new UsageError('The metadata file is too large.');
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export async function studioCommand([command, a, b, c, ...rest]: string[]): Promise<unknown> {
  if (command === 'help' || command === '--help') return usage;
  if (!a || rest.length || (c !== undefined && command !== 'audit')) throw new UsageError(usage);
  if (command === 'inspect' || command === 'submit' || command === 'approve') {
    const { package: pkg, release } = load<Submission>(a);
    if (
      !pkg.subjectId ||
      pkg.kind !== 'native-game' ||
      release.packageId !== pkg.id ||
      !release.artifacts.length ||
      (command === 'approve' ? !b : b !== undefined)
    )
      throw new UsageError(usage);
    if (command === 'inspect') return { package: pkg, release };
    if (command === 'submit') return response(api().studio.submissions.post({ package: pkg, release }, writeOptions()));
    if (!b) throw new UsageError(usage);
    return response(
      api().packages({ packageId: pkg.id }).releases.post({ package: pkg, release, submittedBy: b }, writeOptions()),
    );
  }
  if (command === 'insights') {
    type Window = NonNullable<Parameters<Launcher['studio']['insights']['get']>[0]>['query'];
    const windows = [load<Window>(a), ...(b ? [load<Window>(b)] : [])];
    const studio = api().studio;
    return Promise.all(windows.map((query) => response(studio.insights.get({ query, fetch: transport() }))));
  }
  if (command === 'find') {
    return response(
      api(false).packages.get({
        query: { kind: 'native-game', q: a, ...(b ? { cursor: b } : {}) },
        fetch: transport(),
      }),
    );
  }
  if (command === 'channel' && (b === 'stable' || b === 'preview' || b === 'test')) {
    return response(api(false).packages({ packageId: a }).channels({ channel: b }).get({ fetch: transport() }));
  }
  if (command === 'review' && b) {
    const route = api(false).packages({ packageId: a });
    const [pkg, release] = await Promise.all([
      response(route.get({ fetch: transport() })),
      response(route.releases({ releaseId: b }).get({ fetch: transport() })),
    ]);
    return { package: pkg, release };
  }
  if (command === 'audit' && b) {
    return response(
      api()
        .packages({ packageId: a })
        .releases({ releaseId: b })
        .reviews.get({
          query: c ? { cursor: c } : {},
          fetch: transport(),
        }),
    );
  }
  if (b !== undefined) throw new UsageError(usage);
  if (command === 'member') return response(api().studio.members.post(load(a), writeOptions()));
  if (command === 'observe') return response(api().studio.observations.post(load(a), writeOptions()));
  if (command === 'change') return response(api().studio.channels.post(load(a), writeOptions()));
  if (command === 'bind') return response(api().studio.bindings.post(load(a), writeOptions()));
  throw new UsageError(usage);
}

if (import.meta.main) {
  try {
    const result = await studioCommand(process.argv.slice(2));
    console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(
      error instanceof UsageError
        ? error.message
        : 'Check the input, credentials and API connection. Retry uncertain writes with the same key.',
    );
    process.exitCode = 1;
  }
}
