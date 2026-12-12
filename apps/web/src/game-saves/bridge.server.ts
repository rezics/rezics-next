import { ApplicationDataError, readGameSave, writeGameSave } from '@rezics/client';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { readAdmittedResult } from '../kernel/exposure';
import { MediaProblem } from '../media/kernel';
import type { Locale } from '../paraglide/runtime';
import { boundedBytes, rawJson } from '../security/bounded-body';
import { isDocumentNavigation } from '../security/document-navigation';
import type { SessionEnv } from '../session/client';
import { isAllowedSiteOrigin } from '../session/csrf';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { validatePublicOrigin } from '../shell/origin';
import { approvalPage } from './approval';
import { gameCommand, performGameCommand, resolveGame } from './operations';
import { gameSaveKey, registeredGames } from './registration';

type GameSaveEnv = Partial<SessionEnv> & { PUBLIC_ORIGIN?: string; GAME_SAVE_APPS?: string };
const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};
const refused = (status: number) => new Response(null, { status, headers });
const json = (data: unknown) => Response.json(data, { headers });

function refusal(error: unknown) {
  const status =
    error instanceof ApplicationDataError ? error.status : error instanceof MediaProblem ? error.problem.status : 503;
  return refused([400, 401, 403, 404, 409, 413, 422, 429].includes(status) ? status : 503);
}

export async function gameSaveResponse(
  request: Request,
  env: GameSaveEnv,
  locale: Locale,
  stylesheet: () => Promise<string>,
): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (
      url.protocol !== 'https:' ||
      url.origin !== validatePublicOrigin(env.PUBLIC_ORIGIN) ||
      !isAllowedSiteOrigin(request, url.origin, env.SITE_ORIGINS) ||
      request.headers.has('authorization')
    )
      return refused(403);
    const games = registeredGames(env.GAME_SAVE_APPS, url.origin);
    if (url.pathname === '/game-saves/connect') {
      if (request.method !== 'GET' || !isDocumentNavigation(request)) return refused(403);
      const slug = url.searchParams.get('game');
      const registration = games.find((item) => !item.retired && item.game === slug);
      if (!registration || url.searchParams.size !== 1) return refused(404);
      const css = await stylesheet();
      try {
        await prepareSession(request, env);
        const accountId = sessionSubject(request);
        const credential = viewerCredential(request);
        const csrf = requestCsrfToken(request);
        if (!accountId || !credential || !csrf)
          return approvalPage(request, locale, css, { registration, approval: 'signed-out' });
        if (!hasKernelOrigin()) return approvalPage(request, locale, css, { registration, approval: 'unavailable' });
        const { generation, writable } = await readGameSave(
          kernelClient(locale, credential),
          accountId,
          await gameSaveKey(registration),
          request.signal,
        );
        return approvalPage(request, locale, css, {
          registration,
          approval: { accountId, csrf, generation, writable },
        });
      } catch {
        return approvalPage(request, locale, css, { registration, approval: 'unavailable' });
      }
    }
    if (url.pathname !== '/api/game-saves' || url.search) return refused(404);
    if (request.method !== 'POST') return refused(405);
    if (
      request.headers.get('origin') !== url.origin ||
      !request.headers.get('x-csrf-token') ||
      request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
    )
      return refused(403);
    await prepareSession(request, env);
    const accountId = sessionSubject(request);
    const credential = viewerCredential(request);
    if (!accountId || !credential || !requestCsrfToken(request)) return refused(401);
    if (!hasKernelOrigin()) return refused(503);
    let body: unknown;
    try {
      body = rawJson(await boundedBytes(request, 132 * 1024));
    } catch (error) {
      return refused(error instanceof RangeError ? 413 : 400);
    }
    const parsed = v.safeParse(gameCommand, body);
    if (!parsed.success) return refused(400);
    const command = parsed.output;
    if (command.op === 'games') {
      const { state, admitted } = await readAdmittedResult(credential);
      if (state === 'unavailable') return refused(503);
      return admitted.includes('game_save.read') ? json({ games }) : refused(403);
    }
    const registration = resolveGame(games, command);
    if (!registration) return refused(404);
    const client = kernelClient(locale, credential);
    const gameKey = await gameSaveKey(registration);
    const record = await readGameSave(client, accountId, gameKey, request.signal);
    return json(
      await performGameCommand(command, record, (change) =>
        writeGameSave(client, accountId, { gameKey, ...change }, request.signal),
      ),
    );
  } catch (error) {
    return refusal(error);
  }
}
