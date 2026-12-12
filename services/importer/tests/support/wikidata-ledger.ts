import { readFileSync } from 'node:fs';
import { fixture } from './dump-fixtures.ts';

const template = JSON.parse(readFileSync(fixture('ledger/wikidata.jsonl'), 'utf8').split('\n')[0]!);

export function row(id = 1, title = 'Target', aliases = 0) {
  const r = structuredClone(template);
  r.id = `Q${id}`;
  r.labels.en.value = title;
  r.aliases = { en: Array.from({ length: aliases }, (_, i) => ({ language: 'en', value: `Alias ${i}` })) };
  for (const claims of Object.values(r.claims) as { id: string }[][])
    for (const c of claims) c.id = c.id.replace(/^Q1\$/, `${r.id}$`);
  return { source: 'wikidata' as const, key: r.id, revision: String(r.lastrevid), payload: r };
}
export async function* records(...rows: ReturnType<typeof row>[]) {
  yield* rows;
}
