import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, lstatSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  channels,
  compare,
  path,
  releasePage,
  repository,
  tag,
  validateRelease,
  verifyIndex,
  type ApplicationRelease,
  type Envelope,
  type Product,
  type Track,
} from '../../packages/updater/src/index.ts';
import { current, download } from '../../packages/updater/src/client.ts';
import { acquireLock, productionRoot, requirePublishedTool } from './operator.ts';
import { nativeBuild } from './native-build.ts';
import { issue, signed } from './app-sign.ts';
import { read, repository as sourceRepo, run } from './runtime.ts';

export const applicationUsage = `Installed applications (browser or vault)
bun run release status <product>
bun run release build <product> [--timeout-seconds N]
bun run release plan <product> <directory> --channel beta|nightly [--preview]
bun run release publish <product> <directory> --channel beta|nightly [--preview] --approve
bun run release promote <product> --channel stable --approve
bun run release withdraw|renew <product> --channel stable|beta|nightly --approve`;

const api = 'repos/' + repository;
const ghRelease = (...args: string[]) => run(['gh', 'release', ...args, '--repo', repository]);
const same = (a: Envelope, b: Envelope) => a.payload === b.payload && a.signature === b.signature;

async function head(product: Product, channel: Track) {
  const endpoint = api + '/contents' + path(product, channel);
  const { content, sha } = JSON.parse(run(['gh', 'api', endpoint + '?ref=main']));
  const envelope: Envelope = JSON.parse(Buffer.from(content, 'base64').toString());
  if (!same(envelope, await download(product, channel)))
    throw Error('Resolve the pending distribution workflow before advancing this channel');
  // An expired, authenticated head may be renewed. Clients never accept it.
  const prior = await verifyIndex(
    envelope,
    product,
    channel,
    Math.min(Date.now(), JSON.parse(envelope.payload).expires - 1),
  );
  return { prior, endpoint, sha };
}

function source(product: Product, r: ApplicationRelease, branch: 'main' | 'dev') {
  const state = run(['gh', 'api', 'repos/' + sourceRepo + '/compare/' + r.source + '...' + branch, '--jq', '.status']);
  if (!['identical', 'ahead'].includes(state)) throw Error('Source must have landed on ' + branch);
  const file = (name: string) => run(['git', 'show', r.source + ':' + name]);
  const version = JSON.parse(file('apps/' + product + '/package.json')).version;
  if (
    version !== r.version ||
    (product === 'vault' && JSON.parse(file('apps/vault/src-tauri/tauri.conf.json')).version !== version)
  )
    throw Error('Source and application versions differ');
  if (product === 'browser' && file('browser/chromium.pin') !== r.chromium)
    throw Error('Chromium revision differs from source');
}

async function candidate(product: Product, dir: string, preview: boolean): Promise<ApplicationRelease> {
  const input = read(join(dir, 'candidate.json'));
  if (input.product !== product || input.qualified !== !preview)
    throw Error(
      preview
        ? 'Expected an unqualified testing candidate for ' + product
        : 'Expected a qualified candidate for ' + product,
    );
  const r: ApplicationRelease = input.release;
  validateRelease(product, r);
  const assets = [];
  for (const { name, platform, bytes, sha256 } of r.assets) {
    const file = join(dir, name);
    const stat = lstatSync(file);
    if (
      !stat.isFile() ||
      stat.size !== bytes ||
      ['manifest.json', 'candidate.json', 'notes.md'].includes(name.toLowerCase())
    )
      throw Error('Unexpected release file ' + name);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    if (hash.digest('hex') !== sha256) throw Error('Digest mismatch on ' + name);
    assets.push({ name, platform, bytes, sha256 });
  }
  const notes = lstatSync(join(dir, 'notes.md'));
  if (!notes.isFile() || !notes.size) throw Error('Supply the public release notes');
  // Never upload arbitrary candidate fields, local build paths or evidence.
  return {
    version: r.version,
    source: r.source,
    ...(preview ? { preview: true as const } : {}),
    ...(r.summary ? { summary: r.summary } : {}),
    ...(product === 'browser' ? { chromium: r.chromium! } : {}),
    assets,
  };
}

type Remote = {
  draft: boolean;
  immutable: boolean;
  prerelease: boolean;
  tag_name: string;
  assets: { name: string; size: number; digest: string; state: string }[];
};
function inspect(name: string) {
  const id = ghRelease('view', name, '--json', 'databaseId', '--jq', '.databaseId');
  return JSON.parse(run(['gh', 'api', api + '/releases/' + id])) as Remote;
}

