import { createHash } from 'node:crypto';
import { createReadStream, lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  channels,
  compare,
  path,
  repository,
  validateRelease,
  verifyIndex,
  type ApplicationRelease,
  type Envelope,
  type Product,
  type Track,
} from '../../packages/updater/src/index.ts';
import { current, download } from '../../packages/updater/src/client.ts';
import { read, repository as sourceRepo, run } from './runtime.ts';

export const applicationUsage = `Installed applications (browser or vault)
bun run release status <product>
bun run release build <product>
bun run release plan <product> <directory> --channel beta|nightly [--preview]
Publication and channel changes require rezics/ops.`;

const api = 'repos/' + repository;
export const same = (a: Envelope, b: Envelope) => a.payload === b.payload && a.signature === b.signature;

export async function head(product: Product, channel: Track) {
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

export function source(product: Product, r: ApplicationRelease, branch: 'main' | 'dev') {
  const state = run(['gh', 'api', 'repos/' + sourceRepo + '/compare/' + r.source + '...' + branch, '--jq', '.status']);
  if (!['identical', 'ahead'].includes(state)) throw Error('Source must have landed on ' + branch);
  const file = (name: string) => run(['git', 'show', r.source + ':' + name], process.env.REZICS_SOURCE);
  const version = JSON.parse(file('apps/' + product + '/package.json')).version;
  if (
    version !== r.version ||
    (product === 'vault' && JSON.parse(file('apps/vault/src-tauri/tauri.conf.json')).version !== version)
  )
    throw Error('Source and application versions differ');
  if (product === 'browser' && file('browser/chromium.pin') !== r.chromium)
    throw Error('Chromium revision differs from source');
}

export async function candidate(product: Product, dir: string, preview: boolean): Promise<ApplicationRelease> {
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

export async function applications(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      approve: { type: 'boolean' },
      preview: { type: 'boolean' },
      channel: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) return console.log(applicationUsage);
  const [action, app, directory] = positionals;
  const product = app as Product;
  if (action === 'status' || action === 'build') {
    if (values.channel || values.approve || values.preview || positionals.length !== 2) throw Error(applicationUsage);
    if (action === 'build') {
      run(
        product === 'browser'
          ? ['python3', 'browser/tools/browser.py', 'build', '--archive']
          : ['bun', 'run', '--cwd', 'apps/vault', 'tauri', 'build'],
        undefined,
        true,
      );
      return;
    }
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
  if (
    action !== 'plan' ||
    !channels.includes(channel) ||
    channel === 'stable' ||
    values.approve ||
    positionals.length !== 3
  )
    throw Error(applicationUsage);
  const base = await head(product, channel);
  const release = await candidate(product, resolve(directory!), values.preview === true);
  source(product, release, 'dev');
  if (base.prior.highest && compare(release.version, base.prior.highest) <= 0)
    throw Error('Advance the version beyond ' + base.prior.highest);
  console.log(JSON.stringify({ product, channel, release }, null, 2));
}
