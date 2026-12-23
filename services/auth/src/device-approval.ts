import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { SessionProof } from './index.ts';
import {
  addInstallation,
  checkApproval,
  digest,
  distinctKey,
  hardwareOptions,
  InstallationDenied,
  keyOptions,
  verifyApprover,
  verifyHardware,
  verifyInstallation,
  type VerifiedEnrollment,
} from './installation.ts';

type Database = Pool | PoolClient;
type Policy = { level: 'enhanced' | 'advanced'; generation: string };
type RequestScope = 'temporary' | 'account' | 'approver';
type Target = { vault?: boolean; scope: RequestScope | 'choose'; installation: VerifiedEnrollment };
type Challenge = {
  challenge_hash: string;
  review_id: string;
  issuer: string;
  account_id: string;
  client_id: string;
  scopes: string[];
  authn_epoch: number;
  generation: string;
  previous_session: string | null;
  action: string;
  digest: string;
  label: string;
  target: Target | null;
  approved_by: string | null;
  vault_handoff: string | null;
  created_at: Date;
  expires_at: Date;
};
type Owner = {
  accountId: string;
  clientId: string;
  scopes: readonly string[];
  epoch: number;
  sessionId: string | null;
};
export type ReviewedSession = { human: SessionProof; sessionId: string };
export type Input = Record<string, unknown>;
const nonce = () => randomBytes(32).toString('base64url');
export function requireText(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 1024) throw new InstallationDenied();
  return value;
}
export async function policy(db: Database, account: string) {
  return (await db.query<Policy>('SELECT level,generation FROM auth_device_policy WHERE account_id=$1', [account]))
    .rows[0];
}
export function owner({ human, sessionId }: ReviewedSession): Owner {
  return {
    accountId: human.account_id,
    clientId: human.client_id,
    scopes: human.scope,
    epoch: human.authn_epoch,
    sessionId,
  };
}

/** All writers serialize on the Auth owner row, including policy changes, recovery and issuance. */
export async function begin(
  connection: PoolClient,
  issuer: string,
  source: Owner,
  generation: string,
  action: string,
  payload: unknown,
  label = '',
) {
  const secret = nonce();
  await connection.query('SELECT auth_erasure_admit_client($1)', [source.clientId]);
  await connection.query(
    'DELETE FROM auth_device_challenge WHERE account_id=$1 AND expires_at<=statement_timestamp()',
    [source.accountId],
  );
  const result = await connection.query<Challenge>(
    `INSERT INTO auth_device_challenge
   (challenge_hash,review_id,issuer,account_id,client_id,scopes,authn_epoch,generation,previous_session,action,digest,label)
   SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12
   WHERE (SELECT count(*) FROM auth_device_challenge WHERE account_id=$4)<16 RETURNING *`,
    [
      digest(secret),
      randomUUID(),
      issuer,
      source.accountId,
      source.clientId,
      source.scopes,
      source.epoch,
      generation,
      source.sessionId,
      action,
      digest(payload),
      label,
    ],
  );
  const challenge = result.rows[0];
  if (!challenge) throw new InstallationDenied();
  return { secret, challenge };
}
export async function startLogin(
  connection: PoolClient,
  issuer: string,
  source: Owner,
  current: Policy,
  label: string,
  promotion = false,
) {
  const { secret } = await begin(
    connection,
    issuer,
    source,
    current.generation,
    promotion ? 'promotion' : 'login',
    null,
    label,
  );
  return {
    status: 'installation_required',
    account_id: source.accountId,
    challenge: secret,
    hardware:
      current.level === 'advanced'
        ? await hardwareOptions(connection, source.accountId, digest(['login', secret]))
        : null,
  };
}

export async function readAttempt(db: Database, body: Input, issuer: string, lock = false) {
  const scanned = body.op === 'review' || body.op === 'decide';
  const row = (
    await db.query<Challenge>(
      `SELECT * FROM auth_device_challenge
    WHERE ${scanned ? 'review_id' : 'challenge_hash'}=$1 AND issuer=$2 AND expires_at>clock_timestamp()${lock ? ' FOR UPDATE' : ''}`,
      [scanned ? requireText(body.review) : digest(requireText(body.challenge)), issuer],
    )
  ).rows[0];
  if (!row) throw new InstallationDenied();
  return row;
}
export async function consume(connection: PoolClient, row: Challenge) {
  const result = await connection.query(
    'DELETE FROM auth_device_challenge WHERE challenge_hash=$1 AND expires_at>clock_timestamp()',
    [row.challenge_hash],
  );
  if (!result.rowCount) throw new InstallationDenied();
}

async function approver(connection: PoolClient, account: string, id: string) {
  const row = (
    await connection.query<{ approval_id: string }>(
      'SELECT approval_id FROM auth_installation WHERE account_id=$1 AND id=$2 AND approval_id IS NOT NULL',
      [account, id],
    )
  ).rows[0];
  if (!row) throw new InstallationDenied();
  return row.approval_id;
}

