// Catalogue text and model exchanges work independently of an authorized music account.
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { client, UsageError } from './media-client.ts';
import { AboutSearchError, searchSubjectAbout } from '@rezics/client/about-search';
import { exchange, MusicError } from '@rezics/client/music';
import { downloadRecording, musicDigest, sendRecording, type MusicCall } from '@rezics/client/music-library';
import { chooseSubjects } from '@rezics/client/subject-choice';
import { MUSIC_LICENSES, MUSIC_MAX_BYTES, type MusicDraft } from '../../packages/operations/src/music.ts';
import {
  isSubjectPlan,
  literalSubjectPlan,
  readSubjectOrder,
  readSubjectPlan,
  sceneConceptIds,
  subjectPlanTask,
  subjectPrompt,
  subjectRankTask,
} from '../../packages/operations/src/subject-choice.ts';

const usage = 'See examples/assets/README.md for music commands.';
const text = { type: 'string' } as const;
const [action, ...args] = process.argv.slice(2);

async function read(path: string, limit = 16_384) {
  const file = Bun.file(path);
  if (file.size > limit) throw new UsageError('Input file too large.');
  return file.text();
}

function audio(path: string) {
  const file = Bun.file(path);
  if (file.size < 1 || file.size > MUSIC_MAX_BYTES) throw new UsageError('Select an audio file up to 64 MiB.');
  return file;
}

function required(value: string | undefined, name: string) {
  if (!value?.trim()) throw new UsageError('Supply --' + name + '.');
  return value;
}

function digest(value: string | undefined) {
  if (!value || !/^[0-9a-f]{64}$/.test(value)) throw new UsageError('Pin the reviewed file with --sha256.');
  return value;
}

function draft(input: unknown, size: number, sha256: string): MusicDraft {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new UsageError('Expected a draft object.');
  const keys = ['recordingId', 'versionId', 'title', 'attribution', 'source', 'mediaType', 'license'];
  const row = input as Record<string, unknown>;
  if (
    Object.keys(row).length !== keys.length ||
    !keys.every((key) => typeof row[key] === 'string' && row[key].trim()) ||
    (row.mediaType !== 'audio/wav' && row.mediaType !== 'audio/mpeg') ||
    typeof row.license !== 'string' ||
    !Object.hasOwn(MUSIC_LICENSES, row.license)
  )
    throw new UsageError('Check the draft fields, media type and license.');
  return { ...input, byteCount: size, sha256 } as MusicDraft;
}

