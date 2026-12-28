import { catalogueWebUrl } from '@rezics/definitions/contract';
import { m } from '../../paraglide/messages.js';
import { fieldLabel, isRecord, pageText, type Snak } from '../pages/shared';
import { cueKey, type Credit, type CuePoint, type CueScope } from './music-sheet';
import { recordingType } from './recording-reader/model';
import { workRoles } from './work-roles';

// Both views number only the selected positions. A gap cannot identify a recording for another cue.
export function cueRows(points: CuePoint[], credits: Map<string, Credit>, { locale, release }: CueScope) {
  const o = { locale: locale as never };
  const recordings = new Map<string, number>();
  const titles = new Map<string, number>();
  return points.map((point, index) => {
    const key = cueKey(point);
    const found = credits.get(key);
    const credit = found?.reading === point.reading ? found : undefined;
    const type = credit?.row.type;
    const recording =
      !!credit &&
      (point.inbound || type === recordingType || !!(type && release?.types[type]?.bases.includes(recordingType)));
    const title = recording && credit && (point.inbound ? credit.source.label : credit.row.title);
    const earlier = recording && recordings.get(point.target);
    const namesake = title && titles.get(title);
    if (recording && !earlier) recordings.set(point.target, index + 1);
    if (title && !namesake) titles.set(title, index + 1);
    const relation = earlier
      ? m.music_sheet_repeat({ number: earlier }, o)
      : namesake
        ? m.music_sheet_different({ number: namesake }, o)
        : '';
    return {
      key,
      point,
      credit,
      changed: !credit && found?.reading,
      recording,
      relation,
      number: m.music_sheet_number({ number: index + 1 }, o),
    };
  });
}

function line(text: string) {
  return text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();
}

function citation({ property, value }: Snak) {
  if (value.type !== 'value') return;
  if (property.data_type === 'url') return catalogueWebUrl(value.content)?.hostname;
  if (property.id !== 'schema:name' && property.id !== 'schema:pagination') return;
  const raw = isRecord(value.content) ? value.content.text : value.content;
  if (typeof raw === 'string' && property.data_type !== 'wikibase-item') return line(raw);
}

// Plain text only. Never serialize an address, statement, related item or tab locator.
export function cueText(rows: ReturnType<typeof cueRows>, { locale, release }: CueScope) {
  const o = { locale: locale as never };
  const title = (label: string, type?: string) => {
    const labels = type && release?.types[type]?.labels;
    const kind = labels && fieldLabel(pageText(labels, locale), locale).text;
    return [line(label) || m.subject_value_unlabelled({}, o), kind && line(kind)].filter(Boolean).join(' · ');
  };
  const blocks = [
    'REZICS · ' +
      m.music_sheet_title({}, o) +
      '\n' +
      m.music_paper_summary({ count: rows.filter((r) => r.credit).length, total: rows.length }, o),
  ];
  for (const { credit, changed, point, recording, relation, number } of rows) {
    if (!credit) {
      blocks.push(number + ' · ' + (changed ? m.music_paper_changed({}, o) : m.music_paper_missing({}, o)));
      continue;
    }
    const { row, source } = credit;
    const origin = title(source.label, source.type);
    const destination = title(row.title, row.type);
    const times: string[] = [];
    const scene: string[] = [];
    const notes: string[] = [];
    for (const { property, value } of row.statement.qualifiers) {
      if (property.data_type !== 'string' || value.type !== 'value' || typeof value.content !== 'string') continue;
      const text = line(value.content);
      if (!text) continue;
      if (property.id === 'rezics:timecode') times.push(text);
      if (property.id === 'rezics:chapterLocator' || property.id === 'rezics:versionConstraint') scene.push(text);
      if (property.id === 'schema:position') notes.push('#' + text);
      if (property.id === 'wdt:P1932') notes.push(m.music_reader_credited_as({}, o) + ' ' + text);
      if (property.id === 'rezics:musicUse')
        notes.push(workRoles(property.id, locale)?.find((r) => r.value === text)?.label ?? text);
    }
    const lines = [
      [number, relation].filter(Boolean).join(' · '),
      point.inbound ? destination : origin,
      [times.join(' · ') || m.music_cue_time_unknown({}, o), ...scene].join(' · '),
      [point.inbound ? origin : destination, !recording && m.music_cue_recording_unknown({}, o)]
        .filter(Boolean)
        .join(' · '),
      notes.join(' · '),
    ];
    const { references } = row.statement;
    if (!references.length) lines.push(m.authored_no_citations({}, o));
    references.forEach(({ parts }, index) => {
      const fields = parts.map((part) => {
        const text = citation(part);
        if (!text) return m.music_paper_omitted({}, o);
        if (part.property.id !== 'schema:pagination') return text;
        const label = fieldLabel(pageText(release?.properties[part.property.id]?.labels, locale), locale).text;
        return label ? line(label) + ' ' + text : text;
      });
      lines.push(
        [m.correction_references({}, o) + (references.length > 1 ? ' ' + (index + 1) : ''), ...fields].join(' · '),
      );
    });
    blocks.push(lines.filter(Boolean).join('\n'));
  }
  const text = blocks.join('\n\n') + '\n';
  return new TextEncoder().encode(text).length <= 65536 ? text : undefined;
}
