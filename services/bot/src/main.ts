import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createPublishingTokenProvider } from '@rezics/client/automation';
import { localMergeModel } from './merge-model.ts';
import { Commands } from './commands.ts';
import { Delivery } from './delivery.ts';
import { KernelApi } from './kernel.ts';
import { RemoteError, resourceId, retryTime, type Update } from './model.ts';
import { Publisher } from './publishing.ts';
import { Store } from './store.ts';
import { scan } from './subscriptions.ts';
import { TelegramApi } from './telegram.ts';

class ConfigurationError extends Error {}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new ConfigurationError(`Set ${name}.`);
  return value;
}

function origin(name: string) {
  const value = required(name);
  const url = URL.canParse(value) ? new URL(value) : null;
  if (
    !url ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  ) {
    throw new ConfigurationError(`${name} must be an HTTPS origin or local loopback origin.`);
  }
  return url.origin;
}

async function main() {
  process.umask(0o077);
  const account = required('REZICS_ACCOUNT_ID');
  if (!resourceId(account)) throw new ConfigurationError('Invalid REZICS_ACCOUNT_ID.');
  const web = origin('REZICS_WEB_ORIGIN');
  const kernel = origin('REZICS_KERNEL_ORIGIN');
  const authOrigin = origin('REZICS_AUTH_ORIGIN');
  const file = resolve(required('BOT_DATABASE'));
  const token = process.env.TELEGRAM_BOT_TOKEN_FILE
    ? (await Bun.file(process.env.TELEGRAM_BOT_TOKEN_FILE).text()).trim()
    : required('TELEGRAM_BOT_TOKEN');
  if (!/^\d+:[a-zA-Z0-9_-]+$/.test(token)) throw new ConfigurationError('Invalid Telegram token format.');
  const getToken = await createPublishingTokenProvider({
    account,
    accountKeyPath: resolve(required('REZICS_ACCOUNT_KEY_FILE')),
    authOrigin,
    ...(process.env.REZICS_ISSUER_ORIGIN ? { issuerOrigin: origin('REZICS_ISSUER_ORIGIN') } : {}),
  });
  await getToken();
  const api = new KernelApi(kernel, getToken);
  const tg = new TelegramApi(token);
  const profile = await tg.identify();
  const relay = process.env.BOT_RELAY_CHAT?.trim();
  if (relay && (!/^-[1-9]\d*$/.test(relay) || !Number.isSafeInteger(Number(relay))))
    throw new ConfigurationError('BOT_RELAY_CHAT must be the numeric ID of one Telegram group.');
  const contributionChats = new Set<number>();
  for (const chat of process.env.BOT_CONTRIBUTION_CHATS?.trim()
    .split(/[,\s]+/)
    .filter(Boolean) ?? []) {
    if (!/^-[1-9]\d*$/.test(chat) || !Number.isSafeInteger(Number(chat)))
      throw new ConfigurationError('BOT_CONTRIBUTION_CHATS must contain numeric Telegram group IDs.');
    contributionChats.add(Number(chat));
  }
  const model = process.env.BOT_MERGE_MODEL?.trim();
  const deployment = {
    account,
    web,
    profile,
    contributionChats,
    ...(relay ? { relayChat: Number(relay) } : {}),
    ...(model ? { mergeModel: localMergeModel(model) } : {}),
  };
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const state = new Store(file, deployment, kernel);
  let running = true;
  process.once('SIGINT', () => {
    running = false;
  });
  process.once('SIGTERM', () => {
    running = false;
  });
  try {
    await tg.installMenu(!!relay, contributionChats.size > 0);
    const commands = new Commands(state, api, tg, deployment);
    const publisher = new Publisher(state, api, tg, deployment);
    const delivery = new Delivery(state, api, tg, deployment);
    let cleanup = 0;
    let failures = 0;
    let poll: Promise<Update[] | RemoteError> | undefined;
    console.info('REZICS Telegram bot running.');
    while (running) {
      // One long poll may wait alongside the scheduler. Only this loop mutates state.
      poll ??= tg.poll(commands.offset(Date.now()), 10).catch((error) => {
        if (error instanceof RemoteError) return error;
        throw error;
      });
      const updates = await Promise.race([poll, Bun.sleep(500).then(() => null)]);
      if (!running) break;
      if (updates !== null) {
        poll = undefined;
        if (updates instanceof RemoteError) {
          if (!updates.transient) throw updates;
          const until = retryTime(Date.now(), failures++, updates);
          console.warn('Telegram polling temporarily unavailable. Retrying.');
          while (running && Date.now() < until) await Bun.sleep(500);
          continue;
        }
        failures = 0;
        for (const update of updates) await commands.accept(update, Date.now());
        // A continuous backlog must still yield to publication and delivery.
      }
      if (Date.now() >= cleanup) {
        state.atomic(() => state.cleanup(Date.now()));
        cleanup = Date.now() + 60_000;
      }
      await publisher.next(Date.now());
      await scan(state, api, Date.now());
      await delivery.next(Date.now());
    }
  } finally {
    state.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof ConfigurationError || error instanceof RemoteError) console.error(error.message);
  else
    console.error(
      'Startup or state error. Check the account key, access, configured origins and exclusive writable database.',
    );
  process.exitCode = 1;
});
