// The same planning and file APIs serve a terminal, the Web application and automation.
import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { createKernelClient } from '@rezics/client';
import { catalogueWebUrl } from '@rezics/definitions/contract';
import {
  catalogueSnapshot,
  readPackagePlan,
  readCatalogueFiles,
  type CatalogueRequest,
} from '../../packages/distribution/src/catalogue.ts';
import { kernelCatalogue, subjectIdPattern } from '../../packages/distribution/src/kernel.ts';
import { distributionManifest } from '../../packages/distribution/src/manifest.ts';
import { solvePackages, type PackageLock } from '../../packages/distribution/src/solver.ts';
import { downloadVerifiedBytes, groupArtifacts } from '../../packages/distribution/src/artifacts.ts';

const option = { type: 'string' } as const,
  many = { ...option, multiple: true } as const,
  flag = { type: 'boolean' } as const;
const { values: args } = parseArgs({
  options: {
    api: option,
    demo: flag,
    id: many,
    context: option,
    language: option,
    optional: option,
    replacements: flag,
    present: many,
    locked: option,
    files: flag,
    manifest: flag,
    source: many,
    sha256: option,
    output: option,
    solve: option,
  },
});

async function input(path: string) {
  const file = path === '-' ? Bun.stdin : Bun.file(path);
  if (file.size > 4 * 1024 * 1024) throw new Error('Input exceeds 4 MiB.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of file.stream()) {
    size += chunk.byteLength;
    if (size > 4 * 1024 * 1024) throw new Error('Input exceeds 4 MiB.');
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
}
function uuid(value: string) {
  if (!subjectIdPattern.test(value)) throw new Error('Expected a Subject ID.');
  return value;
}

async function plan() {
  if (args.solve) {
    if (Object.keys(args).length !== 1) throw new Error('Use --solve alone with a request file or -.');
    return solvePackages(await input(args.solve));
  }
  const origin = catalogueWebUrl(args.api);
  if (args.demo ? args.api !== undefined : !origin || origin.pathname !== '/' || origin.search || origin.hash)
    throw new Error('Choose --demo or a bare Kernel origin with --api.');
  const optional = args.optional ?? 'none';
  if (!['none', 'recommended', 'all'].includes(optional)) throw new Error('Choose none, recommended or all.');
  if (args.demo && args.context) throw new Error('The demo uses the fixture context.');
  const ids = (args.id ?? []).map(uuid);
  if (!ids.length && args.demo)
    ids.push(args.files ? '0193d000-0000-7000-8000-000000000401' : '0193d000-0000-7000-8000-000000000417');
  const options = {
    language: args.language ?? 'en',
    ...(args.context ? { context: uuid(args.context) } : {}),
    signal: AbortSignal.timeout(30_000),
    optional: optional as 'none' | 'recommended' | 'all',
  };
  const reader = args.demo
    ? catalogueSnapshot(
        (await import('../../apps/web/src/kernel/fixtures/game-showcase.ts')).gameSubjects.map((row) => ({
          ...row,
          label: row.labels[options.language] ?? row.labels.en ?? row.id,
        })),
        true,
      )
    : kernelCatalogue(createKernelClient(origin!.origin), options);
  if (args.files) {
    if (ids.length !== 1 || args.present || args.locked || args.replacements || args.optional || args.manifest)
      throw new Error('Choose one file, asset or package Subject without solver options.');
    const item = await reader.get(ids[0]!);
    if (!item) throw new Error('Subject unavailable.');
    const evidence = await readCatalogueFiles(reader, item);
    if (!args.output && !args.sha256 && !args.source) return evidence;
    if (args.demo || !args.output || !args.source?.length || !args.sha256 || !/^[a-fA-F0-9]{64}$/.test(args.sha256))
      throw new Error('Saving requires a live record, --output, --sha256 and explicitly reviewed --source URLs.');
    if (evidence.partial) throw new Error('File evidence is incomplete. Read the exact file before saving.');
    const digest = args.sha256.toLowerCase();
    const requested = args.source;
    const matches = evidence.files.filter((file) =>
      requested.every((url) => file.locations.some((location) => location.url === url)),
    );
    const subject = matches[0];
    if (!subject || matches.length !== 1)
      throw new Error('Choose locations on one exact Subject. Use its file ID if several Subjects match.');
    const choices = requested.map((url) => {
      const claims = subject.locations.filter((location) => location.url === url);
      const location = claims[0];
      if (
        !location ||
        location.status !== 'complete' ||
        claims.some((row) => row.status !== 'complete' || row.sha256 !== digest || row.size !== location.size)
      )
        throw new Error('A chosen location is unavailable or its byte evidence has changed.');
      return { url, sha256: digest, size: location.size };
    });
    const [artifact] = groupArtifacts(choices);
    if (!artifact) throw new Error('No verified source.');
    const { bytes, source } = await downloadVerifiedBytes(artifact, { maxBytes: 256 * 1024 ** 2 });
    await writeFile(args.output, bytes, { flag: 'wx', mode: 0o600 });
    return {
      id: subject.id,
      revision: subject.revision,
      file: args.output,
      size: bytes.byteLength,
      sha256: digest,
      source,
    };
  }
  if (args.output || args.source || args.sha256) throw new Error('A package plan never downloads files. Use --files.');
  const external = args.present?.map((text) => {
    const [id, ...label] = text.split('=');
    return { packageId: uuid(id!), ...(label.length ? { version: label.join('=') } : {}) };
  });
  const lock: PackageLock | undefined = args.locked ? await input(args.locked) : undefined;
  if (
    args.locked !== undefined &&
    (!lock || lock.version !== 1 || !Array.isArray(lock.releases) || lock.releases.length > 128)
  )
    throw new Error('Invalid package lock.');
  const request: CatalogueRequest = {
    ids,
    external,
    optional: options.optional,
    allowReplacements: !!args.replacements,
    ...(lock
      ? { pins: lock.releases.map((row) => ({ packageId: uuid(row.packageId), releaseId: uuid(row.releaseId) })) }
      : {}),
  };
  const report = await readPackagePlan(reader, request);
  if (lock && report.result.status === 'resolved') {
    const releases = report.result.lock.releases;
    if (
      lock.releases.length !== releases.length ||
      !releases.every(({ packageId, releaseId }) =>
        lock.releases.some((row) => row.packageId === packageId && row.releaseId === releaseId),
      )
    )
      throw new Error('The selected releases differ from the reviewed lock.');
  }
  return args.manifest && report.result.lock
    ? { ...report, manifest: await distributionManifest(reader, report) }
    : report;
}
const report = await plan();
console.log(JSON.stringify(report, null, 2));
const outcome = 'result' in report ? report.result.status : 'status' in report ? report.status : undefined;
if (outcome && outcome !== 'resolved') process.exitCode = 2;
