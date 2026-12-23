import { createHash, randomBytes } from 'node:crypto';
import { decodeProtectedHeader, importJWK, jwtVerify, type JWK } from 'jose';
import type { Pool } from 'pg';

const registration = '/sessions/bind';
const renewal = '/sessions/refresh';
const prefix = '__Host-rezics-bound-';
const attributes = 'Path=/; Secure; HttpOnly; SameSite=Lax';
const lifetime = 300;
const bytes = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const headers = { 'cache-control': 'private, no-store' };
const denied = () => new Response(null, { status: 403, headers });

// Chrome and the structured-fields specification differ on quoting these two strings.
function field(value: string | null) {
  if (!value || value.length > 4096) return;
  return /^(?:"([A-Za-z0-9_.-]+)"|([A-Za-z0-9_.-]+))$/.exec(value)?.slice(1).find(Boolean);
}

type Binding = { handle: string; challenge: string; public_key: JWK | null };

export function browserBinding(db: Pool, issuer: string) {
  const enabled = issuer.startsWith('https:');
  return {
    // Only the credential establishment path may offer registration. Merely presenting
    // a session or switching accounts must never issue a new registration challenge.
    async offer(session: string, response: Response) {
      if (!enabled) return response;
      const challenge = bytes();
      const inserted = await db.query(
        `INSERT INTO auth_browser_binding(session_id,handle,challenge,challenge_expires)
         VALUES($1,$2,$3,clock_timestamp()+interval '90 seconds') ON CONFLICT DO NOTHING`,
        [session, bytes(), digest(challenge)],
      );
      if (inserted.rowCount === 1)
        response.headers.set('Secure-Session-Registration', `(ES256);path="${registration}";challenge="${challenge}"`);
      return response;
    },
    async permits(session: string, request: Headers) {
      if (!enabled) return true;
      const row = (
        await db.query<{ handle: string; grant_digest: string; valid: boolean }>(
          `SELECT handle,grant_digest,grant_expires>clock_timestamp() AS valid
         FROM auth_browser_binding WHERE session_id=$1 AND public_key IS NOT NULL`,
          [session],
        )
      ).rows[0];
      if (!row) return true;
      const name = prefix + row.handle + '=';
      const matches = request
        .get('cookie')
        ?.split(';')
        .map((c) => c.trim())
        .filter((c) => c.startsWith(name));
      return Boolean(row.valid && matches?.length === 1 && digest(matches[0]!.slice(name.length)) === row.grant_digest);
    },
    // Only forward short grants when restoring a saved login. Never put them in the chooser cookie.
    savedHeaders(request: Headers, pair: string) {
      const grants =
        request
          .get('cookie')
          ?.split(';')
          .map((c) => c.trim())
          .filter((c) => c.startsWith(prefix)) ?? [];
      return new Headers({ cookie: [pair, ...grants].join('; ') });
    },
    async route(request: Request, activeSession: () => Promise<string | undefined>) {
      const url = new URL(request.url);
      const registering = url.pathname === registration;
      if (!registering && url.pathname !== renewal) return;
      const origin = request.headers.get('origin');
      if (
        !enabled ||
        url.origin !== issuer ||
        url.search ||
        request.method !== 'POST' ||
        (origin && origin !== issuer) ||
        request.headers.get('sec-fetch-site') === 'cross-site'
      )
        return denied();
      const token = field(request.headers.get('Secure-Session-Response'));
      const id = registering ? await activeSession() : field(request.headers.get('Sec-Secure-Session-Id'));
      if (!id) return denied();
      if (!registering && !request.headers.has('Secure-Session-Response')) {
        const challenge = bytes();
        const issued = await db.query(
          `UPDATE auth_browser_binding b SET challenge=$2,challenge_expires=clock_timestamp()+interval '90 seconds'
           FROM session s WHERE b.handle=$1 AND b.public_key IS NOT NULL AND s.id=b.session_id
           AND s."expiresAt">clock_timestamp()`,
          [id, digest(challenge)],
        );
        if (!issued.rowCount) return Response.json({ continue: false }, { headers });
        return new Response(null, {
          status: 403,
          headers: { ...headers, 'Secure-Session-Challenge': `"${challenge}"` },
        });
      }
      if (!token) return denied();
      const row = (
        await db.query<Binding>(
          `SELECT handle,public_key,challenge FROM auth_browser_binding
         WHERE ${registering ? 'session_id=$1 AND public_key IS NULL' : 'handle=$1 AND public_key IS NOT NULL'}
         AND challenge IS NOT NULL AND challenge_expires>clock_timestamp()`,
          [id],
        )
      ).rows[0];
      if (!row) return denied();
      let key: JWK;
      try {
        const head = decodeProtectedHeader(token);
        if (head.typ !== 'dbsc+jwt' || head.alg !== 'ES256' || registering !== Boolean(head.jwk)) return denied();
        const jwk = row.public_key ?? head.jwk;
        if (
          !jwk ||
          jwk.d !== undefined ||
          jwk.kty !== 'EC' ||
          jwk.crv !== 'P-256' ||
          typeof jwk.x !== 'string' ||
          typeof jwk.y !== 'string'
        )
          return denied();
        key = { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
        const { payload } = await jwtVerify(token, await importJWK(key, 'ES256'), {
          algorithms: ['ES256'],
          typ: 'dbsc+jwt',
        });
        if (typeof payload.jti !== 'string' || digest(payload.jti) !== row.challenge) return denied();
      } catch {
        return denied();
      }
      const grant = bytes();
      const updated = await db.query(
        `UPDATE auth_browser_binding b SET challenge=NULL,public_key=$3,grant_digest=$4,
         grant_expires=clock_timestamp()+make_interval(secs=>$5)
         FROM session s WHERE b.handle=$1 AND b.challenge=$2 AND b.challenge_expires>clock_timestamp()
         AND s.id=b.session_id AND s."expiresAt">clock_timestamp() AND (b.public_key IS NULL)=$6`,
        [row.handle, row.challenge, key, digest(grant), lifetime, registering],
      );
      if (updated.rowCount !== 1) return denied();
      const name = prefix + row.handle;
      return Response.json(
        {
          session_identifier: row.handle,
          refresh_url: renewal,
          scope: { origin: issuer, include_site: false, scope_specification: [] },
          credentials: [{ type: 'cookie', name, attributes }],
        },
        { headers: { ...headers, 'set-cookie': `${name}=${grant}; ${attributes}; Max-Age=${lifetime}` } },
      );
    },
  };
}
