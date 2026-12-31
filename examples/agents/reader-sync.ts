import { createInterface } from 'node:readline/promises';
import { AgentError } from '@rezics/client/agent';
import {
  createReaderSyncHost,
  inspectReaderSync,
  revokeReaderSync,
  type ReaderSyncSelection,
} from '@rezics/client/reader-sync';
import { localAgentHost } from './access.ts';
import { readCalibre } from './calibre.ts';
import { personalConnection } from './personal.ts';
import { openReaderStore } from './reader-store.ts';
import { errorData, run, terminalText } from './stdio.ts';

const help = `bun --no-env-file examples/agents/reader-sync.ts <command>
  Owner terminal only        enroll, review, inspect, revoke
  Read tools with {}         reader_sync_status, reader_sync_preview
  Draft tools with {}        reader_sync_step, reader_sync_retry
  Agent discovery and host   tools, mcp

Use one owner-only directory and an absolute REZICS_READER_CHECKPOINT path per link.
Inspect and revoke work offline with just this path. Otherwise choose REZICS_AGENT_TOPICS=library,
REZICS_AGENT_ACCESS=read or draft (draft for enrollment, owner review, step and retry),
REZICS_READER_DEVICE_ID, REZICS_READER_EDITION_ID and REZICS_READER_SESSION_ID.

Choose one account in this host.
  Paired   Set REZICS_AGENT_SESSION to a separate private connection file. Pin REZICS_ACCOUNT_ID
           if known. Connect with agent_progress:read and add agent_progress:write for changes.
           Choose at least eight hours. Enrollment needs local draft access even for read-only
           comparisons. Each new value needs owner review in this terminal.
  Manual   Set REZICS_ORIGIN, REZICS_ACCOUNT_ID and REZICS_ACCESS_TOKEN. Only a manual link may
           allow later forward changes at enrollment.
Do not mix a pairing with endpoints or other credentials. Use the reader link alone, without
other approvals or selections. REZICS_AGENT_ACTIVITY can log tool activity in a separate file.

Configure one REZICS_READER_SOURCE in the trusted host environment.
  audiobookshelf (default)   REZICS_READER_UNIT=second or percent, AUDIOBOOKSHELF_ORIGIN,
                            AUDIOBOOKSHELF_USER_ID, AUDIOBOOKSHELF_ITEM_ID, AUDIOBOOKSHELF_ACCESS_TOKEN
  calibre                   REZICS_READER_UNIT=percent, CALIBRE_LIBRARY_PATH (canonical local directory),
                            CALIBRE_BOOK_ID, CALIBRE_BOOK_UUID, CALIBRE_PERCENT_FIELD (default koboreadpct),
                            CALIBRE_UPDATED_FIELD (default kobolastread)

For calibre, install calibredb on the trusted host. Use bare custom column names without # or *.
Confirm the Kobo Utilities profile belongs to this reader and updates both columns for this edition.
Finish importing the percent and last-read time and close calibre before each comparison.
Check the source timestamp in UTC. Revoke and enroll a new link to change readers or editions.
See docs/capabilities/library/reader-position.md for consent and recovery.`;

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new AgentError('Set ' + name + ' in the trusted host.');
  return value;
}

export async function readerConnection(env: Readonly<Record<string, string | undefined>> = process.env) {
  if (
    env.REZICS_AGENT_TOPICS !== 'library' ||
    env.REZICS_AGENT_ALLOW_DISCARD === '1' ||
    env.REZICS_AGENT_ALLOW_LIBRARY_EXPORT === '1' ||
    [
      env.REZICS_AGENT_POLICY_FILE,
      env.REZICS_AGENT_REVIEW_SOCKET,
      env.REZICS_AGENT_CHECKPOINT,
      env.REZICS_AGENT_PUBLISHER_KEY_FILE,
      env.REZICS_AGENT_PUBLISHING_AS,
      env.REZICS_AGENT_RULE_SELECTION_FILE,
      env.REZICS_AGENT_OPENING_SELECTION_FILE,
      env.REZICS_AGENT_COMMUNITY_SELECTION_FILE,
      env.REZICS_WATCHES,
      env.REZICS_WATCH_SET_FILE,
      env.REZICS_LIST_REVIEW_REQUEST,
    ].some((value) => value !== undefined)
  )
    throw new AgentError('Select only library and the reader link. Keep other grants and approvals separate.');
  const personalSession = await personalConnection(env);
  const observer = localAgentHost(undefined, env.REZICS_AGENT_ACTIVITY);
  return { personalSession, observe: observer?.observe };
}

