import { lstatSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { createKernelClient } from '@rezics/client';
import { manualAgentToken } from '@rezics/client/agent';
import { type BlogClient, blogClient } from '@rezics/client/blog';
import {
  connectPersonalAgent,
  disconnectPersonalAgent,
  observePersonalAgent,
  resumePersonalAgent,
  PersonalSessionError,
  personalAgentPageCommandAllowed,
  personalAgentPageQueryAllowed,
} from '@rezics/client/personal-agent';
import { openPersonalSessionStore } from '@rezics/client/personal-store';
import { directory, origin } from './project.ts';

// One explicitly approved host and account per OS user. No path or issuer from blog.json.
const home = join(userInfo().homedir, '.rezics-blog');
const path = join(home, 'session.sqlite');

function host() {
  if (
    [
      process.env.REZICS_AGENT_SESSION,
      process.env.REZICS_AGENT_PUBLISHER_KEY_FILE,
      process.env.REZICS_AGENT_PUBLISHING_AS,
      process.env.REZICS_ISSUER_ORIGIN,
      process.env.REZICS_AUTH_ORIGIN,
    ].some((setting) => setting !== undefined)
  )
    throw new Error(
      'Use the dedicated Blog sign-in without Agent connections, publishing credentials or issuer overrides.',
    );
}

function store() {
  try {
    directory(home);
    return openPersonalSessionStore(path);
  } catch {
    throw new Error('Use a private ~/.rezics-blog directory owned by your user with permissions 0700.');
  }
}

function pairingOnly() {
  if (process.env.REZICS_ACCESS_TOKEN !== undefined || process.env.REZICS_ORIGIN !== undefined)
    throw new Error('Unset REZICS_ACCESS_TOKEN and REZICS_ORIGIN to use the paired Blog connection.');
}

function failure(error: unknown): never {
  throw new Error(
    error instanceof PersonalSessionError
      ? error.message
      : 'Blog sign-in unavailable. Check Account Security before trying again.',
  );
}

function permissions(scope: string) {
  const selected = new Set(scope.split(','));
  if ([...selected].some((value) => !['read', 'draft', 'publish', 'manage'].includes(value)))
    throw new Error('Use comma-separated Blog permissions from read, draft, publish and manage.');
  if ((selected.has('publish') || selected.has('manage')) && !selected.has('draft'))
    throw new Error('Include draft when requesting publish or manage.');
  selected.add('read');
  return [...selected].map((value) => 'agent_blog:' + value);
}

export async function account(
  command: 'login' | 'logout' | 'whoami',
  name?: string,
  options: { scope?: string; api?: string; issuer?: string } = {},
) {
  host();
  pairingOnly();
  const accountId = process.env.REZICS_ACCOUNT_ID;
  if (command === 'login' && (!process.stdin.isTTY || !process.stderr.isTTY))
    throw new Error('Run login in your own terminal so the approval code stays private.');
  const scopes = permissions(options.scope ?? 'read');
  const storage = store();
  const stop = new AbortController();
  const cancel = () => stop.abort();
  process.once('SIGINT', cancel);
  try {
    if (command === 'logout') {
      await disconnectPersonalAgent(storage, accountId);
      console.log('Blog connection revoked.');
      return;
    }
    const view =
      command === 'login'
        ? await connectPersonalAgent(storage, {
            name: name!,
            scopes,
            signal: stop.signal,
            ...(accountId !== undefined && { accountId }),
            ...(options.api && { origin: options.api }),
            ...(options.issuer && { issuer: options.issuer }),
            showCode(code, url) {
              console.error(
                `Open ${url} and enter ${code} privately. Check the account, permissions and duration before approving.`,
              );
            },
          })
        : observePersonalAgent(storage, accountId);
    console.log(
      JSON.stringify({
        name: view.name,
        accountId: view.accountId,
        origin: view.origin,
        scopes: view.scopes,
        lifetime: view.lifetime,
        approvedUntil: new Date(view.approvedUntil).toISOString(),
      }),
    );
  } catch (error) {
    failure(error);
  } finally {
    process.removeListener('SIGINT', cancel);
    storage.close();
  }
}

export async function authenticated(target?: { api: string; accountId: string }) {
  host();
  const { REZICS_ACCESS_TOKEN: token, REZICS_ACCOUNT_ID: pin } = process.env;
  if (target && pin !== undefined && target.accountId !== pin) throw new Error('The connected account differs.');
  if (token !== undefined) {
    if (!pin) throw new Error('Set REZICS_ACCOUNT_ID for your access token.');
    if (lstatSync(path, { throwIfNoEntry: false })) {
      const storage = store();
      try {
        if (storage.load().value !== null) throw new Error('Log out of the paired Blog account before using a token.');
      } finally {
        storage.close();
      }
    }
    const api = origin(process.env.REZICS_ORIGIN ?? 'https://api.rezics.com');
    if (target && target.api !== api) throw new Error('REZICS_ORIGIN must match the connected API.');
    const headers = { Authorization: 'Bearer ' + manualAgentToken(pin, token) };
    return { api, accountId: pin, client: blogClient(createKernelClient(api, { headers })), authorize: undefined };
  }
  pairingOnly();
  if (!lstatSync(path, { throwIfNoEntry: false })) throw new Error('Run rezics-blog login NAME in your own terminal.');
  const storage = store();
  try {
    const expected = target?.accountId ?? pin;
    const view = observePersonalAgent(storage, expected);
    if (target && view.origin !== target.api)
      throw new PersonalSessionError('The connected Blog and the approved host differ.');
    if (view.scopes.some((scope) => !scope.startsWith('agent_blog:')))
      throw new PersonalSessionError('Use a dedicated Blog connection.');
    const session = await resumePersonalAgent(storage, view.accountId);
    if (session.origin !== view.origin || session.sessionId !== view.sessionId)
      throw new PersonalSessionError('The approved host changed. Check whoami before retrying.');
    const remote = blogClient(createKernelClient(session.origin, { fetch: session.fetch }));
    function authorize(op: string) {
      if (!session.isActive() || !session.allows('page.change') || !personalAgentPageCommandAllowed(session.scopes, op))
        throw new Error('Approve a Blog connection with permission for this change.');
    }
    const client: Pick<BlogClient, 'read' | 'change'> = {
      read(query, signal) {
        if (
          !session.isActive() ||
          !session.allows('page.read') ||
          !personalAgentPageQueryAllowed(session.scopes, query.op)
        )
          throw new Error('Approve a Blog connection with permission to read this Page.');
        return remote.read(query, signal);
      },
      change(accountId, command, key, signal) {
        if (session.accountId !== accountId) throw new Error('The approved account differs.');
        authorize(command.op);
        return remote.change(accountId, command, key, signal);
      },
    };
    process.once('exit', () => storage.close());
    return { api: session.origin, accountId: session.accountId, client, authorize };
  } catch (error) {
    storage.close();
    failure(error);
  }
}
