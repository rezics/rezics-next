/**
 * Manual metadata check only. From the repository root:
 * bun --no-env-file --no-install apps/launcher/scripts/verify-providers.ts --live
 * Append any of minecraft, modrinth, github-search or github-release to narrow the run.
 */
import { defaultFabricVersion, defaultMinecraftVersion } from '@rezics/launcher-contract';
import { fetchGitHubExtension } from '../../../packages/launcher-core/src/extensions/github.ts';
import { searchMarketplace } from '../../../packages/launcher-core/src/extensions/marketplace.ts';
import { MinecraftVersions } from '../../../packages/launcher-core/src/minecraft-versions.ts';
import { Modrinth } from '../../../packages/launcher-core/src/modrinth.ts';
import { ModrinthRequests } from '../../../packages/launcher-core/src/modrinth-requests.ts';
import { MinecraftContentCatalog } from '../../../packages/launcher-core/src/plugins/minecraft-content-catalog.ts';
import { ModrinthPackProvider } from '../../../packages/launcher-core/src/plugins/modrinth-pack-provider.ts';
import { version as launcherVersion } from '../package.json';

const groups = ['minecraft', 'modrinth', 'github-search', 'github-release'];
const metadata = [
  /^piston-meta\.mojang\.com\/mc\/game\/version_manifest_v2\.json$/u,
  /^(?:piston-meta|launchermeta)\.mojang\.com\/v1\/packages\/[a-f0-9]{40}\/[0-9.]+\.json$/u,
  /^meta\.fabricmc\.net\/v2\/versions\/loader\/[0-9.]+$/u,
  /^files\.minecraftforge\.net\/net\/minecraftforge\/forge\/(?:maven-metadata|promotions_slim)\.json$/u,
  /^maven\.neoforged\.net\/api\/maven\/versions\/releases\/net\/neoforged\/neoforge$/u,
  /^api\.modrinth\.com\/v2\/(?:search|project\/[a-zA-Z0-9]{1,32}(?:\/version)?|version\/[a-zA-Z0-9]{1,32})$/u,
  /^api\.github\.com\/(?:search\/repositories|repos\/cli\/cli\/releases\/latest)$/u,
];

class CheckFailure extends Error {}
function check(value: unknown, message: string): asserts value {
  if (!value) throw new CheckFailure(message);
}

