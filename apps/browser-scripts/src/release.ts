import { grants, type Grant } from '@rezics/browser-sdk';
import { solvePackages, type ReleaseRef } from '@rezics/distribution/solver';
import { parse } from 'acorn';

export const fileLimit = 64 * 1024;
export const bundledNamespace = 'rezics.com';
export type Release = ReleaseRef & {
  source: string;
  namespace: string;
  name: string;
  version: string;
  author?: string;
  license?: string;
  description?: string;
  sites: string[];
  grants: Grant[];
};

function site(pattern: string) {
  const host = /^https:\/\/([a-z0-9.-]+)\/\*$/u.exec(pattern)?.[1];
  if (
    !host ||
    host.length > 253 ||
    !host.includes('.') ||
    host.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label)) ||
    !/\.[a-z][a-z0-9-]+$/u.test(host) ||
    /(^|\.)rezics\.com$/u.test(host) ||
    new URL(pattern).hostname !== host
  )
    throw new Error('Use a specific external HTTPS host such as https://example.org/* for each @match.');
  return pattern;
}

/** Parse the exact script the browser will receive. No import directives or implicit grants. */
export function readRelease(source: string): Release {
  if (new TextEncoder().encode(source).length > fileLimit) throw new Error('The script exceeds 64 KiB.');
  if (!source.isWellFormed() || /[\u0000\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(source))
    throw new Error('Remove invalid characters, directional overrides and Unicode line separators.');
  const lines = source.split(/\r\n?|\n/u);
  const end = lines.indexOf('// ==/UserScript==');
  if (
    lines[0] !== '// ==UserScript==' ||
    end < 1 ||
    !lines
      .slice(end + 1)
      .join('')
      .trim()
  )
    throw new Error('Start with a UserScript header and add JavaScript below it.');
  const fields = new Map<string, string>();
  const sites = new Set<string>();
  const requested = new Set<string>();
  for (const line of lines.slice(1, end)) {
    const match = /^\/\/\s+@(\S+)\s+(.+)$/u.exec(line);
    const key = match?.[1];
    const value = match?.[2]?.trim();
    if (!key || !value || value.length > 280) throw new Error('Each header line needs one short @field and value.');
    if (key === 'match') sites.add(site(value));
    else if (key === 'grant') {
      const grant = value.replace(/^GM_/u, 'GM.');
      if (grant !== 'none' && !Object.hasOwn(grants, grant)) throw new Error(`Unsupported grant “${value}”. See SDK.`);
      requested.add(grant);
    } else {
      if (!['name', 'namespace', 'version', 'author', 'description', 'license'].includes(key))
        throw new Error(`Unsupported @${key}. See SDK for the allowed header fields.`);
      if (fields.has(key)) throw new Error(`Use one @${key}.`);
      fields.set(key, value);
    }
  }
  const name = fields.get('name');
  const namespace = fields.get('namespace');
  const version = fields.get('version');
  if (!name || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name))
    throw new Error('Use a readable @name of up to 80 characters.');
  if (!namespace || !/^[a-z0-9][a-z0-9.-]{0,79}$/u.test(namespace))
    throw new Error('Set @namespace to a lowercase identifier such as author.example.');
  if (!version || !/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/u.test(version))
    throw new Error('Use a numeric @version such as 1.0.0.');
  if (!sites.size || sites.size > 16) throw new Error('List between 1 and 16 @match sites.');
  if (requested.delete('none') && requested.size) throw new Error('Use @grant none on its own.');
  parse(source, { ecmaVersion: 2024, sourceType: 'script' });
  return {
    packageId: namespace + '/' + name,
    releaseId: version,
    source,
    namespace,
    name,
    version,
    author: fields.get('author'),
    description: fields.get('description'),
    license: fields.get('license'),
    sites: [...sites],
    grants: [...requested] as Grant[],
  };
}

export function sameRelease(a: ReleaseRef, b: ReleaseRef) {
  return a.packageId === b.packageId && a.releaseId === b.releaseId;
}

export function newestFirst(a: Release, b: Release) {
  return b.version.localeCompare(a.version, 'en', { numeric: true });
}

function releaseChange(candidate: Release, installed?: Release) {
  if (!installed) return 'install';
  if (sameRelease(candidate, installed)) return 'current';
  return newestFirst(candidate, installed) < 0 ? 'update' : 'downgrade';
}

function requestChanges<T>(candidate: readonly T[], installed: readonly T[] = []) {
  return {
    added: candidate.filter((item) => !installed.includes(item)),
    unchanged: candidate.filter((item) => installed.includes(item)),
    removed: installed.filter((item) => !candidate.includes(item)),
  };
}

/** Compare declarations for one package. Selected sites belong to the installation. */
export function compareReleases(candidate: Release, installed?: Release) {
  return {
    packageId: candidate.packageId,
    version: candidate.version,
    installedVersion: installed?.version ?? null,
    change: releaseChange(candidate, installed),
    siteRequests: requestChanges(candidate.sites, installed?.sites),
    grantRequests: requestChanges(candidate.grants, installed?.grants),
  } as const;
}

export function latest(releases: readonly Release[], packageId: string) {
  const candidates = releases.filter((release) => release.packageId === packageId);
  const plan = solvePackages({ roots: [{ packageId }], candidates });
  const choice = plan.lock?.releases[0];
  return choice && candidates.find((release) => sameRelease(release, choice));
}

export const starter = `// ==UserScript==
// @name My reading tool
// @namespace local
// @version 1.0.0
// @description Look up selected text as a Subject.
// @match https://example.org/*
// @grant RZ.ui
// @grant RZ.subjects.search
// @grant GM.notification
// ==/UserScript==

RZ.ui.button("Find in REZICS", async () => {
  const query = window.getSelection()?.toString().trim();
  if (!query) return GM.notification("Select a title first.");
  await RZ.subjects.search(query);
  GM.notification("Review the search in REZICS Scripts.");
});
`;

export async function fileDigest(bytes: BufferSource) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function matchFile(file: File, expected: { size: number; sha256: string }, version: string) {
  if (file.size !== expected.size || file.size > fileLimit) throw new Error('File length differs from this release.');
  const bytes = await file.arrayBuffer();
  if ((await fileDigest(bytes)) !== expected.sha256)
    throw new Error('This file differs from the selected catalogue record.');
  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (readRelease(source).version !== version) throw new Error('Version differs from the selected release.');
  return source;
}
