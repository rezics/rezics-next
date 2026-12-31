import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { MAX_TOKEN_LENGTH } from '../../src/tokens/seal.ts';
import { withOperatorSession } from '../vault-grantor.ts';
import { catalogueReviewClient, deployment, profile, requireReview, signingKey } from './deployment.ts';
import { publicSubject } from './public-subject.ts';
import { reviewPage, type Operation } from './review.ts';

const closed = { additionalProperties: false };
const credentials = {
  password: t.String({ minLength: 1, maxLength: 1024, pattern: '^[^\\r\\n]+$' }),
  code: t.Optional(t.String({ pattern: '^[0-9]{6}$' })),
};
const receipt = t.String({ minLength: 1, maxLength: MAX_TOKEN_LENGTH });
const prepare = t.Object({ ...credentials, resume: t.Optional(receipt) }, closed);
const decide = t.Object({
  ...credentials,
  packet: t.Object({
    state: t.Literal('awaiting_editor'),
    ticket: receipt,
    expires: t.Integer(),
    evidence: t.Unknown(),
  }, closed),
}, closed);

export function parseRequest(kind: string | undefined, request: unknown): { operation: Operation; login: string } {
  if (kind === 'prepare' && Value.Check(prepare, request)) {
    const { password, code, resume } = request;
    return {
      operation: { kind, ...(resume && { resume }) },
      login: code ? password + '\n' + code : password,
    };
  }
  requireReview((kind === 'follow-up' || kind === 'dismiss') && Value.Check(decide, request));
  const { password, code, packet } = request;
  return {
    operation: { kind, ticket: packet.ticket, evidence: packet.evidence },
    login: code ? password + '\n' + code : password,
  };
}

async function privateRequest() {
  requireReview(!process.stdin.isTTY);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const timeout = setTimeout(() => process.stdin.destroy(new Error('Private input timed out')), 30_000);
  try {
    for await (const chunk of process.stdin) {
      const part = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      bytes += part.byteLength;
      requireReview(bytes <= 16_384);
      chunks.push(part);
    }
  } finally {
    clearTimeout(timeout);
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) as unknown;
}

async function main() {
  const [mode, extra] = process.argv.slice(2);
  requireReview(extra === undefined);
  const batch = deployment(process.env.CATALOGUE_REVIEW_HOST);
  const keys = signingKey(process.env.CATALOGUE_REVIEW_KEY);
  const url = new URL(process.env.CATALOGUE_REVIEW_DATABASE_URL ?? '');
  requireReview(
    url.protocol === 'postgresql:' &&
    url.username &&
    url.hostname &&
    url.pathname.length > 1 &&
    !url.hash &&
    url.searchParams.size === 1 &&
    url.searchParams.get('sslmode') === 'verify-full',
  );
  const { operation, login } = parseRequest(mode, await privateRequest());
  await import('reylo/register');
  const { createPool } = await import('../../src/database/pool.ts');
  const { preflight, dutyAuthority } = await import('./authority.ts');
  const pool = createPool(url.href, { max: 1, connectionTimeoutMillis: 5_000 });
  try {
    await preflight(pool, batch);
    const packet = await withOperatorSession(
      { clientId: catalogueReviewClient(batch), scopes: [profile.scope] },
      profile.issuer,
      operation.kind === 'prepare' ? batch.operator : batch.editor,
      login,
      (bearer) => reviewPage({
        deployment: batch,
        keys,
        authorize: dutyAuthority(pool, batch, bearer),
        read: publicSubject,
        now: Date.now,
      }, operation),
    );
    console.log(JSON.stringify(packet));
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  main().catch(() => {
    console.error('Catalogue review unavailable. Check deployment, current duties and evidence. Restart a stale batch.');
    process.exitCode = 1;
  });
}
