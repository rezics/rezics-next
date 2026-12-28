import { createInterface } from 'node:readline/promises';
import { AgentError } from '@rezics/client/agent';
import { createReaderSyncHost, revokeReaderSync, type ReaderSyncSelection } from '@rezics/client/reader-sync';
import { openReaderStore } from './reader-store.ts';
import { errorData, run } from './stdio.ts';

const help = `bun examples/agents/reader-sync.ts <command>
  Owner terminal only        enroll, review, revoke
  Read tools with {}         reader_sync_status, reader_sync_preview
  Draft tools with {}        reader_sync_step, reader_sync_retry
  Agent discovery and host   tools, mcp

Use one owner-only directory and an absolute REZICS_READER_CHECKPOINT path per link.
Revocation works offline with only this path. Otherwise choose REZICS_AGENT_TOPICS=library,
REZICS_AGENT_ACCESS=read or draft, REZICS_ORIGIN, REZICS_ACCOUNT_ID, REZICS_ACCESS_TOKEN,
REZICS_READER_DEVICE_ID, REZICS_READER_EDITION_ID, REZICS_READER_SESSION_ID,
REZICS_READER_UNIT=second or percent, AUDIOBOOKSHELF_ORIGIN, AUDIOBOOKSHELF_USER_ID,
AUDIOBOOKSHELF_ITEM_ID and AUDIOBOOKSHELF_ACCESS_TOKEN in the trusted host environment.
See docs/library/reader-position.md for consent and recovery.`;

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new AgentError('Set ' + name + ' in the trusted host.');
  return value;
}

function selection(): ReaderSyncSelection {
  if (setting('REZICS_AGENT_TOPICS') !== 'library') throw new AgentError('Select the library topic alone.');
  const unit = setting('REZICS_READER_UNIT');
  if (unit !== 'second' && unit !== 'percent') throw new AgentError('Choose second or percent.');
  return {
    origin: setting('REZICS_ORIGIN'),
    accountId: setting('REZICS_ACCOUNT_ID'),
    deviceId: setting('REZICS_READER_DEVICE_ID'),
    editionId: setting('REZICS_READER_EDITION_ID'),
    sessionId: setting('REZICS_READER_SESSION_ID'),
    unit,
    source: {
      origin: setting('AUDIOBOOKSHELF_ORIGIN'),
      userId: setting('AUDIOBOOKSHELF_USER_ID'),
      libraryItemId: setting('AUDIOBOOKSHELF_ITEM_ID'),
    },
  };
}

async function main() {
  const command = process.argv[2] ?? 'help';
  if (process.argv.length > 3) throw new AgentError('Pass only the command. Keep credentials in the host.');
  if (command === 'help' || command === '--help') return console.log(help);
  const owner = command === 'enroll' || command === 'review' || command === 'revoke';
  if (owner && !(process.stdin.isTTY && process.stdout.isTTY))
    throw new AgentError('Use a private owner terminal to manage this link.');
  const path = setting('REZICS_READER_CHECKPOINT');
  const store = openReaderStore(path);
  const controller = new AbortController();
  const { signal } = controller;
  const terminal = owner ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;
  const stop = () => {
    controller.abort();
    process.stdin.destroy();
    process.exitCode = 130;
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  terminal?.once('SIGINT', stop);
  const show = (value: unknown) => console.log(JSON.stringify(value, null, 2));
  const ask = async (text: string) =>
    (await terminal!.question(text + ' Otherwise press Enter to cancel. ', { signal })).trim();
  try {
    if (command === 'revoke') {
      show({ checkpoint: path });
      if ((await ask('Type revoke to stop this link permanently. A sent write can still apply.')) !== 'revoke')
        return show({ state: 'cancelled' });
      const result = revokeReaderSync(store);
      show(result);
      if (result.outstanding) console.log('Inspect the saved session before linking again.');
      return;
    }
    const access = process.env.REZICS_AGENT_ACCESS ?? 'read';
    if (access !== 'read' && access !== 'draft') throw new AgentError('Choose read or draft access.');
    if (owner && access !== 'draft') throw new AgentError('Enrollment and review need draft access.');
    const target = selection();
    const host = createReaderSyncHost({
      store,
      selection: target,
      access,
      token: setting('REZICS_ACCESS_TOKEN'),
      audiobookshelfToken: setting('AUDIOBOOKSHELF_ACCESS_TOKEN'),
      signal,
    });
    if (owner) show(target);
    if (command === 'enroll') {
      console.log('Confirm that this Audiobookshelf item matches this edition. The position covers the whole account.');
      console.log('The host reads the private session, account profile (may contain other history) and item progress.');
      if ((await ask('Type preview to compare them locally.')) !== 'preview') return show({ state: 'cancelled' });
      show(
        await host.enroll(async (reading) => {
          show(reading);
          console.log('The selected agent can see both positions. Any initial difference needs owner review.');
          console.log(
            'Forward allows later advances from Audiobookshelf to this session on request. Review asks every time.',
          );
          const choice = await ask('Type forward or review to link.');
          return choice === 'forward' || choice === 'review' ? choice : 'cancel';
        }),
      );
      return;
    }
    if (command === 'review') {
      show(
        await host.review(async (preview) => {
          show(preview);
          if (preview.pending) {
            console.log('A retry sends the original proposal even if the source changed.');
            const canKeep = preview.pending.effect === 'not_applied';
            const choice = await ask(
              canKeep
                ? 'Type retry to resend the proposal or keep to discard this refused command.'
                : 'This command may have applied. Type retry to resend that exact command.',
            );
            if (canKeep && choice === 'keep') return 'keep';
            return choice === 'retry' ? 'retry' : 'cancel';
          }
          const choice = await ask(
            'Type apply to replace the saved value with source (even backwards), or keep to retain it.',
          );
          return choice === 'apply' || choice === 'keep' ? choice : 'cancel';
        }),
      );
      return;
    }
    await run(host.agent, {
      name: 'rezics-reader-sync',
      instructions:
        'One private Audiobookshelf link. Compare with reader_sync_preview. Run one step only when asked. Stop for owner review on conflicts. Reconcile a pending command with reader_sync_retry after retryAt. Never request credentials.',
    });
  } finally {
    terminal?.close();
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    store.close();
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(JSON.stringify(errorData(error)));
    process.exitCode ||= 1;
  }
}