function publishAssets(product: Product, r: ApplicationRelease, dir?: string) {
  const name = tag(product, r.version);
  const title =
    'REZICS ' +
    product[0]!.toUpperCase() +
    product.slice(1) +
    ' ' +
    r.version +
    (r.preview ? ' · Testing preview' : '');
  console.error('Signing release manifest', product, r.version);
  const manifest =
    JSON.stringify(signed(product, JSON.stringify({ schema: 'rezics.release.v1', product, release: r }))) + '\n';
  console.error('Publishing and verifying installers', product, r.version);
  const files = [
    ...r.assets,
    {
      name: 'manifest.json',
      bytes: Buffer.byteLength(manifest),
      sha256: createHash('sha256').update(manifest).digest('hex'),
    },
  ];
  function verify(remote: Remote) {
    if (
      remote.tag_name !== name ||
      remote.assets.length !== files.length ||
      !files.every((file) =>
        remote.assets.some(
          (asset) =>
            asset.name === file.name &&
            asset.size === file.bytes &&
            asset.state === 'uploaded' &&
            asset.digest === 'sha256:' + file.sha256,
        ),
      )
    )
      throw Error('Release assets differ. Inspect the draft before retrying.');
  }
  let remote: Remote;
  try {
    remote = inspect(name);
  } catch (error) {
    if (!dir) throw error;
    const temp = resolve(import.meta.dir, '../../.temp');
    mkdirSync(temp, { recursive: true });
    const work = mkdtempSync(join(temp, 'publish-'));
    try {
      const file = join(work, 'manifest.json');
      writeFileSync(file, manifest);
      ghRelease(
        'create',
        name,
        '--target',
        'main',
        '--draft',
        '--prerelease',
        '--latest=false',
        '--title',
        title,
        '--notes-file',
        join(dir, 'notes.md'),
        file,
        ...r.assets.map((a) => join(dir, a.name)),
      );
    } finally {
      rmSync(work, { force: true, recursive: true });
    }
    remote = inspect(name);
  }
  verify(remote);
  if (dir && remote.draft) {
    ghRelease(
      'edit',
      name,
      '--title',
      title,
      '--notes-file',
      join(dir, 'notes.md'),
      '--draft=false',
      '--prerelease',
      '--latest=false',
    );
    remote = inspect(name);
    verify(remote);
  }
  if (remote.draft || !remote.immutable) throw Error('Require a published immutable GitHub release');
  if (!dir && remote.prerelease) {
    ghRelease('edit', name, '--prerelease=false', '--latest=false');
    remote = inspect(name);
    verify(remote);
    if (remote.prerelease || remote.draft || !remote.immutable) throw Error('Promotion incomplete');
  }
  console.log(releasePage(product, r.version));
}

async function deliver(
  product: Product,
  channel: Track,
  action: string,
  head: { endpoint: string; sha: string },
  document: Envelope,
) {
  const payload = {
    message:
      'RELEASE-01 ' + action + ' ' + product + ' ' + channel + ' revision ' + JSON.parse(document.payload).revision,
    branch: 'main',
    sha: head.sha,
    content: Buffer.from(JSON.stringify(document) + '\n').toString('base64'),
  };
  try {
    execFileSync('gh', ['api', '--method', 'PUT', head.endpoint, '--input', '-'], {
      input: JSON.stringify(payload),
      stdio: ['pipe', 'ignore', 'pipe'],
      timeout: 60000,
    });
  } catch {
    throw Error('Channel commit failed. Check distribution write access and concurrent publications.');
  }
  for (let tries = 0; tries < 30; tries++) {
    await Bun.sleep(3000);
    const live = await download(product, channel).catch(() => null);
    if (live && same(live, document)) {
      console.log('Verified', product, channel, 'revision', (await verifyIndex(live, product, channel)).revision);
      return;
    }
  }
  throw Error('Committed. Check or rerun delivery at https://github.com/' + repository + '/actions');
}

async function operatorStep<T>(stage: string, work: () => T | Promise<T>): Promise<T> {
  console.error(stage);
  try {
    return await work();
  } catch {
    throw Error(stage + ' failed. Check the operator profile and signing setup.');
  }
}

export async function applications(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      approve: { type: 'boolean' },
      preview: { type: 'boolean' },
      channel: { type: 'string' },
      'timeout-seconds': { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) return console.log(applicationUsage);
  const [action, app, directory] = positionals;
  const product = app as Product;
  if (action !== 'build' && values['timeout-seconds'] !== undefined) throw Error(applicationUsage);
  if (action === 'status' || action === 'build') {
    if (values.channel || values.approve || values.preview || positionals.length !== 2) throw Error(applicationUsage);
    if (action === 'build') return nativeBuild(product, values['timeout-seconds']);
    for (const channel of channels) {
      const index = await current(product, channel);
      console.log(
        product,
        channel,
        index.release?.version ?? 'empty',
        'revision',
        index.revision,
        'expires',
        new Date(index.expires).toISOString(),
      );
    }
    return;
  }
  const channel = values.channel as Track;
  const stage = action === 'publish' || action === 'plan';
  if (
    !action ||
    !channels.includes(channel) ||
    (!stage && !['promote', 'renew', 'withdraw'].includes(action)) ||
    positionals.length !== (stage ? 3 : 2) ||
    (stage && channel === 'stable') ||
    (!stage && values.preview) ||
    (action === 'promote' && channel !== 'stable') ||
    (action === 'plan' ? values.approve : !values.approve)
  )
    throw Error(applicationUsage);
  if (action !== 'plan') {
    const root = await operatorStep('Preparing operator credentials', productionRoot);
    if (!acquireLock(root, true)) return;
    requirePublishedTool();
  }
  console.error('Checking distribution channel', product, channel);
  const base = await head(product, channel);
  let release = base.prior.release;
  let dir: string | undefined;
  if (stage) {
    dir = resolve(directory!);
    release = await candidate(product, dir, values.preview === true);
    source(product, release, 'dev');
  } else if (action === 'promote') {
    release = (await current(product, 'beta')).release;
    if (!release) throw Error('No beta to promote');
    if (release.preview) throw Error('Testing previews cannot be promoted. Qualify a new version first.');
    source(product, release, 'main');
  } else if (action === 'withdraw') {
    if (!release) throw Error('Channel is already empty');
    release = null;
  }
  if (release && action !== 'renew' && base.prior.highest && compare(release.version, base.prior.highest) <= 0)
    throw Error('Advance the version beyond ' + base.prior.highest);
  if (action === 'plan') return console.log(JSON.stringify({ product, channel, release }, null, 2));
  console.error('Signing channel index', product, channel);
  const next = await issue(product, channel, base.prior, release);
  if (release && action !== 'renew') publishAssets(product, release, dir);
  console.error('Publishing channel and waiting for public delivery', product, channel);
  await deliver(product, channel, action, base, next);
}