async function run() {
  // Separate option sets keep a misspelled constraint from silently broadening a search.
  if (action === 'plan' || action === 'rank') {
    const { values } = parseArgs({
      args,
      options: {
        request: text,
        page: text,
        prompt: { type: 'boolean' },
        reply: text,
        ticket: text,
      },
    });
    const request = required(values.request, 'request');
    if (
      request.length > 1000 ||
      (values.prompt && values.reply) ||
      !!values.reply !== !!values.ticket ||
      !!values.page !== (action === 'rank')
    )
      throw new UsageError(usage);
    if (action === 'plan' && !values.prompt && !values.reply) return literalSubjectPlan(request);
    const page = values.page ? JSON.parse(await read(values.page, 128 * 1024)) : undefined;
    const nonce = (values.ticket ?? crypto.randomUUID().replaceAll('-', '')).slice(0, 16);
    const tag = createHash('sha256')
      .update(JSON.stringify([nonce, action, request, page]))
      .digest('hex')
      .slice(0, 16);
    const ticket = nonce + tag;
    if (values.ticket && (!/^[a-f0-9]{32}$/.test(values.ticket) || ticket !== values.ticket))
      throw new UsageError('Use the ticket, request and page from the same round.');
    const task = action === 'rank' ? subjectRankTask(request, ticket, page.hits) : subjectPlanTask(request, ticket);
    if (!values.reply) return { ticket, prompt: subjectPrompt(task) };
    const reply = await read(values.reply);
    if (task.purpose === 'subject_plan') {
      const plan = readSubjectPlan(task, reply);
      if (plan) return plan;
    } else {
      const order = readSubjectOrder(task, reply);
      if (order) return { hits: order.map((i) => page.hits[i]), nextCursor: page.nextCursor };
    }
    throw new UsageError('Invalid reply. Check the ticket and reply shape against this prompt.');
  }

  if (action === 'search') {
    const { values } = parseArgs({
      args,
      options: { scope: text, request: text, plan: text, language: text, cursor: text },
    });
    const { scope = 'music', request, language = 'en', cursor } = values;
    if (
      (scope !== 'about' && scope !== 'catalogue' && scope !== 'music') ||
      (values.plan && request !== undefined) ||
      (request !== undefined && (!request.trim() || request.length > 1000))
    )
      throw new UsageError(usage);
    if (scope === 'about' && !values.plan) {
      const text = required(request, 'request').replace(/[,，;；、。!?！？]+/gu, ' ');
      return searchSubjectAbout(client(false), {
        text,
        language,
        includeNames: false,
        limit: 12,
        ...(cursor && { cursor }),
      });
    }
    const plan = values.plan ? JSON.parse(await read(values.plan)) : literalSubjectPlan(request ?? '');
    if (!isSubjectPlan(plan) || plan.unresolved.length)
      throw new UsageError('Review and resolve the plan before searching.');
    if (plan.required.some((code) => !sceneConceptIds[code]))
      throw new UsageError('A required Concept is unbound. Check the deployment vocabulary.');
    const kernel = client(scope === 'music');
    return chooseSubjects(
      {
        search: (input) => searchSubjectAbout(kernel, input),
        music: (op, input, key) => exchange(kernel, op, input, key),
      },
      { scope, plan, language },
      cursor,
    );
  }

  if (action === 'inspect') {
    const { values } = parseArgs({ args, options: { file: text } });
    const file = audio(required(values.file, 'file'));
    return { byteCount: file.size, sha256: await musicDigest(file) };
  }

  if (action !== 'list' && action !== 'upload' && action !== 'download' && action !== 'withdraw')
    throw new UsageError(usage);
  const kernel = client(true);
  const call: MusicCall = (op, input, key) => exchange(kernel, op, input, key);
  const signal = AbortSignal.timeout(15 * 60_000);
  if (action === 'list') {
    const {
      values: { queue = 'published', cursor },
    } = parseArgs({ args, options: { queue: text, cursor: text } });
    if (queue !== 'mine' && queue !== 'review' && queue !== 'published') throw new UsageError(usage);
    return call('list', { queue, ...(cursor && { cursor }) });
  }
  if (action === 'download') {
    const { values } = parseArgs({ args, options: { version: text, id: text, sha256: text, output: text } });
    const version = required(values.version, 'version');
    const id = required(values.id, 'id');
    const sha256 = digest(values.sha256);
    const output = required(values.output, 'output');
    const { items } = await call('resolve', { versionIds: [version] });
    const item = items.find(
      (release) => release.id === id && release.versionId === version && release.sha256 === sha256,
    );
    if (!item) throw new UsageError('This approved version and digest are no longer available.');
    const bytes = await downloadRecording(call, item, signal);
    await writeFile(output, bytes, { flag: 'wx', mode: 0o600 });
    return { id, version, sha256, archiveBytes: bytes.byteLength };
  }
  if (action === 'upload') {
    const { values } = parseArgs({
      args,
      options: {
        draft: text,
        file: text,
        key: text,
        sha256: text,
        'confirm-rights': { type: 'boolean' },
      },
    });
    if (!values['confirm-rights']) throw new UsageError('Verify publication rights before passing --confirm-rights.');
    const key = required(values.key, 'key');
    const file = audio(required(values.file, 'file'));
    const sha256 = digest(values.sha256);
    if ((await musicDigest(file)) !== sha256) throw new UsageError('The file differs from the approved digest.');
    const metadata = draft(JSON.parse(await read(required(values.draft, 'draft'))), file.size, sha256);
    const submission = await call('create', { ...metadata, rightsConfirmed: true }, key);
    if (
      submission.sha256 !== sha256 ||
      submission.versionId !== metadata.versionId ||
      submission.recordingId !== metadata.recordingId
    )
      throw new UsageError('Unexpected submission.');
    return sendRecording(call, submission, file, signal);
  }
  if (action === 'withdraw') {
    const { values } = parseArgs({ args, options: { id: text, key: text } });
    return call('withdraw', { id: required(values.id, 'id') }, required(values.key, 'key'));
  }
  throw new UsageError(usage);
}

try {
  console.log(JSON.stringify(await run(), null, 2));
} catch (error) {
  console.error(
    error instanceof UsageError
      ? error.message
      : error instanceof MusicError || error instanceof AboutSearchError
        ? 'Kernel request failed (HTTP ' + error.status + ').'
        : 'Check arguments, connection and files. Choose a new output path. Retry writes only with the original input and key.',
  );
  process.exitCode = 1;
}
