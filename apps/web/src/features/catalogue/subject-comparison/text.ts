import { shortenIdentifier } from '@rezics/ui/identifier-text';
import { candidateContext } from '../candidate-context';
import { comparisonHref } from './address';
import { commonField, type Presentation } from './reading';

export const line = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();

/** Only the displayed rows go into the reading. Each occurrence has its own numbered, live explanation. */
export function comparisonText(reading: Presentation, origin: string, prepared: Date) {
  const { locale, view, sections, records, title, peers, explanation } = reading;
  if (reading.context !== candidateContext || reading.realm !== undefined) return;
  const { words } = reading;
  const url = (path: string) => new URL(path, origin).href;
  const identity = (id?: string) => (id && peers.has(id) ? shortenIdentifier(id, peers.get(id)) : '');
  const join = (...parts: (string | undefined)[]) =>
    parts
      .map((part) => line(part ?? ''))
      .filter(Boolean)
      .join(' · ');
  const output = [join(words.title, reading.label)];
  const links: string[] = [];
  const sides = ['A', 'B'] as const;
  for (const [i, record] of records.entries())
    output.push(join(sides[i], title(record), record.type.text, identity(record.id), reading.summary[i]));
  if (!sections.length) output.push('', reading.empty);
  for (const { heading, rows } of sections) {
    if (view === 'all' && !reading.needs) output.push('', heading);
    for (const row of rows) {
      const common = commonField(row);
      output.push('');
      if (common) output.push(join(common.text, row.requirement?.wanted));
      for (const [i, facts] of [row.left, row.right].entries()) {
        const side = sides[i];
        if (!facts.length) output.push(join(side, reading.missing));
        for (const fact of facts) {
          const { value } = fact;
          const display = join(
            side,
            common ? undefined : fact.label.text,
            value.text,
            value.key === row.requirement?.key ? reading.matched : undefined,
            identity(value.target),
            value.language,
            ...fact.notes,
          );
          const number = links.length + 1;
          output.push(`${display} [${number}]`);
          links.push(`[${number}] ${join(side, fact.label.text)}\n${url(explanation(records[i]!, fact).href)}`);
        }
      }
    }
  }
  output.push(
    '',
    words.prepared(prepared.toISOString()),
    words.scope,
    ...(reading.method ? [reading.method] : []),
    ...(reading.softwareHint ? [reading.softwareHint] : []),
    words.exportScope,
    '',
    words.link,
    url(
      comparisonHref(locale, {
        left: records[0].id,
        right: records[1].id,
        view,
        ...(reading.needs && { needs: reading.needs }),
      }),
    ),
  );
  for (const [i, entry] of reading.entries.entries()) output.push(join(sides[i], url(entry.href)));
  if (links.length) output.push('', words.why, links.join('\n\n'));
  return output.join('\n');
}
