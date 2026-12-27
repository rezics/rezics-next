import { isPostPlacement } from '@rezics/definitions/about-post';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { LANGUAGE_PROPERTY, languageName } from '../../subject/language';
import { quantityText } from '../../subject/quantity-presentation';
import { readingDateText, timePresentation } from '../../subject/time-presentation';
import { isRecord, pageText, spoilerLevel, webUrl, type Snak } from '../pages/shared';
import type { FactsCurrent } from './subject-facts';
import { relationTargetPeers } from './relation-target-peers';

function partText(part: Snak, read: FactsCurrent, locale: string) {
  const { id } = part.property;
  const definition = read.release.properties[id];
  if (!definition || definition.disclosure || isPostPlacement(id)) return;
  const o = { locale: locale as never };
  if (part.value.type === 'somevalue') return m.subject_value_unknown({}, o);
  if (part.value.type === 'novalue') return m.subject_value_none({}, o);
  if (part.value.type !== 'value') return;
  const { content } = part.value;
  switch (definition.datatype) {
    case 'url':
      return typeof content === 'string' && webUrl(content) ? content : undefined;
    case 'external-id':
    case 'string': {
      if (typeof content !== 'string') return;
      const language = id === LANGUAGE_PROPERTY && languageName(content, locale);
      return language && language !== content ? `${language} (${content})` : content;
    }
    case 'quantity':
      return quantityText(id, content, read.public.related, locale);
    case 'time': {
      const date = timePresentation(content, locale);
      return date.state === 'supported' ? readingDateText(date, locale) : undefined;
    }
    case 'monolingualtext':
      if (isRecord(content) && typeof content.text === 'string' && typeof content.language === 'string')
        return `${content.text} (${content.language})`;
      return;
    case 'wikibase-item':
      if (typeof content === 'string' && Object.hasOwn(read.public.related, content))
        return pageText(read.public.related[content]?.labels, locale).text;
  }
}

function compact(text: string) {
  const chars = Array.from(text.trim());
  return chars.length > 96 ? [...chars.slice(0, 55), '…', ...chars.slice(-40)].join('') : text.trim();
}

type Choice = { label: string; id?: string; peers?: readonly string[] };

/** Every cue describes an admitted public statement. Only the statement ID ever selects a correction. */
export function factChoices(read: FactsCurrent, property: string, locale: string) {
  const choices = new Map<string, Choice>();
  const selected = read.public.subject.statements[property] ?? [];
  if (property === 'schema:image') return choices;
  const rows = selected.map((statement) => {
    const visible = !read.release.properties[property]?.disclosure && spoilerLevel(statement) === 0;
    const text = visible && partText(statement, read, locale);
    const label = compact(text || m.candidate_value_unavailable({}, { locale: locale as never }));
    const choice: Choice = { label };
    if (
      text &&
      statement.property.data_type === 'wikibase-item' &&
      statement.value.type === 'value' &&
      typeof statement.value.content === 'string'
    ) {
      const target = statement.value.content;
      const peers = relationTargetPeers(read.public.related, target, text, locale);
      if (peers.length) {
        choice.id = target;
        choice.peers = peers;
      }
    }
    choices.set(statement.id, choice);
    return { statement, visible, choice };
  });
  if (rows.length < 2 || read.release.properties[property]?.datatype === 'wikibase-item') return choices;
  const ties = () =>
    identityPeers(
      rows,
      ({ statement }) => statement.id,
      ({ choice }) => [choice.label],
    );
  // Keep ordinary choices short. Only a tie needs a published qualifier or source.
  for (const evidence of ['qualifiers', 'references'] as const) {
    const peers = ties();
    if (!peers.size) break;
    const cues = new Map<string, string[]>();
    for (const { statement, visible } of rows) {
      if (!visible || !peers.has(statement.id)) continue;
      const parts =
        evidence === 'qualifiers' ? statement.qualifiers : statement.references.flatMap((group) => group.parts);
      cues.set(
        statement.id,
        parts.flatMap((part) => {
          const value = partText(part, read, locale);
          if (!value) return [];
          const field = pageText(read.release.properties[part.property.id]?.labels, locale).text;
          return [[field, compact(value)].filter(Boolean).join(' ')];
        }),
      );
    }
    for (const [id, values] of cues) {
      const cue = values.find((value) => peers.get(id)?.some((other) => !cues.get(other)?.includes(value)));
      if (cue) choices.get(id)!.label += ' · ' + cue;
    }
  }
  for (const [id, peers] of ties()) {
    const choice = choices.get(id)!;
    choice.label += ' · ' + shortenIdentifier(id, peers);
    choice.id = id;
    choice.peers = peers;
  }
  return choices;
}

export function FactDistinction({ choice, locale }: { choice: Choice | undefined; locale: string }) {
  return choice?.id ? <ResourceIdentifier value={choice.id} peers={choice.peers} locale={locale} /> : null;
}