async function sessionApprover(connection: PoolClient, account: string, sessionId: string) {
  const binding = (
    await connection.query<{ installation_id: string }>(
      'SELECT installation_id FROM auth_installation_session WHERE session_id=$1 AND NOT temporary',
      [sessionId],
    )
  ).rows[0];
  if (!binding) throw new InstallationDenied();
  return { id: binding.installation_id, approval: await approver(connection, account, binding.installation_id) };
}

function approvalChallenge(row: Challenge, decision: string) {
  return digest([
    'approval-v1',
    row.review_id,
    row.issuer,
    row.account_id,
    row.authn_epoch,
    row.client_id,
    row.scopes,
    row.generation,
    row.action,
    row.digest,
    row.label,
    row.target,
    decision,
  ]);
}

export type LoginProof = { id: string; temporary: boolean; handoff?: string; deadline?: Date };
type Establish = (row: Challenge, installation: LoginProof) => Promise<Response>;
type Json = (data: unknown) => Response;
export async function loginRequest(
  connection: PoolClient,
  issuer: string,
  body: Input,
  row: Challenge,
  previousId: string | null,
  json: Json,
  establish: Establish,
) {
  const account = row.account_id;
  const current = await policy(connection, account);
  const promotion = row.action === 'promotion';
  if ((row.action !== 'login' && !promotion) || !current || row.generation !== current.generation)
    throw new InstallationDenied();
  const target = row.target;
  if (body.op === 'review' || body.op === 'decide') {
    if (!target || target.scope === 'choose' || row.approved_by) throw new InstallationDenied();
    if (body.op === 'review' && !body.proof) return json({ account_id: account });
    const id = verifyInstallation(account, 'review', row.review_id, body.proof);
    if (id === target.installation.id) throw new InstallationDenied();
    const credential = await approver(connection, account, id);
    if (body.op === 'review') {
      const challenge = approvalChallenge(row, 'approve');
      return json({
        account_id: account,
        label: row.label,
        client: row.client_id,
        scopes: row.scopes,
        scope: target.scope,
        fingerprint: target.installation.id.slice(0, 10),
        time: row.created_at,
        options: keyOptions(credential, challenge),
        vault: target.vault ? keyOptions(credential, approvalChallenge(row, 'vault')) : undefined,
        deny: keyOptions(credential, approvalChallenge(row, 'deny')),
      });
    }
    if (body.decision !== 'approve' && body.decision !== 'deny' && !(body.decision === 'vault' && target.vault))
      throw new InstallationDenied();
    await checkApproval(
      connection,
      issuer,
      account,
      id,
      approvalChallenge(row, body.decision),
      body.assertion,
      body.authorization,
    );
    const handoff = body.decision === 'vault' ? randomUUID() : undefined;
    if (body.decision === 'deny') await consume(connection, row);
    else
      await connection.query(
        'UPDATE auth_device_challenge SET approved_by=$1,vault_handoff=$3 WHERE challenge_hash=$2',
        [id, row.challenge_hash, handoff ?? null],
      );
    return json({ done: true, handoff });
  }

  if (row.previous_session !== previousId) throw new InstallationDenied();
  if (body.op === 'cancel') {
    await consume(connection, row);
    return json({ done: true });
  }
  const secret = requireText(body.challenge);
  if (body.op === 'prove' && !target) {
    const id = verifyInstallation(account, 'login', secret, body.proof);
    if (current.level === 'advanced')
      await verifyHardware(connection, issuer, account, digest(['login', secret]), body.hardware);
    const known = await connection.query('SELECT id FROM auth_installation WHERE account_id=$1 AND id=$2', [
      account,
      id,
    ]);
    if (promotion) {
      const held = await connection.query(
        `SELECT 1 FROM auth_installation_session s JOIN auth_installation i ON s.installation_id=i.id
        WHERE s.session_id=$1 AND NOT s.temporary AND i.account_id=$2 AND i.id=$3 AND i.approval_id IS NULL`,
        [previousId, account, id],
      );
      if (!held.rowCount) throw new InstallationDenied();
    } else if (known.rowCount) {
      await consume(connection, row);
      return establish(row, { id, temporary: false });
    }
    const candidate: Target = {
      scope: 'choose',
      installation: { id, publicKey: (body.proof as { publicKey: string }).publicKey, approval: null },
    };
    await connection.query('UPDATE auth_device_challenge SET target=$1 WHERE challenge_hash=$2', [
      candidate,
      row.challenge_hash,
    ]);
    return json({ choose: true, promotion, approval: digest(['enroll', secret]), fingerprint: id.slice(0, 10) });
  }
  if (!target) throw new InstallationDenied();
  if (body.op === 'request' && target.scope === 'choose') {
    const scope = body.scope;
    if (promotion && scope !== 'approver') throw new InstallationDenied();
    if (scope !== 'temporary' && scope !== 'account' && scope !== 'approver') throw new InstallationDenied();
    const installation =
      scope === 'approver'
        ? await verifyApprover(issuer, account, digest(['enroll', secret]), body.enrollment)
        : target.installation;
    if (installation.id !== target.installation.id) throw new InstallationDenied();
    if (body.vault && (body.vault !== true || scope !== 'account' || promotion)) throw new InstallationDenied();
    const next: Target = { scope, installation, ...(body.vault ? { vault: true } : {}) };
    await connection.query('UPDATE auth_device_challenge SET target=$1 WHERE challenge_hash=$2', [
      next,
      row.challenge_hash,
    ]);
    return json({ review: row.review_id, expires_at: row.expires_at });
  }
  if (body.op !== 'finish' || target.scope === 'choose') throw new InstallationDenied();
  if (!row.approved_by) return json({ waiting: true });
  await approver(connection, account, row.approved_by);
  const id = verifyInstallation(account, 'finish', digest([secret, target.scope]), body.proof);
  if (id !== target.installation.id) throw new InstallationDenied();
  await consume(connection, row);
  if (promotion) {
    const approval = target.installation.approval;
    if (!approval || target.scope !== 'approver') throw new InstallationDenied();
    await distinctKey(connection, approval);
    const added = await connection.query(
      `UPDATE auth_installation SET approval_id=$1,approval_public_key=$2,approval_counter=$3,approval_binding=$7
      WHERE account_id=$4 AND id=$5 AND approval_id IS NULL AND EXISTS(SELECT 1 FROM auth_installation_session s
      JOIN session ON session.id=s.session_id WHERE s.session_id=$6 AND s.installation_id=$5 AND NOT s.temporary
      AND session."userId"=$4 AND session."expiresAt">clock_timestamp())`,
      [approval.id, approval.publicKey, approval.counter, account, id, previousId, approval.binding],
    );
    if (!added.rowCount) throw new InstallationDenied();
    return json({ promoted: true });
  }
  if (target.scope !== 'temporary') await addInstallation(connection, account, target.installation, row.label);
  return establish(row, {
    id,
    temporary: target.scope === 'temporary',
    ...(target.vault && row.vault_handoff ? { handoff: row.vault_handoff, deadline: row.expires_at } : {}),
  });
}

