import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { createKernelClient } from '@rezics/client';
import { extensionIdPattern } from '@rezics/launcher-contract';
import {
  extensionRelease,
  extensionSigningPayload,
  type ExtensionPackage,
  type ExtensionSubmission,
} from '@rezics/launcher-contract/registry';
import { fetchGitHubExtension } from './extensions/github.ts';

const usage = `bun run registry <command>
  keygen PRIVATE_KEY_FILE
  sign PACKAGE_JSON ACCOUNT_ID ASSET_URL SHA256 OUTPUT_JSON
  inspect SUBMISSION_JSON
  submit SUBMISSION_JSON
  publish SUBMISSION_JSON
  history PACKAGE_ID [CURSOR]
  status PACKAGE_ID TAG
  withdraw PACKAGE_ID TAG
  revoke PACKAGE_ID TAG PUBLIC_REASON
  report PACKAGE_ID TAG PRIVATE_REASON
  reports [CURSOR]
  resolve REPORT_ID dismissed|withdrawn|revoked
Sign with REZICS_SIGNING_KEY (PEM path). Online commands use REZICS_API_ORIGIN.
Authenticated commands need REZICS_TOKEN. Set a fresh UUID in REZICS_COMMAND_KEY for each write.`;

class UsageError extends Error {}

function requireValue(value: string | undefined, pattern?: RegExp): string {
  if (!value || (pattern && !pattern.test(value))) throw new UsageError(usage);
  return value;
}

function load<T>(file: string): T {
  if (statSync(file).size > 368640) throw new UsageError('The input file is too large.');
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

function save(file: string, content: string) {
  writeFileSync(file, content, { flag: 'wx', mode: 0o600 });
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const version = /^v?(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/u;

export async function inspectSubmission(input: ExtensionSubmission, fetcher: typeof fetch = fetch) {
  const { artifact, provenance } = input;
  const { manifest, source, bytes } = await fetchGitHubExtension(artifact.url, {
    sha256: artifact.sha256,
    fetch: fetcher,
  });
  if (
    input.package.kind !== 'workbench-extension' ||
    input.package.id !== manifest.id ||
    !isDeepStrictEqual(artifact, { ...source, size: bytes.length }) ||
    Buffer.from(bytes).toString('base64url') !== input.content
  )
    throw new UsageError('The published GitHub asset differs from the submitted package.');
  const release = extensionRelease(manifest, artifact, provenance);
  const key = createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: provenance.publicKey } });
  if (!verify(null, Buffer.from(extensionSigningPayload(release)), key, Buffer.from(provenance.signature, 'base64url')))
    throw new UsageError('The publisher signature is invalid.');
  return { package: input.package, release, manifest };
}

function api(authenticated = true) {
  const origin = new URL(requireValue(process.env.REZICS_API_ORIGIN));
  if (
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    !(
      origin.protocol === 'https:' ||
      (origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))
    )
  )
    throw new UsageError('Choose an HTTPS API origin or a local loopback server.');
  return createKernelClient(
    origin.origin,
    authenticated ? { headers: { authorization: 'Bearer ' + requireValue(process.env.REZICS_TOKEN) } } : {},
  ).launcher;
}

function transport() {
  return { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30_000) } as const;
}

function writeOptions() {
  const key = requireValue(process.env.REZICS_COMMAND_KEY, uuid);
  return { fetch: transport(), headers: { 'idempotency-key': JSON.stringify(key) } };
}

async function response(result: PromiseLike<{ status: number; data: unknown }>) {
  const { status, data } = await result;
  if (status !== 200 && status !== 201)
    throw new UsageError(`Registry request failed (HTTP ${status}). Keep the same command key for an uncertain retry.`);
  return data;
}