async function run(selected: string[]) {
  const deadline = AbortSignal.timeout(90_000);
  let requests = 0;
  let failed = false;
  let stage = '';
  let status: number[] = [];
  let transportFailure: string | undefined;

  // The providers cap decoded JSON at 5 MiB (1 MiB for GitHub). Never follow a release asset or a redirect.
  const read = (async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (
      ++requests > 26 ||
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      input instanceof Request ||
      (init.method && init.method !== 'GET') ||
      init.body ||
      !metadata.some((route) => route.test(url.hostname + url.pathname))
    ) {
      transportFailure = 'Refused a request outside the public metadata check';
      throw new CheckFailure(transportFailure);
    }
    const headers = new Headers();
    const supplied = new Headers(init.headers);
    for (const name of ['accept', 'user-agent', 'x-github-api-version']) {
      const value = supplied.get(name);
      if (value) headers.set(name, value);
    }
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(15_000), ...(init.signal ? [init.signal] : [])]);
    try {
      const response = await fetch(url, { method: 'GET', headers, credentials: 'omit', redirect: 'error', signal });
      status.push(response.status);
      if (
        response.status === 429 ||
        (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
      ) {
        transportFailure = 'Rate limited. Retry after the provider resets the quota';
        const reset = response.headers.get('x-ratelimit-reset');
        if (url.hostname === 'api.github.com' && reset && /^\d{10}$/u.test(reset))
          transportFailure += ' at ' + new Date(Number(reset) * 1000).toISOString();
      }
      return response;
    } catch {
      transportFailure = signal.aborted ? 'Request timed out' : 'Network, TLS or redirect failure';
      throw new CheckFailure(transportFailure);
    }
  }) as typeof fetch;

  async function probe(name: string, work: () => Promise<object>) {
    status = [];
    transportFailure = undefined;
    stage = name;
    try {
      const result = await work();
      console.log(JSON.stringify({ name, status, ok: true, ...result }));
    } catch (error) {
      failed = true;
      // Do not print upstream payloads, request URLs, paths or raw error messages.
      const reason =
        transportFailure ?? (error instanceof CheckFailure ? error.message : 'Metadata unavailable or rejected');
      console.log(JSON.stringify({ name, stage, status, ok: false, reason }));
    }
  }

  if (selected.includes('minecraft')) {
    const versions = new MinecraftVersions(read);
    const games = new Set([defaultMinecraftVersion]);
    await probe('Minecraft releases', async () => {
      const list = await versions.listMinecraftVersions();
      const latest = list.find((entry) => entry.latest);
      check(latest && list.some((entry) => entry.id === defaultMinecraftVersion), 'Missing latest or default release');
      games.add(latest.id);
      return { releases: list.length, latest: latest.id };
    });
    for (const version of games) {
      await probe('Minecraft ' + version, async () => {
        const entry = await versions.gameMetadata(version);
        const info = (await versions.resourceJson(entry.url)) as {
          id?: unknown;
          javaVersion?: { majorVersion?: number };
        };
        const java = info.javaVersion?.majorVersion;
        check(info.id === version && Number.isSafeInteger(java), 'Unexpected release ID or Java version');
        return { java };
      });
      for (const loader of ['fabric', 'forge', 'neoforge'] as const) {
        await probe(loader + ' ' + version, async () => {
          const list = await (loader === 'fabric'
            ? versions.listFabricVersions(version)
            : loader === 'forge'
              ? versions.listForgeVersions(version)
              : versions.listNeoForgeVersions(version));
          const stable = list.find((entry) => entry.stable);
          if (version === defaultMinecraftVersion) {
            check(stable, 'No stable loader for the reference game');
            if (loader === 'fabric')
              check(
                list.some((entry) => entry.id === defaultFabricVersion),
                'Default Fabric version missing',
              );
          }
          const choice = stable ?? list[0];
          if (choice)
            await versions.select({
              name: 'Metadata check',
              version,
              loader,
              ...(loader === 'fabric'
                ? { fabricVersion: choice.id }
                : loader === 'forge'
                  ? { forgeVersion: choice.id }
                  : { neoForgeVersion: choice.id }),
            });
          return {
            entries: list.length,
            stable: stable?.id ?? null,
            recommended: list.find((entry) => entry.recommended)?.id ?? null,
            explicitSelection: choice?.id ?? null,
          };
        });
      }
    }
  }

  if (selected.includes('modrinth')) {
    const api = new ModrinthRequests(read, launcherVersion);
    await probe('Modrinth mod', async () => {
      const mods = new Modrinth(api);
      const target = { version: '1.21.1', loader: 'fabric' } as const;
      stage = 'Sodium search';
      const hits = await mods.search('sodium', target);
      check(
        hits.some(({ id }) => id === 'AANobbMI'),
        'Reference mod missing from first page',
      );
      stage = 'Compatible mod versions';
      const versions = await mods.list('AANobbMI', target);
      const first = versions[0];
      check(first, 'No matching version');
      stage = 'Exact mod version';
      const exact = await mods.exact(first.id, target);
      check(exact.project_id === 'AANobbMI' && exact.files.length, 'Unexpected mod version metadata');
      return { hits: hits.length, versions: versions.length, exact: true };
    });
    await probe('Modrinth modpack', async () => {
      // Only search and list are invoked. Neither uses a profile, archive or download folder.
      const packs = new ModrinthPackProvider('.temp/unused-provider-probe', api, {
        async inspect() {
          throw new CheckFailure('Archive inspection is outside this check');
        },
      });
      stage = 'Fabulously Optimized search';
      const hits = await packs.search('Fabulously Optimized');
      check(
        hits.items.some(({ id }) => id === '1KVo5zza'),
        'Reference pack missing from first page',
      );
      stage = 'Pack project and listed releases';
      const versions = await packs.list('1KVo5zza');
      check(versions.items.length, 'No listed pack release');
      return { hits: hits.items.length, versions: versions.items.length, more: versions.nextCursor !== null };
    });
    const catalog = new MinecraftContentCatalog(api);
    for (const kind of ['resourcepacks', 'shaderpacks'] as const) {
      await probe('Modrinth ' + kind, async () => {
        const scope = { kind, instanceId: 'metadata', gameVersion: '1.21.1', loader: 'fabric' } as const;
        stage = 'Browse by game version';
        const hits = await catalog.search(scope, '', undefined, deadline);
        const first = hits.items[0];
        check(first, 'No public projects for reference version');
        stage = 'First project and compatible releases';
        const releases = await catalog.versions(scope, first.id, undefined, deadline);
        check(releases.items.length, 'No compatible ZIP release for first project');
        return { hits: hits.items.length, versions: releases.items.length, more: releases.nextCursor !== null };
      });
    }
  }

  if (selected.includes('github-search')) {
    await probe('GitHub topic search', async () => {
      const page = await searchMarketplace('', 1, { fetch: read });
      check(!page.incomplete, 'Incomplete search results');
      return { repositories: page.items.length, more: page.more };
    });
  }
  if (selected.includes('github-release')) {
    await probe('GitHub release negative control', async () => {
      // cli/cli is a public repository with stable tags and no Launcher asset.
      try {
        await fetchGitHubExtension('https://github.com/cli/cli', { fetch: read });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === 'Choose a release with one .rezext asset or paste its exact download URL.'
        )
          return { rejectedUnrelatedRelease: true };
        throw error;
      }
      throw new CheckFailure('Unexpected extension result');
    });
  }
  if (failed) process.exitCode = 1;
}

if (import.meta.main) {
  const [flag, ...selected] = process.argv.slice(2);
  if (flag !== '--live' || !selected.every((name) => groups.includes(name))) {
    console.error('Run bun scripts/verify-providers.ts --live [minecraft] [modrinth] [github-search] [github-release]');
    process.exitCode = 2;
  } else {
    await run(selected.length ? selected : groups);
  }
}