export async function actionProof(connection: PoolClient, issuer: string, source: ReviewedSession, body: Input) {
  const account = source.human.account_id;
  const current = await policy(connection, account);
  if (!current) return { required: false };
  const device = await sessionApprover(connection, account, source.sessionId);
  if (body.op === 'confirm-options') {
    const action = requireText(body.action);
    const { challenge, secret } = await begin(
      connection,
      issuer,
      owner(source),
      current.generation,
      'confirm:' + action,
      body.payload,
    );
    const challengeId = approvalChallenge(challenge, 'confirm');
    return {
      required: true,
      challenge: secret,
      options: keyOptions(device.approval, challengeId),
      hardware:
        current.level === 'advanced'
          ? await hardwareOptions(connection, account, digest(['hardware', challengeId]))
          : null,
    };
  }
  const row = await readAttempt(connection, body, issuer, true);
  if (
    !row.action.startsWith('confirm:') ||
    row.account_id !== account ||
    row.approved_by ||
    row.previous_session !== source.sessionId ||
    row.generation !== current.generation ||
    row.authn_epoch !== source.human.authn_epoch
  )
    throw new InstallationDenied();
  const challenge = approvalChallenge(row, 'confirm');
  if (verifyInstallation(account, 'confirm', challenge, body.proof) !== device.id) throw new InstallationDenied();
  await checkApproval(connection, issuer, account, device.id, challenge, body.assertion, body.authorization);
  if (current.level === 'advanced')
    await verifyHardware(connection, issuer, account, digest(['hardware', challenge]), body.hardware);
  await connection.query(
    `UPDATE auth_device_challenge SET approved_by=$1,
    expires_at=least(expires_at,clock_timestamp()+interval '60 seconds') WHERE challenge_hash=$2`,
    [device.id, row.challenge_hash],
  );
  return { confirmed: true };
}

/** Consume under the same owner lock and transaction as the exact protected mutation. */
export async function consumeConfirmation(
  connection: PoolClient,
  sessionId: string,
  accountId: string,
  action: string,
  payload: unknown,
  headers: Headers,
) {
  const current = await policy(connection, accountId);
  if (!current) return;
  const device = await sessionApprover(connection, accountId, sessionId);
  const secret = requireText(headers.get('x-device-confirmation'));
  const used = await connection.query(
    `DELETE FROM auth_device_challenge c USING session s
    WHERE c.challenge_hash=$1 AND c.previous_session=$2 AND c.account_id=$3 AND c.action=$4 AND c.digest=$5
      AND c.generation=$6 AND c.approved_by=$7 AND c.issuer=$8 AND c.expires_at>clock_timestamp()
      AND s.id=c.previous_session AND s."userId"=c.account_id AND s."authnEpoch"=c.authn_epoch
      AND s."clientId"=c.client_id AND s."expiresAt">clock_timestamp()`,
    [
      digest(secret),
      sessionId,
      accountId,
      'confirm:' + action,
      digest(payload),
      current.generation,
      device.id,
      headers.get('origin'),
    ],
  );
  if (!used.rowCount) throw new InstallationDenied();
}
