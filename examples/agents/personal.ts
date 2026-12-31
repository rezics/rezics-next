import { AgentError, type PersonalAgentSession } from '@rezics/client/agent';
import { personalAgentStarts } from '@rezics/client/agent-starts';
import {
  PERSONAL_AGENT_SCOPES,
  PersonalSessionError,
  connectPersonalAgent,
  disconnectPersonalAgent,
  observePersonalAgent,
  resumePersonalAgent,
} from '@rezics/client/personal-agent';
import { openPersonalSessionStore } from './reader-store.ts';

const help = `rezics-agent connect --name "Reading desk" --scope agent_memos:read [--scope ...]
rezics-agent status
rezics-agent review
rezics-agent approve PROPOSAL_FILE POLICY_FILE [MINUTES]
rezics-agent activity
rezics-agent disconnect

Set REZICS_AGENT_SESSION to an absolute file in your own private directory (0700).
Choose a name you will recognize in Account Security. Enter the code only at the
address shown in this terminal. Each connection is for one account and one host.
Limit how long the host can act when you approve. Disconnect before changing accounts.

Preview a read-only setup offline with rezics-agent audit --start NAME.
Choose from ${personalAgentStarts.map((start) => start.id).join(', ')}.

Available permissions
${PERSONAL_AGENT_SCOPES.join('\n')}`;

function storeAt(path: string) {
  if (!path) throw new AgentError('Set REZICS_AGENT_SESSION to a private connection file.');
  try {
    return openPersonalSessionStore(path);
  } catch {
    throw new AgentError('Use an absolute connection path inside an owner-only directory (0700).');
  }
}

function failure(error: unknown): never {
  throw new AgentError(
    error instanceof PersonalSessionError
      ? error.message
      : 'Connection failed. Check the host settings and review active sessions in Account Security.',
    { code: 'personal_connection', next: 'check_access' },
  );
}

/** Host lifecycle only. No model-supplied account, key, endpoint, path or approval. */
export async function openPersonalAgent(path: string, accountId?: string) {
  const store = storeAt(path);
  try {
    const session = await resumePersonalAgent(store, accountId);
    process.once('exit', () => store.close());
    return session;
  } catch (error) {
    store.close();
    failure(error);
  }
}

export async function personalConnection(
  env: Readonly<Record<string, string | undefined>> = process.env,
  purpose: 'request' | 'review' = 'request',
): Promise<PersonalAgentSession | undefined> {
  if (env.REZICS_AGENT_SESSION === undefined) return;
  if (
    [
      env.REZICS_ORIGIN,
      env.REZICS_AUTH_ORIGIN,
      env.REZICS_ISSUER_ORIGIN,
      env.REZICS_ACCESS_TOKEN,
      env.REZICS_AGENT_PUBLISHER_KEY_FILE,
      env.REZICS_AGENT_PUBLISHING_AS,
      env.REZICS_AGENT_OPENING_SELECTION_FILE,
      env.REZICS_AGENT_COMMUNITY_SELECTION_FILE,
    ].some((item) => item !== undefined) ||
    env.REZICS_AGENT_ALLOW_LIBRARY_EXPORT === '1'
  )
    throw new AgentError(
      'Use one personal connection without endpoint overrides, other credentials, public approval or export.',
    );
  if (purpose === 'request') return openPersonalAgent(env.REZICS_AGENT_SESSION, env.REZICS_ACCOUNT_ID);

  const store = storeAt(env.REZICS_AGENT_SESSION);
  try {
    const view = observePersonalAgent(store, env.REZICS_ACCOUNT_ID);
    process.once('exit', () => store.close());
    // Supply the dispatcher with its normal catalogue but no usable transport.
    return {
      ...view,
      get expiresAt() {
        return view.expiresAt;
      },
      fetch: (async (_input): Promise<Response> => {
        throw new AgentError('The review terminal cannot dispatch requests.');
      }) as typeof fetch,
    };
  } catch (error) {
    store.close();
    failure(error);
  }
}

function printStatus(result: Awaited<ReturnType<typeof connectPersonalAgent>>) {
  const { clientId, origin, name, sessionId, scopes, lifetime, expiresAt, approvedUntil, accountId } = result;
  console.log(
    JSON.stringify({
      clientId,
      origin,
      name,
      sessionId,
      accountId,
      scopes,
      lifetime,
      expiresAt: new Date(expiresAt).toISOString(),
      approvedUntil: new Date(approvedUntil).toISOString(),
    }),
  );
}

function options(args: readonly string[]) {
  let name: string | undefined;
  const scopes: string[] = [];
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i];
    const value = args[i + 1];
    if (!value || value.startsWith('--')) throw new AgentError(help);
    if (flag === '--name' && name === undefined) name = value;
    else if (flag === '--scope') scopes.push(value);
    else throw new AgentError(help);
  }
  if (!name || !scopes.length) throw new AgentError(help);
  return { name, scopes };
}

export async function personalAgentCommand(argv: readonly string[]) {
  const [command, ...args] = argv;
  if (command !== 'connect' && command !== 'status' && command !== 'disconnect') return false;
  if (args.length === 1 && args[0] === '--help') {
    console.log(help);
    return true;
  }
  if (command !== 'connect' && args.length) throw new AgentError(help);
  const env = process.env;
  if (
    env.REZICS_ACCESS_TOKEN !== undefined ||
    env.REZICS_AGENT_PUBLISHER_KEY_FILE !== undefined ||
    env.REZICS_AGENT_PUBLISHING_AS !== undefined ||
    env.REZICS_ISSUER_ORIGIN !== undefined ||
    (command !== 'connect' && (env.REZICS_ORIGIN !== undefined || env.REZICS_AUTH_ORIGIN !== undefined))
  )
    throw new AgentError('Use one personal connection without other credentials or endpoint overrides.');
  if (command === 'connect' && (!process.stdin.isTTY || !process.stderr.isTTY))
    throw new AgentError('Run connect in the owner terminal so only you see the approval code.');
  const request = command === 'connect' ? options(args) : undefined;
  const store = storeAt(env.REZICS_AGENT_SESSION ?? '');
  const accountId = env.REZICS_ACCOUNT_ID;
  const stop = new AbortController();
  const cancel = () => stop.abort();
  process.once('SIGINT', cancel);
  try {
    if (request) {
      const result = await connectPersonalAgent(store, {
        ...request,
        ...(accountId !== undefined && { accountId }),
        ...(env.REZICS_ORIGIN !== undefined && { origin: env.REZICS_ORIGIN }),
        ...(env.REZICS_AUTH_ORIGIN !== undefined && { issuer: env.REZICS_AUTH_ORIGIN }),
        signal: stop.signal,
        showCode(code, uri) {
          console.error(
            `Open ${uri} and enter ${code}. Check the account, host name, permissions and duration. Never share this code.`,
          );
        },
      });
      printStatus(result);
    } else if (command === 'disconnect') {
      console.log(JSON.stringify(await disconnectPersonalAgent(store, accountId)));
    } else {
      printStatus(await resumePersonalAgent(store, accountId));
    }
    return true;
  } catch (error) {
    failure(error);
  } finally {
    process.removeListener('SIGINT', cancel);
    store.close();
  }
}