function selection(origin: string, accountId: string): ReaderSyncSelection {
  const unit = setting('REZICS_READER_UNIT');
  if (unit !== 'second' && unit !== 'percent') throw new AgentError('Choose second or percent.');
  const provider = process.env.REZICS_READER_SOURCE ?? 'audiobookshelf';
  if (provider !== 'audiobookshelf' && provider !== 'calibre')
    throw new AgentError('Choose audiobookshelf or calibre.');
  const other =
    provider === 'calibre'
      ? ['AUDIOBOOKSHELF_ORIGIN', 'AUDIOBOOKSHELF_USER_ID', 'AUDIOBOOKSHELF_ITEM_ID', 'AUDIOBOOKSHELF_ACCESS_TOKEN']
      : [
          'CALIBRE_LIBRARY_PATH',
          'CALIBRE_BOOK_ID',
          'CALIBRE_BOOK_UUID',
          'CALIBRE_PERCENT_FIELD',
          'CALIBRE_UPDATED_FIELD',
        ];
  if (other.some((name) => process.env[name])) throw new AgentError('Configure one reader source per host.');
  const target = {
    origin,
    accountId,
    deviceId: setting('REZICS_READER_DEVICE_ID'),
    editionId: setting('REZICS_READER_EDITION_ID'),
    sessionId: setting('REZICS_READER_SESSION_ID'),
  };
  if (provider === 'calibre') {
    if (unit !== 'percent') throw new AgentError('Choose percent for a calibre link.');
    const id = setting('CALIBRE_BOOK_ID');
    if (!/^[1-9][0-9]{0,15}$/.test(id)) throw new AgentError('Choose a positive integer calibre book ID.');
    return {
      ...target,
      unit,
      source: {
        kind: 'calibre',
        library: setting('CALIBRE_LIBRARY_PATH'),
        bookId: Number(id),
        bookUuid: setting('CALIBRE_BOOK_UUID'),
        percentField: process.env.CALIBRE_PERCENT_FIELD ?? 'koboreadpct',
        updatedField: process.env.CALIBRE_UPDATED_FIELD ?? 'kobolastread',
      },
    };
  }
  return {
    ...target,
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
  const owner = command === 'enroll' || command === 'review' || command === 'inspect' || command === 'revoke';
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
  const show = (value: unknown) => console.log(terminalText(value));
  const ask = async (text: string) =>
    (await terminal!.question(text + ' Otherwise press Enter to cancel. ', { signal })).trim();
  try {
    if (command === 'inspect' || command === 'revoke') {
      const { version, state, outstanding } = inspectReaderSync(store);
      show({ checkpoint: path, state, outstanding });
      if (command === 'inspect') return;
      if ((await ask('Type revoke to stop this link permanently. A sent write can still apply.')) !== 'revoke')
        return show({ state: 'cancelled' });
      const result = revokeReaderSync(store, version);
      show(result);
      if (result.outstanding) console.log('Inspect the saved session before linking again.');
      return;
    }
    const access = process.env.REZICS_AGENT_ACCESS ?? 'read';
    if (access !== 'read' && access !== 'draft') throw new AgentError('Choose read or draft access.');
    if (owner && access !== 'draft') throw new AgentError('Enrollment and review need draft access.');
    const { personalSession, observe } = await readerConnection();
    const target = selection(
      personalSession?.origin ?? setting('REZICS_ORIGIN'),
      personalSession?.accountId ?? setting('REZICS_ACCOUNT_ID'),
    );
    const local = 'kind' in target.source;
    const host = createReaderSyncHost({
      store,
      selection: target,
      access,
      ...(personalSession ? { personalSession } : { token: setting('REZICS_ACCESS_TOKEN') }),
      ...(observe && { observe }),
      ...(local ? { readCalibre } : { audiobookshelfToken: setting('AUDIOBOOKSHELF_ACCESS_TOKEN') }),
      signal,
    });
    if (owner) {
      show({ ...target, personalSessionId: personalSession?.sessionId ?? null });
      if (local) {
        console.log(
          'Verify the Kobo profile, reader and edition yourself. The local columns cannot identify the reader.',
        );
        console.log(
          'Finish importing both columns and close calibre. The host compares this book and private session.',
        );
      }
    }
    if (command === 'enroll') {
      if (!local) {
        console.log('Confirm this Audiobookshelf item matches this edition. The position covers the whole account.');
        console.log(
          'The host reads the private session, account profile (may contain other history) and item progress.',
        );
      }
      if ((await ask('Type preview to compare them locally.')) !== 'preview') return show({ state: 'cancelled' });
      show(
        await host.enroll(async (reading) => {
          show(reading);
          if (local) console.log('Check the last-read time in UTC', new Date(reading.point.updatedAt).toISOString());
          console.log('The selected agent can see both positions. Any initial difference needs owner review.');
          if (personalSession) {
            console.log('This link belongs to the displayed personal session. Review each new value here.');
            return (await ask('Type review to link.')) === 'review' ? 'review' : 'cancel';
          }
          console.log('Forward allows later advances to this session on request. Review asks every time.');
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
          if (local) console.log('Check the last-read time in UTC', new Date(preview.updatedAt).toISOString());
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
        'One private reader link. Compare with reader_sync_preview. Run one step only when asked. Stop for the owner on review. Reconcile a pending command with reader_sync_retry after retryAt. Never request paths, raw records or credentials.',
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
