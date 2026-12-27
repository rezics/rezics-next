import type { DeviceAccess } from '../rezics-library.ts';
import {
  extensionIdPattern,
  maxExtensionBytes,
  type CatalogueSelection,
  type ExtensionManifest,
  type ExtensionOrigin,
  type Page,
} from '@rezics/launcher-contract';
import {
  extensionRelease,
  extensionSigningPayload,
  type ExtensionPackage,
  type ExtensionRelease,
} from '@rezics/launcher-contract/registry';
import { randomUUID, verify } from 'node:crypto';
import * as v from 'valibot';
import { CatalogRequestError, readCatalogResponse } from '../catalog.ts';
import { fetchGitHubExtension, isGitHubExtensionSource } from './github.ts';

const name = v.pipe(v.string(), v.regex(extensionIdPattern));
const tag = v.pipe(v.string(), v.regex(/^v?\d{1,9}\.\d{1,9}\.\d{1,9}$/u));
const signature = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{86}$/u));
const publisher = v.pipe(v.string(), v.minLength(1), v.maxLength(120));
const provenance = {
  accountId: v.pipe(v.string(), v.regex(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u)),
  publicKey: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{43}$/u)),
  signature,
};
const selection = v.object({ packageId: name, releaseId: tag, signature });
const packageSchema = v.object({
  id: name,
  kind: v.literal('workbench-extension'),
  publisher,
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(160)),
  summary: v.pipe(v.string(), v.maxLength(1000)),
  subjectId: v.exactOptional(v.string()),
});
const cursorSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const page = v.object({ items: v.pipe(v.array(v.unknown()), v.maxLength(25)), nextCursor: v.nullable(cursorSchema) });
const statusSchema = v.object({
  state: v.picklist(['published', 'withdrawn', 'revoked']),
  release: v.unknown(),
  reason: v.exactOptional(v.pipe(v.string(), v.maxLength(1000))),
});

function validSignature(release: ExtensionRelease) {
  const { publicKey, signature } = release.provenance;
  const bytes = Buffer.from(signature, 'base64url');
  return (
    bytes.toString('base64url') === signature &&
    verify(
      null,
      Buffer.from(extensionSigningPayload(release)),
      { key: { kty: 'OKP', crv: 'Ed25519', x: publicKey }, format: 'jwk' },
      bytes,
    )
  );
}

// Reconstruct the signed fields from the actual GitHub response and validated bytes.
// This also checks saved provenance offline, including the previous copy during rollback.
export function checkOrigin(origin: ExtensionOrigin, manifest: ExtensionManifest, size: number) {
  if (origin.kind === 'file' && Object.keys(origin).length === 2) return;
  if (origin.kind === 'github') {
    const { catalogue, ...source } = origin;
    if (isGitHubExtensionSource(source)) {
      if (catalogue === undefined) return;
      if (v.is(v.strictObject({ publisher, ...provenance }), catalogue)) {
        const { publisher: _publisher, ...proof } = catalogue;
        if (validSignature(extensionRelease(manifest, { ...source, size }, proof))) return;
      }
    }
  }
  throw new Error('The extension does not match its signed release or recorded origin.');
}

function listedRelease(value: unknown, packageId: string) {
  try {
    const release = value as ExtensionRelease;
    const { size, ...source } = release.artifact;
    const { compatibility, provenance: proof } = release;
    if (
      release.packageId === packageId &&
      isGitHubExtensionSource(source) &&
      release.id === source.tag &&
      release.version === source.tag.replace(/^v/u, '') &&
      Number.isSafeInteger(size) &&
      size > 0 &&
      size <= maxExtensionBytes &&
      compatibility.kind === 'workbench-extension' &&
      compatibility.schemaVersion === 1 &&
      Array.isArray(compatibility.targets) &&
      compatibility.targets.length <= 256 &&
      compatibility.targets.every((target) => typeof target === 'string' && target.length <= 160) &&
      Array.isArray(release.requires) &&
      !release.requires.length &&
      Array.isArray(release.permissions) &&
      Array.isArray(release.dependencies) &&
      v.is(v.strictObject(provenance), proof) &&
      validSignature(release)
    ) {
      // Untrusted permission and dependency metadata never becomes review UI.
      const { accountId, publicKey, signature } = proof;
      return {
        packageId,
        version: release.version,
        artifact: release.artifact,
        targets: compatibility.targets,
        proof: { accountId, publicKey, signature },
      };
    }
  } catch {
    // Never expose rejected registry data or crypto errors to the renderer.
  }
  throw new Error('REZICS returned an invalid or unsigned extension release.');
}

function checked<T extends v.GenericSchema>(schema: T, input: unknown): v.InferOutput<T> {
  const result = v.safeParse(schema, input);
  if (!result.success) throw new Error('Invalid REZICS extension listing or request.');
  return result.output;
}

export type RevokedRelease = { id: string; version: string; sha256: string; reason?: string };

