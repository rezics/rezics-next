import { createHash, hkdfSync, randomBytes } from 'node:crypto';
import { serializeCookie } from 'better-call';
import { EncryptJWT, jwtDecrypt } from 'jose';
import type { Pool } from 'pg';
import {
  isSocialProvider,
  type SocialIdentity,
  type SocialProvider,
  type SocialProviders,
} from './social-providers.ts';

type Binding = { flow: string; sessionId: string | null; linkAccountId?: string };
type Attempt = Binding & { provider: SocialProvider; state: string; verifier: string; nonce: string };
type Completion = Binding & { identity: SocialIdentity };
type Stage = 'authorize' | 'complete';
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const privateHeaders = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

/** The provider receives only an opaque state. A single in-flight cookie is bound to the
 * initiating tab's flow, the reviewed operation, and the issuer session at initiation. */
export function createSocialFlow({
  providers,
  issuer,
  secret,
  database,
}: {
  providers: SocialProviders;
  issuer: string;
  secret: string;
  database: Pool;
}) {
  const secure = issuer.startsWith('https:');
  const name = (secure ? '__Host-' : '') + 'rezics-social';
  const key = new Uint8Array(hkdfSync('sha256', secret, issuer, 'rezics.auth.social.v1', 32));
  const cookie = (value: string, maxAge: number) =>
    serializeCookie(name, value, { path: '/', secure, httpOnly: true, sameSite: 'lax', maxAge });

  // Only the digest of a randomized, encrypted cookie reaches the database. A crash
  // can abandon a flow, but no replay marker has to survive in order to reject it.
  async function issue(stage: Stage, fields: Attempt | Completion, seconds: number) {
    const value = await new EncryptJWT({ ...fields })
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setIssuer(issuer)
      .setAudience(stage)
      .setExpirationTime(Math.floor(Date.now() / 1000) + seconds)
      .encrypt(key);
    if (value.length > 3800) throw new Error('Social sign-in exceeds cookie budget');
    await database.query(
      "INSERT INTO auth_social_flow(digest,expires_at) VALUES ($1,statement_timestamp()+$2 * interval '1 second')",
      [digest(value), seconds],
    );
    return cookie(value, seconds);
  }

  async function read<T extends Attempt | Completion>(request: Request, stage: Stage) {
    const matches = (request.headers.get('cookie') ?? '')
      .split(';')
      .map((v) => v.trim())
      .filter((v) => v.startsWith(name + '='));
    if (matches.length !== 1 || matches[0].length > 3900) return null;
    const value = matches[0].slice(name.length + 1);
    try {
      const { payload } = await jwtDecrypt<T>(value, key, {
        issuer,
        audience: stage,
        requiredClaims: ['exp'],
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
      });
      return { payload, digest: digest(value) };
    } catch {
      return null;
    }
  }

  async function consume(hash: string) {
    const removed = await database.query(
      'DELETE FROM auth_social_flow WHERE digest=$1 AND expires_at > statement_timestamp()',
      [hash],
    );
    return removed.rowCount === 1;
  }

  function redirect(link: boolean, result: 'signin' | 'link' | 'error', replacement?: string) {
    const headers = new Headers(privateHeaders);
    headers.set('Location', issuer + (link ? '/security' : '/login') + '?social=' + result);
    if (replacement) headers.set('Set-Cookie', replacement);
    return new Response(null, { status: 303, headers });
  }

  return {
    async start(
      _request: Request,
      provider: SocialProvider,
      flow: string,
      sessionId: string | null,
      linkAccountId?: string,
    ) {
      const attempt = {
        provider,
        flow,
        sessionId,
        linkAccountId,
        state: random(),
        verifier: random(),
        nonce: random(),
      };
      const url = await providers.authorize(provider, attempt);
      return Response.json(
        { url },
        { headers: { ...privateHeaders, 'Set-Cookie': await issue('authorize', attempt, 600) } },
      );
    },

    async callback(request: Request) {
      const url = new URL(request.url);
      const provider = url.pathname.slice('/api/auth/callback/'.length);
      if (!isSocialProvider(provider) || !providers.enabled.includes(provider))
        return new Response(null, { status: 404, headers: privateHeaders });
      const attempt = await read<Attempt>(request, 'authorize');
      if (!attempt || attempt.payload.provider !== provider || url.search.length > 16384)
        return redirect(false, 'error');
      const { flow, sessionId, linkAccountId, state, verifier, nonce } = attempt.payload;
      const link = linkAccountId !== undefined;
      const states = url.searchParams.getAll('state');
      if (states.length !== 1 || states[0] !== state || !(await consume(attempt.digest)))
        return redirect(link, 'error');
      const codes = url.searchParams.getAll('code');
      if (url.searchParams.has('error') || codes.length !== 1 || !codes[0] || codes[0].length > 8192)
        return redirect(link, 'error', cookie('', 0));
      try {
        // Consume before the network call. No Auth checkout spans a provider request.
        const identity = await providers.exchange(provider, { code: codes[0], verifier, nonce });
        if (identity.provider !== provider) return redirect(link, 'error', cookie('', 0));
        const completion = await issue('complete', { flow, sessionId, linkAccountId, identity }, 120);
        return redirect(link, link ? 'link' : 'signin', completion);
      } catch {
        return redirect(link, 'error', cookie('', 0));
      }
    },

    async finish(request: Request, flow: string) {
      const result = await read<Completion>(request, 'complete');
      if (!result || result.payload.flow !== flow || !(await consume(result.digest))) return null;
      const { sessionId, linkAccountId, identity } = result.payload;
      return { sessionId, linkAccountId, identity };
    },
  };
}
