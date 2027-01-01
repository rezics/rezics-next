import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { authenticated } from './access.ts';
import { BlogClientError } from '@rezics/client/blog';
import { type PageCommand, type PageReceipt, PageCommandSchema } from '@rezics/blog';
import { Type as t, type Static } from 'typebox';
import { checked, directory, filename, json, origin, privateDir, read, save } from './project.ts';

const stateDir = join(privateDir, 'articles');
const connectionFile = join(privateDir, 'connection.json');
const pendingFile = join(privateDir, 'pending.json');
const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const Target = t.Object({ api: t.String(), pageId: id, accountId: id });
const localSource = {
  language: t.String(),
  kind: t.Enum(['article', 'page']),
  digest: t.String(),
  choices: t.Array(id),
  choiceStamp: t.String(),
};
const Binding = t.Object({
  ...localSource,
  articleId: id,
  versionId: id,
  revisionId: id,
  pageId: id,
});
export type Binding = Static<typeof Binding>;

function stateFile(slug: string) {
  filename(slug);
  directory(stateDir);
  return join(stateDir, slug + '.json');
}

export function binding(pageId: string, slug: string) {
  const raw = read(stateFile(slug));
  if (!raw) return;
  const item = checked(Binding, JSON.parse(raw), 'local sync history');
  if (item.pageId !== pageId) throw new Error('This article belongs to a different Page.');
  return item;
}

export function remember(slug: string, value: Binding) {
  save(stateFile(slug), json(checked(Binding, value, 'article receipt')), true);
}

export function connection() {
  const value = read(connectionFile);
  if (!value) return;
  const result = checked(Target, JSON.parse(value), 'connection');
  return { ...result, api: origin(result.api) };
}

export function connect(api: string, pageId: string, accountId: string) {
  save(connectionFile, json(checked(Target, { api, pageId, accountId }, 'connection')));
  console.log(`Connected to ${api} Page ${pageId}.`);
}

export function linked() {
  const target = connection();
  if (!target) throw new Error('Run create or connect PAGE_ID first.');
  return target;
}

const RecordSchema = t.Object({
  api: t.String(),
  key: id,
  accountId: id,
  command: PageCommandSchema,
  local: t.Optional(
    t.Object({
      slug: t.String(),
      ...localSource,
    }),
  ),
});
type Pending = Static<typeof RecordSchema>;

export function requireIdle() {
  if (read(pendingFile)) throw new Error(`Inspect ${pendingFile}. Resolve the saved write before continuing.`);
}

function recordSuccess({ command, local, api, accountId }: Pending, result: PageReceipt) {
  const { pageId, articleId, revisionId, versionId } = result;
  if (command.op === 'createPage') {
    if (!connection()) connect(api, pageId, accountId);
  } else if (local && articleId && versionId) {
    const revision = revisionId ?? binding(pageId, local.slug)?.revisionId;
    if (!revision) throw new Error('Missing revision in write receipt.');
    remember(local.slug, {
      articleId,
      versionId,
      revisionId: revision,
      pageId,
      kind: local.kind,
      digest: local.digest,
      choices: local.choices,
      choiceStamp: local.choiceStamp,
      language: local.language,
    });
  }
  console.log(command.op, local?.slug ?? pageId, versionId ?? '');
}

export async function session() {
  const target = connection();
  const { api, accountId, client, authorize } = await authenticated(target);

  async function submit(record: Pending, retry: boolean) {
    const { command, key } = record;
    let result: PageReceipt;
    try {
      result = await client.change(accountId, command, key, AbortSignal.timeout(60_000));
    } catch (error) {
      if (
        !retry &&
        error instanceof BlogClientError &&
        error.failure.kind === 'problem' &&
        error.failure.problem.effect_status === 'not_applied'
      )
        unlinkSync(pendingFile);
      else console.error(`Check the write outcome. Preserved request in ${pendingFile}.`);
      throw error;
    }
    recordSuccess(record, result);
    unlinkSync(pendingFile);
  }

  return {
    api,
    accountId,
    target,
    client,
    async write(command: PageCommand, local?: Pending['local']) {
      checked(PageCommandSchema, command, 'command');
      authorize?.(command.op);
      const record = { api, accountId, command, key: crypto.randomUUID(), ...(local && { local }) };
      save(pendingFile, JSON.stringify(record));
      await submit(record, false);
    },
    async resolve(key: string, action: 'retry' | 'acknowledge') {
      const record = checked(RecordSchema, JSON.parse(read(pendingFile) ?? 'null'), 'pending request');
      const { command } = record;
      if (
        record.key !== key ||
        record.accountId !== accountId ||
        record.api !== api ||
        (command.op === 'createPage' ? action === 'retry' && target : command.pageId !== target?.pageId)
      )
        throw new Error('The pending key, account, API or Page differs.');
      if (action === 'acknowledge') {
        save(join(privateDir, key + '.json'), json(record));
        unlinkSync(pendingFile);
        return;
      }
      if (
        ![
          'createPage',
          'updatePage',
          'setTheme',
          'setFields',
          'createArticle',
          'saveArticle',
          'withdraw',
          'cancelSchedule',
          'publish',
        ].includes(command.op)
      )
        throw new Error('Not a Blog CLI command.');
      authorize?.(command.op);
      await submit(record, true);
    },
  };
}

export type Session = Awaited<ReturnType<typeof session>>;