export class ExtensionCatalogue {
  constructor(
    private readonly endpoint: string | undefined,
    private readonly fetcher: typeof fetch,
    private readonly onRevocation: (release: RevokedRelease) => Promise<void>,
  ) {}

  private async request(
    path: string,
    signal?: AbortSignal,
    query?: Record<string, string>,
    report?: { reason: string; access: DeviceAccess },
  ) {
    if (!this.endpoint) throw new Error('The REZICS catalogue is unavailable.');
    const url = new URL(this.endpoint);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    ) {
      throw new Error('Choose a secure REZICS catalogue.');
    }
    url.pathname = url.pathname.replace(/\/+$/u, '').replace(/\/v1$/u, '') + '/v1/launcher/packages' + path;
    if (query) url.search = new URLSearchParams(query).toString();
    signal?.throwIfAborted();
    try {
      const timeout = AbortSignal.timeout(20_000);
      const send = report ? report.access.signedFetch(this.fetcher) : this.fetcher;
      const response = await send(url, {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: {
          accept: 'application/json',
          ...(report && {
            'Idempotency-Key': JSON.stringify(randomUUID()),
            'content-type': 'application/json',
          }),
        },
        ...(report && { method: 'POST', body: JSON.stringify({ reason: report.reason }) }),
      });
      const result = await readCatalogResponse(response);
      signal?.throwIfAborted();
      return result;
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof CatalogRequestError) {
        if (error.status === 404) throw new Error('This REZICS listing is unavailable. Refresh the catalogue.');
        if (report && error.status === 409) throw new Error('This account has already reported this release.');
        if (report && [401, 403].includes(error.status))
          throw new Error('Sign in with permission to report extensions.');
      }
      throw new Error(
        report
          ? 'Could not confirm the report. Check your connection.'
          : 'REZICS extensions are unavailable. Check your connection or use a local file.',
      );
    }
  }

  async search(query: string, cursor?: string, signal?: AbortSignal): Promise<Page<ExtensionPackage>> {
    const q = checked(v.pipe(v.string(), v.maxLength(80), v.regex(/^[^\p{Cc}]*$/u)), query).trim();
    const result = checked(
      page,
      await this.request('', signal, {
        kind: 'workbench-extension',
        ...(q && { q }),
        ...(cursor && { cursor: checked(cursorSchema, cursor) }),
      }),
    );
    return { ...result, items: result.items.map((item) => checked(packageSchema, item)) };
  }

  async releases(id: string, cursor?: string, signal?: AbortSignal) {
    const result = checked(
      page,
      await this.request('/' + checked(name, id) + '/releases', signal, {
        ...(cursor && { cursor: checked(cursorSchema, cursor) }),
      }),
    );
    return { ...result, items: result.items.map((item) => listedRelease(item, id)) };
  }

  async status(ref: CatalogueSelection, signal?: AbortSignal) {
    const { packageId, releaseId, signature } = checked(selection, ref);
    const result = checked(
      statusSchema,
      await this.request('/' + packageId + '/releases/' + releaseId + '/status', signal),
    );
    const release = listedRelease(result.release, packageId);
    if (release.artifact.tag !== releaseId || release.proof.signature !== signature) {
      throw new Error('The signed REZICS listing changed. Review the release again.');
    }
    // Every status read, including the final install check and reporting, goes through this binding.
    if (result.state === 'revoked') {
      await this.onRevocation({
        id: packageId,
        version: release.version,
        sha256: release.artifact.sha256,
        ...(result.reason && { reason: result.reason }),
      });
    }
    return { ...result, release };
  }

  async published(ref: CatalogueSelection, signal?: AbortSignal) {
    const { state, release, reason } = await this.status(ref, signal);
    if (state !== 'published') throw new Error('This REZICS release was ' + state + '.' + (reason ? ' ' + reason : ''));
    return release;
  }

  async download(ref: CatalogueSelection, signal?: AbortSignal) {
    const release = await this.published(ref, signal);
    const pkg = checked(packageSchema, await this.request('/' + release.packageId, signal));
    if (pkg.id !== release.packageId) throw new Error('REZICS returned a different extension.');
    const { url, sha256 } = release.artifact;
    const result = await fetchGitHubExtension(url, { fetch: this.fetcher, sha256, ...(signal && { signal }) });
    const source = { ...result.source, catalogue: { publisher: pkg.publisher, ...release.proof } };
    checkOrigin(source, result.manifest, result.bytes.length);
    return { ...result, source };
  }

  async report(ref: CatalogueSelection, reason: string, access: DeviceAccess, signal: AbortSignal) {
    const message = reason.trim();
    if (!message || message.length > 1000 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(message))
      throw new Error('Describe the problem on one line in up to 1,000 characters.');
    const { release } = await this.status(ref, signal);
    const path = '/' + release.packageId + '/releases/' + release.artifact.tag + '/reports';
    const receipt = await this.request(path, signal, undefined, { reason: message, access });
    return checked(v.object({ reportId: v.pipe(v.string(), v.minLength(1), v.maxLength(128)) }), receipt);
  }
}
