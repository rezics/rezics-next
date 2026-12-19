import {
  developerFeedbackKinds,
  developerPlatforms,
  developerPublication,
  isDeveloperClientId,
  isDeveloperOrganizationId,
  registrationAccountId,
  validDeveloperName,
  validDeveloperClaims,
} from '@rezics/auth-contract';
import { Pool } from 'pg';
import { reviewApp, reviewCandidate, reviewQueue, type AppReview, type ReviewClient } from '../src/developer-apps.ts';
import { installNativeRoleProducer } from '../src/erasure-coverage.ts';

const inspectionLimit = 8192;
const usage = `bun services/auth/scripts/review-apps.ts
  list [AFTER_CLIENT_ID]
  inspect CLIENT_ID
  publish CLIENT_ID < inspection.json
  reject CLIENT_ID REASON < inspection.json
  suspend CLIENT_ID REASON < inspection.json

REASON is one of ${developerFeedbackKinds.join(', ')}. Suspension is permanent.
Decisions require the exact inspect output on stdin (maximum ${inspectionLimit} bytes).`;

const invalid = new Error('Invalid command or inspection');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Command =
  | { kind: 'list'; after: string | undefined }
  | { kind: 'inspect'; clientId: string }
  | { kind: 'decide'; review: AppReview };

function snapshot(value: unknown): ReviewClient {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid;
  const row = value as Record<string, unknown>;
  const { owner, owner_kind, app_id, client_id, submission_id, name, redirect_uri, status, feedback, claims } = row;
  const platform = developerPlatforms.find((item) => item === row.platform);
  if (
    !registrationAccountId(owner) ||
    (owner_kind !== 'actor' && (owner_kind !== 'organization' || !isDeveloperOrganizationId(owner))) ||
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(owner) ||
    typeof app_id !== 'string' ||
    !uuid.test(app_id) ||
    typeof client_id !== 'string' ||
    !isDeveloperClientId(client_id) ||
    typeof submission_id !== 'string' ||
    !uuid.test(submission_id) ||
    typeof name !== 'string' ||
    !validDeveloperName(name) ||
    !validDeveloperClaims(claims) ||
    !platform ||
    typeof redirect_uri !== 'string' ||
    (status !== 'submitted' && status !== 'published') ||
    feedback !== null
  )
    throw invalid;
  const publication = developerPublication(row.publication, redirect_uri);
  if (!publication) throw invalid;
  return {
    owner,
    owner_kind,
    app_id,
    client_id,
    submission_id,
    name,
    platform,
    redirect_uri,
    status,
    publication,
    feedback,
    claims,
  };
}

async function readInspection(input: AsyncIterable<Uint8Array>) {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of input) {
    bytes += chunk.byteLength;
    if (bytes > inspectionLimit) throw invalid;
    chunks.push(chunk);
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes)).trim();
    const row = snapshot(JSON.parse(text));
    // Requiring the inspect representation rejects duplicate or extra keys and any URL normalization.
    if (text !== JSON.stringify(row, null, 2) && text !== JSON.stringify(row)) throw invalid;
    return row;
  } catch {
    throw invalid;
  }
}

export async function reviewCommand(args: readonly string[], input?: AsyncIterable<Uint8Array>): Promise<Command> {
  const [action, clientId, feedback] = args;
  if (action === 'list') {
    if (args.length !== 1 && !(args.length === 2 && clientId && isDeveloperClientId(clientId))) throw invalid;
    return { kind: 'list', after: clientId };
  }
  if (!clientId || !isDeveloperClientId(clientId)) throw invalid;
  if (action === 'inspect' && args.length === 2) return { kind: 'inspect', clientId };
  const reason = developerFeedbackKinds.find((item) => item === feedback);
  const choice =
    action === 'publish' && args.length === 2
      ? ({ decision: action } as const)
      : (action === 'reject' || action === 'suspend') && args.length === 3 && reason
        ? ({ decision: action, reason } as const)
        : null;
  if (!choice) throw invalid;

  const row = await readInspection(input ?? Bun.stdin.stream());
  if (row.client_id !== clientId || row.status !== (choice.decision === 'suspend' ? 'published' : 'submitted'))
    throw invalid;
  return { kind: 'decide', review: { ...row, ...choice } };
}

async function execute(pool: Pool, command: Command) {
  if (command.kind === 'list') {
    const { apps, next } = await reviewQueue(pool, command.after);
    return { apps: apps.map(snapshot), next };
  }
  if (command.kind === 'inspect') return snapshot(await reviewCandidate(pool, command.clientId));

  // Auth compares this exact submission under lock. Never replace it with a fresh candidate.
  const { review } = command;
  await reviewApp(pool, review);
  return { client_id: review.client_id, submission_id: review.submission_id, decision: review.decision };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') return console.info(usage);
  const command = await reviewCommand(args);
  const url = process.env.AUTH_DATABASE_URL;
  if (!url?.trim()) {
    console.error('Set AUTH_DATABASE_URL to the separate Auth database.');
    process.exitCode = 2;
    return;
  }
  const pool = new Pool({ connectionString: url, max: 1 });
  pool.on('error', () => {
    console.error('The Auth database connection closed unexpectedly.');
    process.exitCode = 1;
  });
  try {
    installNativeRoleProducer(pool);
    console.info(JSON.stringify(await execute(pool, command), null, 2));
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    // Database and parser errors can contain credentials or untrusted input.
    if (error === invalid) {
      console.error(invalid.message, '\n' + usage);
      process.exitCode = 2;
    } else if (error instanceof Error && 'status' in error && (error.status === 409 || error.status === 404)) {
      console.error('The client is unavailable or the review is stale. Inspect it again before deciding.');
      process.exitCode = 3;
    } else {
      console.error('Could not confirm the result. Inspect the client before another decision.');
      process.exitCode = 1;
    }
  }
}
