import {
  developerClientLimit as maxClients,
  developerPlatforms,
  developerClaims,
  validDeveloperClaims,
  developerPublication,
  developerFeedbackKinds,
  type DeveloperPublication,
  type DeveloperFeedback,
  type DirectoryApp,
  developerRedirectUri,
  validDeveloperName,
  isDeveloperClientId,
  type DeveloperClient as DeveloperApp,
} from '@rezics/auth-contract';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { configureClientLabel } from './metadata-scrub.ts';

export type ReviewClient = DeveloperApp & {
  owner: string;
  submission_id: string;
  publication: DeveloperPublication;
  feedback: null;
  status: 'submitted' | 'published';
};
export type AppReview = ReviewClient &
  ({ decision: 'publish' } | { decision: 'reject' | 'suspend'; reason: DeveloperFeedback });

export function refused(status = 400): never {
  throw Object.assign(new Error('Developer request refused'), { status });
}

function exact(input: Record<string, unknown>, keys: string[]) {
  if (Object.keys(input).some((key) => !keys.includes(key))) refused();
}

const columns = `c.developer_app::text AS app_id,c.client_id,c.display_name AS name,
  c."applicationType" AS platform,c."redirectUris"->>0 AS redirect_uri,c.developer_status AS status,
  c.developer_publication AS publication,c.developer_feedback AS feedback,c.developer_claims AS claims`;
const managed = `c.developer_app IS NOT NULL AND NOT c.first_party AND NOT c.erasure_fenced
  AND c.display_name_writer=1 AND c.scopes=ARRAY['openid']::text[]`;

export async function connectClient(db: Pool | PoolClient, id: string, viewer: string) {
  if (!isDeveloperClientId(id)) refused();
  const app = (
    await db.query<DeveloperApp & { owner: string }>(
      `SELECT ${columns}, c."userId" AS owner FROM auth_client c
       JOIN auth_client_coverage v USING(client_id)
     WHERE c.client_id=$1 AND ${managed} AND NOT c.disabled AND v.ready
       AND (c.developer_status='published' OR (c."userId"=$2 AND c.developer_status IN ('testing','submitted')))
       AND NOT EXISTS (SELECT 1 FROM auth_client_reduction r WHERE r.client_id=c.client_id)`,
      [id, viewer],
    )
  ).rows[0];
  if (
    !app ||
    !validDeveloperClaims(app.claims) ||
    !app.owner ||
    !app.name ||
    developerRedirectUri(app.redirect_uri) !== app.redirect_uri
  )
    refused(403);
  if (app.status === 'published') {
    const publication = developerPublication(app.publication, app.redirect_uri);
    if (!publication) refused(403);
    app.publication = publication;
  }
  return app;
}

export async function developerInventory(connection: Pool | PoolClient, owner: string) {
  const { rows } = await connection.query<DeveloperApp>(
    `SELECT ${columns} FROM auth_client c WHERE c."userId"=$1 AND ${managed}
      ORDER BY c.client_id LIMIT 33`,
    [owner],
  );
  if (rows.length > maxClients) refused(503);
  return rows;
}

