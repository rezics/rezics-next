// Install one reviewed vocabulary through the ordinary Subject commands. Offline preview is the default.
import { rename, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import type { SubjectRead } from '@rezics/client';
import { client, UsageError } from './music-client.ts';
import { sceneGroups, sceneVocabulary } from '../../packages/operations/src/scene-vocabulary.ts';

const source = 'https://github.com/rezics/rezics-next/blob/dev/packages/operations/src/scene-vocabulary.ts';
const namespace = 'https://rezics.com/vocab/scene/';
const target = new URL('../../packages/operations/src/scene-concepts.json', import.meta.url);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const snak = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
const fact = (id: string, content: string) => ({
  ...snak(id, content),
  references: [{ parts: [snak('schema:url', source)] }],
});
function has(subject: SubjectRead['subject'], property: string, expected: string) {
  return subject.statements[property]?.some(
    ({ rank, value }) =>
      (rank === 'normal' || rank === 'preferred') && value.type === 'value' && value.content === expected,
  );
}

async function install() {
  const {
    values: { publish, existing, bind },
  } = parseArgs({
    options: { publish: { type: 'boolean' }, existing: { type: 'string' }, bind: { type: 'boolean' } },
  });
  if (!publish && !existing && !bind) {
    console.log(JSON.stringify({ groups: sceneGroups, concepts: sceneVocabulary }, null, 2));
    return;
  }
  if (!!publish === !!existing) throw new UsageError('Choose --publish or --existing <manifest>.');
  const guest = client(false);
  const editor = publish ? client(true) : undefined;
  const input = existing ? Bun.file(existing) : undefined;
  if (input && input.size > 16_384) throw new UsageError('The manifest exceeds 16 KiB.');
  const previous = await input?.json();
  const bindings: Record<'schemes' | 'concepts', Record<string, string>> = { schemes: {}, concepts: {} };
  const seen = new Set<string>();

  async function entry(group: string, labels: Record<string, string>, code?: string) {
    const table = code ? 'concepts' : 'schemes';
    const key = code ?? group;
    const type = code ? 'skos:Concept' : 'skos:ConceptScheme';
    const canonical = namespace + group + (code ? '/' + code : '');
    const scheme = bindings.schemes[group];
    if (code && !scheme) throw new UsageError('Missing scheme for ' + key);
    let id: unknown = previous?.[table]?.[key];
    if (editor) {
      const statements = {
        'schema:sameAs': [fact('schema:sameAs', canonical)],
        ...(scheme && { 'skos:inScheme': [fact('skos:inScheme', scheme)] }),
      };
      const response = await editor.subjects.post(
        { type, labels, statements },
        {
          headers: { 'idempotency-key': JSON.stringify('scene-vocabulary-v1-' + table + '-' + key) },
        },
      );
      if (response.error || !response.data)
        throw new UsageError('Create ' + key + ' failed (HTTP ' + response.status + ').');
      id = response.data.subject.id;
    }
    if (typeof id !== 'string' || !uuid.test(id) || seen.has(id))
      throw new UsageError('Unexpected identity for ' + key);
    const response = await guest.subjects({ id }).get({ query: { language: 'en' } });
    const subject = response.data?.subject;
    if (
      !subject ||
      subject.id !== id ||
      subject.type !== type ||
      !has(subject, 'schema:sameAs', canonical) ||
      (scheme && !has(subject, 'skos:inScheme', scheme)) ||
      Object.entries(labels).some(([language, label]) => subject.labels[language] !== label)
    )
      throw new UsageError('Check the public identity, labels and scheme for ' + key + '.');
    seen.add(id);
    bindings[table][key] = id;
  }

  for (const [group, labels] of Object.entries(sceneGroups)) await entry(group, labels);
  for (const { group, code, labels } of sceneVocabulary) await entry(group, labels, code);
  const manifest = JSON.stringify(bindings, null, 2) + '\n';
  if (bind) {
    const pending = new URL(target.href + '.' + crypto.randomUUID());
    await writeFile(pending, manifest, { flag: 'wx' });
    await rename(pending, target);
  }
  process.stdout.write(manifest);
}

try {
  await install();
} catch (error) {
  console.error(
    error instanceof UsageError ? error.message : 'Cannot install vocabulary. Check the arguments and connection.',
  );
  process.exitCode = 1;
}
