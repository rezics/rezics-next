import { minecraftDownloadSummary } from '@rezics/launcher-contract';
import { checksum, type MinecraftFolder, Version } from '@xmcl/core';
import { download } from '@xmcl/file-transfer';
import {
  createDefaultNodeInstallRuntime,
  executeInstallManifest,
  type InstallFile,
  type MinecraftVersionBaseInfo,
} from '@xmcl/installer';
import { randomUUID } from 'node:crypto';
import { rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { type Dispatcher, interceptors } from 'undici/index.js';
import { checkLocalDirectory, fileInfo, pathnameId, writeJson } from './storage.ts';

type Download = { url: string; sha1: string; size?: number };
type Receipt = {
  officialUrl: string;
  requestedUrl: string;
  source: 'bmclapi' | 'official' | 'maven-central';
  sha1: string;
};

const bmclapi = 'https://bmclapi2.bangbang93.com';
// Only redirects for the requested Maven coordinate may use these CERNET mirrors.
const mavenMirrors = new Set([
  'https://mirrors.cernet.edu.cn',
  'https://mirrors.ustc.edu.cn',
  'https://mirrors.nju.edu.cn',
  'https://mirror.nju.edu.cn',
  'https://mirrors.lzu.edu.cn',
  'https://mirror.nyist.edu.cn',
  'https://mirror.sjtu.edu.cn',
]);
const routes = [
  ['https://piston-data.mojang.com/', ''],
  ['https://launcher.mojang.com/', ''],
  ['https://resources.download.minecraft.net/', 'assets/'],
  ['http://resources.download.minecraft.net/', 'assets/'],
  ['https://libraries.minecraft.net/', 'maven/', 'libraries/'],
  ['http://libraries.minecraft.net/', 'maven/', 'libraries/'],
  ['https://maven.fabricmc.net/', 'maven/'],
  ['https://maven.minecraftforge.net/', 'maven/'],
  ['https://files.minecraftforge.net/maven/', 'maven/'],
  ['http://files.minecraftforge.net/maven/', 'maven/'],
  ['https://maven.neoforged.net/releases/', 'maven/'],
] as const;

function mirrorUrls(address: string) {
  // Each prefix includes the entire origin and a trailing slash. Never forward signed URLs or credentials.
  if (!address || /[?#]/u.test(address)) return [];
  for (const [prefix, ...paths] of routes) {
    if (!address.startsWith(prefix)) continue;
    const relative = address.slice(prefix.length);
    if (!relative || relative.startsWith('/') || new URL(address).href !== address) return [];
    return paths.map((path) => bmclapi + '/' + path + relative);
  }
  return [];
}

export class MinecraftDownloads {
  private readonly dispatcher: Dispatcher;
  private readonly mirror?: Dispatcher;
  private announced = false;
  private readonly receipts: Receipt[] = [];

  constructor(
    connection: Dispatcher,
    readonly signal: AbortSignal,
    readonly summary = minecraftDownloadSummary('official'),
    private readonly report?: () => Promise<void>,
  ) {
    const redirect = interceptors.redirect({ maxRedirections: 5 });
    this.dispatcher = connection.compose(redirect);
    if (summary.preferred === 'bmclapi') this.mirror = connection;
  }

  private mirrorDispatcher(connection: Dispatcher, source: string, sha1: string) {
    if (!this.announced) {
      this.announced = true;
      process.stderr.write('Minecraft download mirror provided by BMCLAPI (https://bmclapi2.bangbang93.com).\n');
    }
    const original = new URL(source).pathname;
    const mavenPath = original.startsWith('/maven/') ? '/bmclapi/' + original.slice('/maven/'.length) : undefined;
    // The inner interceptor sees every hop, including subsequent XMCL range requests.
    return connection.compose(
      (dispatch) => (options, handler) => {
        const origin = String(options.origin);
        const path = options.path.split('?', 1)[0];
        if (
          (origin === bmclapi && path === original) ||
          (mavenPath && mavenMirrors.has(origin) && path === mavenPath) ||
          (/^https:\/\/bmclapi\d{1,2}\.sakura\.sld\.tw$/u.test(origin) && path === '/download/' + sha1)
        ) {
          return dispatch(options, handler);
        }
        throw new Error('Unexpected Minecraft mirror redirect.');
      },
      interceptors.redirect({ maxRedirections: 5 }),
    );
  }

  async installFiles(files: InstallFile[]) {
    const { dispatcher, signal } = this;
    await executeInstallManifest(
      { schemaVersion: 1, tasks: [{ id: 'download', type: 'files', files }] },
      createDefaultNodeInstallRuntime({ dispatcher, signal }),
      { signal },
    );
  }

  async version(listed: MinecraftVersionBaseInfo, folder: MinecraftFolder) {
    // Only the original version document supplies the client location and checksum.
    const sha1 = /^\/v1\/packages\/([a-f\d]{40})\//u.exec(new URL(listed.url).pathname)?.[1];
    if (!sha1) throw new Error('Minecraft did not supply a version document checksum.');
    await this.install({ url: listed.url, sha1 }, folder.getVersionJson(listed.id), { metadata: true });
    this.signal.throwIfAborted();
    const version = await Version.parse(folder, listed.id);
    const client = version.downloads.client;
    if (!client) throw new Error('Minecraft did not supply a client download.');
    await this.install(client, folder.getVersionJar(listed.id));
    return version;
  }

  async install(
    { url, sha1, size }: Download,
    destination: string,
    { fallbacks = [], metadata = false }: { fallbacks?: string[]; metadata?: boolean } = {},
  ) {
    this.signal.throwIfAborted();
    if (!/^[a-f\d]{40}$/u.test(sha1)) throw new Error('Minecraft supplied an invalid file checksum.');
    const file = await fileInfo(destination);
    const expectedSize = size !== undefined && size >= 0 ? size : undefined;
    if (
      file?.isFile() &&
      (expectedSize === undefined || file.size === expectedSize) &&
      (await checksum(destination, 'sha1')) === sha1
    ) {
      if (!metadata) this.summary.cached++;
      return;
    }

    const alternatives = !metadata && this.mirror ? mirrorUrls(url) : [];
    let mirrorMismatch = false;
    const staged = join(dirname(destination), `.rezics-${randomUUID()}.part`);
    let failure: unknown;
    try {
      for (const source of new Set([...alternatives, url, ...fallbacks])) {
        if (!source) continue;
        this.signal.throwIfAborted();
        const mirrored = alternatives.includes(source);
        // Publish the first request and fallback promptly. Later counts travel with batch progress.
        if (source === alternatives[0] && ++this.summary.mirrorAttempts === 1) await this.report?.();
        if (alternatives.length && source === url && ++this.summary.mirrorFallbacks === 1) await this.report?.();
        this.signal.throwIfAborted();
        try {
          // Use a fresh file handle per source so a shorter retry cannot retain bytes from a failed response.
          await download({
            url: source,
            destination: staged,
            dispatcher: mirrored && this.mirror ? this.mirrorDispatcher(this.mirror, source, sha1) : this.dispatcher,
            ...(mirrored && { headers: { 'user-agent': 'REZICS-Launcher' } }),
            signal: this.signal,
            expectedTotal: expectedSize,
          });
          if (
            (await checksum(staged, 'sha1')) !== sha1 ||
            (expectedSize !== undefined && (await fileInfo(staged))?.size !== expectedSize)
          ) {
            if (mirrored && !mirrorMismatch) {
              mirrorMismatch = true;
              this.summary.mirrorMismatches++;
            }
            throw new Error('Minecraft file differs from its published checksum or size.');
          }
        } catch (error) {
          this.signal.throwIfAborted();
          failure = error;
          continue;
        }
        this.signal.throwIfAborted();
        await rename(staged, destination);
        if (metadata) return;
        const verified = mirrored ? 'bmclapi' : source === url ? 'official' : 'mavenCentral';
        this.summary[verified]++;
        if (alternatives.length) {
          this.receipts.push({
            officialUrl: url,
            requestedUrl: source,
            source: verified === 'mavenCentral' ? 'maven-central' : verified,
            sha1,
          });
        }
        if (this.summary[verified] === 1) await this.report?.();
        return;
      }
      throw new Error('A Minecraft file could not be downloaded with its published checksum.', { cause: failure });
    } finally {
      await rm(staged, { force: true });
    }
  }

  async batch(files: { download: Download; destination: string }[], report?: (completed: number) => Promise<void>) {
    for (let start = 0; start < files.length; start += 32) {
      this.signal.throwIfAborted();
      const batch = files.slice(start, start + 32);
      const results = await Promise.allSettled(
        batch.map(({ download, destination }) => this.install(download, destination)),
      );
      for (const result of results) if (result.status === 'rejected') throw result.reason;
      if (report) await report(start + batch.length);
      else await this.report?.();
    }
  }

  async saveReceipts(resources: string, attemptId: string, version: string) {
    if (!this.receipts.length) return;
    const directory = join(resources, 'mirror-receipts');
    await checkLocalDirectory(directory, 'Minecraft mirror receipts');
    await writeJson(join(directory, `${pathnameId(attemptId)}.json`), {
      profile: 'bmclapi',
      version,
      transfers: this.receipts,
    });
  }
}