async function locked<T>(pool: Pool, owner: string, client: string, run: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout='2s'");
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`developer-owner:${owner}`]);
    if (client) {
      // Match Kind consent's frontier -> client order, including retirement.
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended('auth-kind-consent-frontier',0))");
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`auth-client:${client}`]);
    }
    const result = await run(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

export async function manageApps(
  pool: Pool,
  owner: string,
  input: Record<string, unknown>,
  recheck: () => Promise<void>,
) {
  const action = input.action;
  if (action === 'list') exact(input, ['action']);
  else if (input.account_id !== owner) refused(409);
  if (action === 'create')
    exact(input, ['action', 'account_id', 'name', 'platform', 'redirect_uri', 'app_id', 'claims']);
  else if (action === 'submit') exact(input, ['action', 'account_id', 'client_id', 'publication']);
  else if (action === 'retire' || action === 'unlist') exact(input, ['action', 'account_id', 'client_id']);
  else if (action !== 'list') refused();
  const id = action === 'create' ? `app-${randomUUID()}` : action === 'list' ? '' : input.client_id;
  if (typeof id !== 'string' || (action !== 'list' && !isDeveloperClientId(id))) refused();
  return locked(pool, owner, id, async (db) => {
    const rows = await developerInventory(db, owner);
    if (action === 'list') return { account_id: owner, apps: rows };
    if (action === 'create') {
      const { name, platform, claims = [] } = input;
      if (!validDeveloperClaims(claims)) refused();
      if (
        typeof name !== 'string' ||
        !validDeveloperName(name) ||
        !developerPlatforms.some((value) => platform === value) ||
        typeof input.redirect_uri !== 'string'
      )
        refused();
      const uri = developerRedirectUri(input.redirect_uri);
      if (!uri) refused();
      const group = input.app_id === undefined ? randomUUID() : input.app_id;
      if (
        input.app_id !== undefined &&
        !rows.some((app) => app.app_id === group && app.name === name && app.status !== 'retired')
      )
        refused(409);
      if (
        rows.length >= maxClients ||
        rows.some(
          (app) =>
            app.status !== 'retired' &&
            ((group === app.app_id && app.redirect_uri === uri) || (input.app_id === undefined && app.name === name)),
        )
      )
        refused(409);
      await configureClientLabel(db, id, name);
      await db.query(
        `INSERT INTO auth_client(client_id,"userId",first_party,scopes,display_name,"applicationType",
          "redirectUris","tokenEndpointAuthMethod","requirePKCE","grantTypes","responseTypes",developer_app,
          developer_status,developer_claims,"createdAt","updatedAt")
         VALUES ($1,$2,false,ARRAY['openid'],$3,$4,jsonb_build_array($5::text),'none',true,
          '["authorization_code"]','["code"]',$6,'testing',$7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        [id, owner, name, platform, uri, group, developerClaims.filter((item) => claims.includes(item))],
      );
      await db.query(
        'INSERT INTO auth_client_coverage(client_id,ready,ready_after) VALUES ($1,true,CURRENT_TIMESTAMP)',
        [id],
      );
    } else {
      const selected = rows.find((app) => app.client_id === id);
      if (
        !selected ||
        selected.status === 'retired' ||
        (action === 'submit' && (selected.status !== 'testing' || !selected.redirect_uri.startsWith('https://')))
      )
        refused(409);
      if (action === 'submit') {
        const publication = developerPublication(input.publication, selected.redirect_uri);
        if (!publication) refused();
        await transition(db, owner, selected, 'submitted', publication);
      } else if (action === 'unlist') {
        if (selected.status !== 'published' || !selected.publication?.listed) refused(409);
        await transition(db, owner, selected, 'published', { ...selected.publication, listed: false });
      } else {
        await transition(db, owner, selected, 'retired');
      }
    }
    await recheck();
    return { account_id: owner, apps: await developerInventory(db, owner) };
  });
}

async function transition(
  db: PoolClient,
  owner: string,
  app: DeveloperApp,
  next: DeveloperApp['status'],
  publication: DeveloperPublication | null = app.publication && { ...app.publication, listed: false },
  feedback: DeveloperFeedback | null = null,
) {
  const result = await db.query(
    `UPDATE auth_client c SET developer_status=$4, disabled=($4='retired'), "updatedAt"=CURRENT_TIMESTAMP,
      developer_publication=$5::jsonb,developer_feedback=$6,
      developer_submission=CASE WHEN $4='submitted' THEN gen_random_uuid()
        WHEN $4='published' THEN developer_submission ELSE NULL END
    WHERE c."userId"=$1 AND c.client_id=$2 AND c.developer_status=$3 AND ${managed} AND NOT c.disabled`,
    [owner, app.client_id, app.status, next, publication, feedback],
  );
  if (result.rowCount !== 1) refused(409);
}

const reviewColumns = `${columns},c."userId" AS owner,c.developer_submission::text AS submission_id`;
function validated(row: ReviewClient | undefined): ReviewClient {
  if (
    !row ||
    !row.owner ||
    !validDeveloperClaims(row.claims) ||
    !row.submission_id ||
    row.feedback !== null ||
    !validDeveloperName(row.name) ||
    !isDeveloperClientId(row.client_id) ||
    !developerPlatforms.includes(row.platform)
  )
    refused(409);
  const publication = developerPublication(row.publication, row.redirect_uri);
  if (!publication) refused(409);
  return { ...row, publication };
}

// Trusted operators inspect the same immutable submission used for the decision.
export async function reviewQueue(pool: Pool, after = '') {
  if (after !== '' && !isDeveloperClientId(after)) refused();
  const { rows } = await pool.query<ReviewClient>(
    `SELECT ${reviewColumns} FROM auth_client c
      WHERE c.developer_status='submitted' AND ${managed} AND NOT c.disabled AND c.client_id>$1
      ORDER BY client_id LIMIT 21`,
    [after],
  );
  return { apps: rows.slice(0, 20).map(validated), next: rows.length > 20 ? rows[19]!.client_id : null };
}

export async function reviewCandidate(pool: Pool | PoolClient, clientId: string): Promise<ReviewClient> {
  if (!isDeveloperClientId(clientId)) refused();
  const { rows } = await pool.query<ReviewClient>(
    `SELECT ${reviewColumns} FROM auth_client c
       WHERE c.client_id=$1 AND c.developer_status IN ('submitted','published') AND ${managed} AND NOT c.disabled`,
    [clientId],
  );
  return validated(rows[0]);
}

export async function reviewApp(pool: Pool, review: AppReview) {
  if (
    !isDeveloperClientId(review.client_id) ||
    !['publish', 'reject', 'suspend'].includes(review.decision) ||
    (review.decision !== 'publish' && !developerFeedbackKinds.includes(review.reason)) ||
    (review.decision === 'publish' && 'reason' in review)
  )
    refused();
  await locked(pool, review.owner, review.client_id, async (db) => {
    const app = await reviewCandidate(db, review.client_id);
    if (
      app.status !== (review.decision === 'suspend' ? 'published' : 'submitted') ||
      app.status !== review.status ||
      app.owner !== review.owner ||
      app.submission_id !== review.submission_id ||
      app.name !== review.name ||
      !validDeveloperClaims(review.claims) ||
      JSON.stringify(app.claims) !== JSON.stringify(review.claims) ||
      app.app_id !== review.app_id ||
      app.platform !== review.platform ||
      app.redirect_uri !== review.redirect_uri ||
      review.feedback !== null ||
      app.publication.homepage !== review.publication?.homepage ||
      app.publication.privacy !== review.publication.privacy ||
      app.publication.support !== review.publication.support ||
      app.publication.listed !== review.publication.listed
    )
      refused(409);
    if (review.decision === 'publish') await transition(db, app.owner, app, 'published', app.publication);
    else
      await transition(
        db,
        app.owner,
        app,
        review.decision === 'reject' ? 'testing' : 'retired',
        undefined,
        review.reason,
      );
  });
}

export async function appDirectory(pool: Pool, after: string | null, eligible: (owner: string) => Promise<boolean>) {
  if (after !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(after)) refused();
  const { rows } = await pool.query<DeveloperApp & { owner: string }>(
    `SELECT DISTINCT ON (c.developer_app) ${columns},c."userId" AS owner FROM auth_client c
       JOIN auth_client_coverage v USING(client_id)
       WHERE c.developer_status='published' AND c.developer_publication->>'listed'='true'
         AND NOT c.disabled AND ${managed} AND v.ready
         AND c.developer_app > $1::uuid
         AND NOT EXISTS (SELECT 1 FROM auth_client_reduction r WHERE r.client_id=c.client_id)
       ORDER BY c.developer_app,c.client_id LIMIT 21`,
    [after ?? '00000000-0000-0000-0000-000000000000'],
  );
  const apps: DirectoryApp[] = [];
  const owners = new Map<string, boolean>();
  const scanned = rows.slice(0, 20);
  // One Access decision per publisher, without holding an Auth lease during those reads.
  const publishers = [...new Set(scanned.map((app) => app.owner).filter(Boolean))];
  for (let offset = 0; offset < publishers.length; offset += 4) {
    await Promise.all(
      publishers.slice(offset, offset + 4).map(async (owner) => {
        owners.set(owner, await eligible(owner));
      }),
    );
  }
  for (const app of scanned) {
    const publication = developerPublication(app.publication, app.redirect_uri);
    if (
      !publication?.listed ||
      !app.owner ||
      !validDeveloperName(app.name) ||
      !developerPlatforms.includes(app.platform)
    )
      continue;
    if (!owners.get(app.owner)) continue;
    const { homepage, privacy, support } = publication;
    apps.push({ app_id: app.app_id, name: app.name, platform: app.platform, homepage, privacy, support });
  }
  return { apps, next: rows.length > 20 ? scanned[19]!.app_id : null };
}
