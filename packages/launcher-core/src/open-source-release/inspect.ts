import { artifactSources } from '@rezics/distribution/artifacts';
import { maxGameSubmissionBytes } from '@rezics/launcher-contract';
import { constants } from 'node:fs';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as v from 'valibot';
import { openSourceArtifactSchema } from '../catalog.ts';
import { gameFiles, gameIndex, matchesGameFile, stageGameArchive } from './game-files.ts';
import { downloadGame, partialInfo } from './partial.ts';
import { repairGameBlocks, reuseGameBlocks, verifiedGameFile } from './reuse.ts';

async function loadArchive(archive: string, pin: string) {
  const descriptor = await partialInfo(pin);
  if (!descriptor || descriptor.size > BigInt(maxGameSubmissionBytes))
    throw new Error('Choose one game:pack JSON output file.');
  const artifact = v.parse(openSourceArtifactSchema, JSON.parse(await readFile(pin, 'utf8')));
  if (!artifact.payload) throw new Error('Choose a game ZIP with a file index.');
  artifactSources(artifact);
  artifactSources(artifact.payload);
  const index = archive + '.index';
  if (!(await matchesGameFile(index, artifact.payload)))
    throw new Error('The file index differs from the pinned version.');
  return { archive, index, artifact: { ...artifact, payload: artifact.payload } };
}

// Exercise the same range planner, block verifier and installer as Library. The only origin
// is the selected local ZIP. Never request its published URLs or execute the extracted game.
export async function inspectGame(archive: string, pin: string, previous?: { archive: string; pin: string }) {
  const { index, artifact } = await loadArchive(archive, pin);
  const prior = previous && (await loadArchive(previous.archive, previous.pin));
  if (prior && (prior.artifact.platform !== artifact.platform || prior.artifact.arch !== artifact.arch))
    throw new Error('Compare builds for the same platform and architecture.');
  if (!(await matchesGameFile(archive, artifact))) throw new Error('The ZIP differs from the pinned version.');
  const work = await mkdtemp(join(dirname(resolve(archive)), '.game-inspect-'));
  let requests = 0,
    fetchedBytes = 0,
    reusedBytes = 0,
    files = 0,
    installedBytes = 0;
  try {
    await copyFile(index, join(work, gameIndex), constants.COPYFILE_EXCL);
    const local = Bun.file(archive);
    const fetcher = (async (_url, init) => {
      const range = new Headers(init?.headers).get('range');
      const match = range?.match(/^bytes=(\d+)-(\d*)$/u);
      const start = Number(match?.[1] ?? 0);
      const end = match?.[2] ? Number(match[2]) + 1 : artifact.size;
      if ((range && !match) || start >= end || end > artifact.size) throw new Error('Unexpected range requested.');
      requests++;
      return new Response(local.slice(start, end), {
        status: match ? 206 : 200,
        headers: {
          'Content-Length': String(end - start),
          ...(match && { 'Content-Range': 'bytes ' + start + '-' + (end - 1) + '/' + artifact.size }),
        },
      });
    }) as typeof fetch;
    let verified = archive;
    if (prior) {
      verified = join(work, verifiedGameFile);
      await downloadGame(verified, undefined, artifact, fetcher, {
        receiveBytes: async (bytes) => {
          fetchedBytes += bytes;
        },
        repair: (handle, replace) => repairGameBlocks(index, artifact, handle, replace),
        reuse: (file) =>
          reuseGameBlocks(file, index, artifact, prior, fetcher, (bytes) => {
            reusedBytes += bytes;
          }),
      });
    }
    await stageGameArchive(verified, work, artifact);
    for await (const file of gameFiles(work, artifact)) {
      files++;
      installedBytes += file.size;
    }
    const indexBytes = artifact.payload.size;
    return {
      platform: artifact.platform,
      arch: artifact.arch,
      files,
      installedBytes,
      archiveBytes: artifact.size,
      indexBytes,
      sha256: artifact.sha256,
      ...(prior && {
        update: {
          previousSha256: prior.artifact.sha256,
          archiveRequests: requests,
          archiveBytesFetched: fetchedBytes,
          archiveBytesReused: reusedBytes,
          transferBytes: indexBytes + fetchedBytes,
          stagedBytes: artifact.size + indexBytes + installedBytes,
        },
      }),
    };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [archive, pin, before, prior, ...rest] = process.argv.slice(2);
  if (!archive || !pin || !!before !== !!prior || rest.length) {
    console.error('bun run game:inspect GAME.zip BUILD.json [PREVIOUS.zip PREVIOUS.json]');
    process.exitCode = 2;
  } else {
    console.log(
      JSON.stringify(
        await inspectGame(archive, pin, before && prior ? { archive: before, pin: prior } : undefined),
        null,
        2,
      ),
    );
  }
}