export async function registryCommand([command, a, b, c, d, e, ...rest]: string[]): Promise<unknown> {
  if (rest.length) throw new UsageError(usage);
  switch (command) {
    case 'help':
    case '--help':
      return usage;
    case 'keygen': {
      if (b !== undefined) throw new UsageError(usage);
      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      save(requireValue(a), privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
      return { publicKey: publicKey.export({ format: 'jwk' }).x };
    }
    case 'sign': {
      const pkg = load<ExtensionPackage>(requireValue(a));
      const accountId = requireValue(b, uuid);
      const { manifest, source, bytes } = await fetchGitHubExtension(requireValue(c), {
        sha256: requireValue(d, /^[a-f0-9]{64}$/u),
      });
      if (pkg.id !== manifest.id || pkg.kind !== 'workbench-extension' || c !== source.url)
        throw new UsageError('Choose a matching extension card and the exact stable asset URL.');
      const key = createPrivateKey(readFileSync(requireValue(process.env.REZICS_SIGNING_KEY)));
      if (key.asymmetricKeyType !== 'ed25519') throw new UsageError('Choose an Ed25519 signing key.');
      const publicKey = createPublicKey(key).export({ format: 'jwk' }).x!;
      const artifact = { ...source, size: bytes.length };
      const provenance = { accountId, publicKey, signature: '' };
      const release = extensionRelease(manifest, artifact, provenance);
      provenance.signature = sign(null, Buffer.from(extensionSigningPayload(release)), key).toString('base64url');
      const input: ExtensionSubmission = {
        package: pkg,
        artifact,
        provenance,
        content: Buffer.from(bytes).toString('base64url'),
      };
      save(requireValue(e), JSON.stringify(input));
      return { package: pkg, release };
    }
    case 'inspect':
    case 'submit':
    case 'publish': {
      if (b !== undefined) throw new UsageError(usage);
      const input = load<ExtensionSubmission>(requireValue(a));
      const review = await inspectSubmission(input);
      if (command === 'inspect') return review;
      if (command === 'submit') return response(api().submissions.post(input, writeOptions()));
      return response(
        api().packages({ packageId: review.manifest.id }).releases.$publishExtension.post(input, writeOptions()),
      );
    }
    case 'reports':
      if (b !== undefined) throw new UsageError(usage);
      return response(api().reports.get({ query: a ? { cursor: a } : {}, fetch: transport() }));
    case 'resolve':
      if (c !== undefined || !(b === 'withdrawn' || b === 'revoked' || b === 'dismissed')) throw new UsageError(usage);
      return response(
        api()
          .reports({ reportId: requireValue(a, uuid) })
          .$resolve.post({ decision: b }, writeOptions()),
      );
    case 'history':
      if (c !== undefined) throw new UsageError(usage);
      return response(
        api(false)
          .packages({ packageId: requireValue(a, extensionIdPattern) })
          .history.get({ query: b ? { cursor: b } : {}, fetch: transport() }),
      );
    case 'status':
    case 'report':
    case 'withdraw':
    case 'revoke': {
      if (d !== undefined || ((command === 'status' || command === 'withdraw') && c !== undefined))
        throw new UsageError(usage);
      const route = api(command !== 'status')
        .packages({ packageId: requireValue(a, extensionIdPattern) })
        .releases({ releaseId: requireValue(b, version) });
      if (command === 'status') return response(route.status.get({ fetch: transport() }));
      if (command === 'withdraw') return response(route.$withdraw.post(undefined, writeOptions()));
      const body = { reason: requireValue(c) };
      if (command === 'report') return response(route.reports.post(body, writeOptions()));
      return response(route.$revoke.post(body, writeOptions()));
    }
    default:
      throw new UsageError(usage);
  }
}

if (import.meta.main) {
  try {
    const result = await registryCommand(process.argv.slice(2));
    console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(
      error instanceof UsageError
        ? error.message
        : 'Could not complete the command. Check files, credentials and network access. Retry uncertain writes with the same command key.',
    );
    process.exitCode = 1;
  }
}
