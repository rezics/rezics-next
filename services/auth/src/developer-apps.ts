import {
  developerClientLimit as maxClients,
  developerPlatforms,
  developerRedirectUri,
  validDeveloperName,
  isDeveloperClientId,
  type DeveloperClient as DeveloperApp,
} from '@rezics/auth-contract';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { configureClientLabel } from './metadata-scrub.ts';

export type AppReview = Pick<DeveloperApp, 'app_id' | 'client_id' | 'name' | 'redirect_uri' | 'platform'> & {
  owner: string;
  decision: 'publish' | 'reject' | 'suspend';
};

export function refused(status = 400): never {
  throw Object.assign(new Error('Developer request refused'), { status });
}

function exact(input: Record<string, unknown>, keys: string[]) {
  if (Object.keys(input).some((key) => !keys.includes(key))) refused();
}

const columns = `c.developer_app::text AS app_id,c.client_id,c.display_name AS name,
  c."applicationType" AS platform,c."redirectUris"->>0 AS redirect_uri,c.developer_status AS status`;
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
  if (!app || !app.owner || !app.name || developerRedirectUri(app.redirect_uri) !== app.redirect_uri) refused(403);
  return app;
}

async function inventory(connection: PoolClient, owner: string) {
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
  if (action === 'create') exact(input, ['action', 'account_id', 'name', 'platform', 'redirect_uri', 'app_id']);
  else if (action === 'retire' || action === 'submit') exact(input, ['action', 'account_id', 'client_id']);
  else if (action !== 'list') refused();
  const id = action === 'create' ? `app-${randomUUID()}` : action === 'list' ? '' : input.client_id;
  if (typeof id !== 'string' || (id && !isDeveloperClientId(id))) refused();
  return locked(pool, owner, id, async (db) => {
    const rows = await inventory(db, owner);
    if (action === 'list') return { account_id: owner, apps: rows };
    if (action === 'create') {
      const { name, platform } = input;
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
          developer_status,"createdAt","updatedAt")
         VALUES ($1,$2,false,ARRAY['openid'],$3,$4,jsonb_build_array($5::text),'none',true,
          '["authorization_code"]','["code"]',$6,'testing',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        [id, owner, name, platform, uri, group],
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
      await transition(db, owner, selected, action === 'submit' ? 'submitted' : 'retired');
    }
    await recheck();
    return { account_id: owner, apps: await inventory(db, owner) };
  });
}

async function transition(db: PoolClient, owner: string, app: DeveloperApp, next: DeveloperApp['status']) {
  const result = await db.query(
    `UPDATE auth_client c SET developer_status=$4, disabled=($4='retired'), "updatedAt"=CURRENT_TIMESTAMP
    WHERE c."userId"=$1 AND c.client_id=$2 AND c.developer_status=$3 AND ${managed} AND NOT c.disabled`,
    [owner, app.client_id, app.status, next],
  );
  if (result.rowCount !== 1) refused(409);
}

// Trusted application code only. Approval is for one immutable callback and platform.
export async function reviewQueue(pool: Pool, after = '') {
  if (after !== '' && !isDeveloperClientId(after)) refused();
  const { rows } = await pool.query<DeveloperApp & { owner: string }>(
    `SELECT ${columns},c."userId" AS owner FROM auth_client c
      WHERE c.developer_status='submitted' AND ${managed} AND NOT c.disabled AND c.client_id>$1
      ORDER BY client_id LIMIT 21`,
    [after],
  );
  return { apps: rows.slice(0, 20), next: rows.length > 20 ? rows[19]!.client_id : null };
}

export async function reviewApp(pool: Pool, review: AppReview) {
  if (!isDeveloperClientId(review.client_id) || !['publish', 'reject', 'suspend'].includes(review.decision)) refused();
  await locked(pool, review.owner, review.client_id, async (db) => {
    const app = (await inventory(db, review.owner)).find((row) => row.client_id === review.client_id);
    if (
      !app ||
      app.status !== (review.decision === 'suspend' ? 'published' : 'submitted') ||
      app.name !== review.name ||
      app.app_id !== review.app_id ||
      app.platform !== review.platform ||
      app.redirect_uri !== review.redirect_uri
    )
      refused(409);
    if (review.decision === 'publish' && !app.redirect_uri.startsWith('https://')) refused();
    await transition(
      db,
      review.owner,
      app,
      review.decision === 'publish' ? 'published' : review.decision === 'reject' ? 'testing' : 'retired',
    );
  });
}
