import { randomUUID } from 'node:crypto';
import {
  developerClaims,
  isDeveloperClientId,
  validConnectProfile,
  validDeveloperClaims,
  type ConnectClaimPreview,
  type ConnectProfile,
  type ConnectReadingStatus,
  type DeveloperClaim,
} from '@rezics/auth-contract';
import type { Pool, PoolClient } from 'pg';
import { refused } from './developer-apps.ts';
import { validIdentityEmail } from './account-identity.ts';

export type ConnectProfileReader = (account: string) => Promise<ConnectProfile | null>;
export type SharingState = {
  approval: string | null;
  version: string | null;
  shared: DeveloperClaim[];
};
export type ClaimBinding = {
  reading_status?: ConnectReadingStatus;
  approval: string;
  values: Partial<Record<DeveloperClaim, string>>;
};

export function requestedClaims(scope: string) {
  const tokens = scope.split(' ');
  const optional = tokens.filter((name) => name !== 'openid');
  if (tokens.length !== optional.length + 1 || !validDeveloperClaims(optional)) refused();
  return developerClaims.filter((name) => optional.includes(name));
}

export async function claimPreview(
  db: Pool | PoolClient,
  readProfile: ConnectProfileReader,
  account: string,
  requested: DeveloperClaim[],
) {
  const claims: Omit<ConnectClaimPreview, 'reading_status'> = {};
  if (requested.includes('profile')) {
    const profile = await readProfile(account);
    claims.profile = validConnectProfile(profile)
      ? { name: profile.name, preferred_username: profile.preferred_username }
      : null;
  }
  if (requested.includes('email')) {
    const { rows } = await db.query<{ email: string | null; email_verified: boolean }>(
      'SELECT email,"emailVerified" AS email_verified FROM "user" WHERE id=$1',
      [account],
    );
    const row = rows[0];
    if (!row || !validIdentityEmail(row.email) || typeof row.email_verified !== 'boolean') refused(503);
    claims.email = row.email === null ? null : { email: row.email, email_verified: row.email_verified };
  }
  return claims;
}

// Same transaction and erasure fence as the consent change. The activity row
// records a choice, never a claim value, publisher or protocol identifier.
async function sharingEvent(db: PoolClient, account: string, kind: 'app_sharing_approved' | 'app_sharing_reduced') {
  await db.query(
    `INSERT INTO auth_security_activity AS history(account_id,events)
      VALUES ($1,jsonb_build_array(jsonb_build_object('kind',$2::text,'at',
        to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))))
      ON CONFLICT (account_id) DO UPDATE SET events=EXCLUDED.events || (history.events - 19)`,
    [account, kind],
  );
}

// A newer decision replaces the previous data window without changing the sign-in revision.
// A narrower selection keeps the same approval, so an issued token may still read retained fields.
export async function approveSharing(
  db: PoolClient,
  account: string,
  client: string,
  selected: DeveloperClaim[],
  previous: SharingState,
) {
  const approval = randomUUID();
  await db.query(
    `UPDATE auth_consent SET connect_revision=gen_random_uuid(),connect_shared=$3,
      connect_approval=$4,connect_until=CASE WHEN $4::uuid IS NOT NULL THEN clock_timestamp()+interval '5 minutes' END
     WHERE account_id=$1 AND client_id=$2`,
    [account, client, selected, selected.length ? approval : null],
  );
  if (selected.length) await sharingEvent(db, account, 'app_sharing_approved');
  else if (previous.approval) await sharingEvent(db, account, 'app_sharing_reduced');
  return approval;
}

export async function listSharing(db: Pool, account: string, selection: { after: unknown } | { client: string }) {
  const exact = 'client' in selection;
  const key = exact ? selection.client : selection.after;
  if (key !== undefined && (typeof key !== 'string' || !isDeveloperClientId(key))) refused();
  const { rows } = await db.query<{
    client_id: string;
    name: string;
    claims: DeveloperClaim[];
    expires_at: Date;
    revision: string;
  }>(
    `SELECT a.client_id,c.display_name AS name,a.connect_shared AS claims,a.connect_until AS expires_at,
      a.connect_revision AS revision FROM auth_consent a JOIN auth_client c USING(client_id)
     WHERE a.account_id=$1 AND a.connect_until>CURRENT_TIMESTAMP AND a.client_id ${exact ? '=' : '>'} $2
       AND a.connect_approval IS NOT NULL AND a.connect_revision IS NOT NULL
       AND a.scopes=ARRAY['openid']::text[] AND a.pending_reference IS NULL
       AND NOT c.disabled AND NOT c.erasure_fenced AND NOT c.first_party AND c.display_name_writer=1
       AND c.developer_app IS NOT NULL AND (c.developer_status='published' OR
         ((c."userId"=$1 OR c.developer_organization_revision IS NOT NULL) AND c.developer_status IN ('testing','submitted')))
     ORDER BY a.client_id LIMIT 21`,
    [account, key ?? ''],
  );
  const grants = rows.slice(0, 20).map((row) => {
    if (!validDeveloperClaims(row.claims) || !row.claims.length || !isDeveloperClientId(row.client_id)) refused(503);
    return { ...row, expires_at: row.expires_at.toISOString() };
  });
  return { account_id: account, grants, next: rows.length > 20 ? grants[19]!.client_id : null };
}

export async function narrowSharing(
  db: PoolClient,
  account: string,
  client: string,
  revision: unknown,
  retain: unknown,
) {
  if (
    typeof revision !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(revision) ||
    !validDeveloperClaims(retain)
  )
    refused();
  const claims = developerClaims.filter((item) => retain.includes(item));
  const changed = await db.query(
    `UPDATE auth_consent SET connect_shared=$4,connect_revision=gen_random_uuid(),
        connect_approval=CASE WHEN cardinality($4::text[])>0 THEN connect_approval END,
        connect_until=CASE WHEN cardinality($4::text[])>0 THEN connect_until END
     WHERE account_id=$1 AND client_id=$2 AND connect_revision=$3
       AND connect_until>clock_timestamp() AND connect_approval IS NOT NULL
       AND scopes=ARRAY['openid']::text[] AND pending_reference IS NULL
       AND connect_shared @> $4::text[] AND cardinality(connect_shared)>cardinality($4::text[])`,
    [account, client, revision, claims],
  );
  if (changed.rowCount !== 1) refused(409);
  await sharingEvent(db, account, 'app_sharing_reduced');
  return { account_id: account, client_id: client, revision, claims };
}
