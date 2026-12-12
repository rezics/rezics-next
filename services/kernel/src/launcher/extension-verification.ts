import { createHash, createPublicKey, verify } from 'node:crypto';
import canonicalize from 'canonicalize';
import { validateExtensionManifest } from '@rezics/launcher-contract';
import {
  extensionRelease,
  extensionSigningPayload,
  type ExtensionSubmission,
} from '@rezics/launcher-contract/registry';
import { ProblemError } from '../http/problem-error.ts';
import { parseStrictJson } from '../http/strict-json.ts';

function decode(value: string) {
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) throw new Error('Noncanonical encoding');
  return bytes;
}

export function verifyExtensionSubmission(input: ExtensionSubmission) {
  try {
    const { artifact, provenance, content, package: pkg } = input;
    const bytes = decode(content);
    const expected = `https://github.com/${artifact.repository}/releases/download/${artifact.tag}/${artifact.asset}`;
    if (
      bytes.length !== artifact.size ||
      createHash('sha256').update(bytes).digest('hex') !== artifact.sha256 ||
      artifact.url !== expected
    )
      throw new Error('Artifact mismatch');
    const manifest = validateExtensionManifest(
      parseStrictJson(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
    );
    if (
      pkg.id !== manifest.id ||
      artifact.tag.replace(/^v/u, '') !== manifest.version ||
      !pkg.title.trim() ||
      !pkg.publisher.trim() ||
      pkg.publisher.trim() !== pkg.publisher ||
      [pkg.publisher, pkg.title, pkg.summary].some((field) => /[\u202a-\u202e\u2066-\u2069]/u.test(field))
    )
      throw new Error('Identity mismatch');
    const release = extensionRelease(manifest, artifact, provenance);
    const transcript = Buffer.from(extensionSigningPayload(release));
    if (transcript.length > 64 * 1024) throw new Error('Projection too large');
    decode(provenance.publicKey);
    const key = createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: provenance.publicKey } });
    if (!verify(null, transcript, key, decode(provenance.signature))) throw new Error('Signature mismatch');
    // Include the publication card (including any Subject) in the author's authenticated approval.
    const digest = createHash('sha256')
      .update(canonicalize({ package: pkg, release })!)
      .digest('hex');
    return { release, digest };
  } catch {
    throw new ProblemError('invalid_request', {
      detail: 'The signed listing must match the package, stable GitHub asset and valid extension bytes.',
    });
  }
}
