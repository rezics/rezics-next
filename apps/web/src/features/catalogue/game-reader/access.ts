import type { SubjectRead } from '@rezics/client';
import { catalogueDestinationUrl } from '@rezics/definitions/contract';
import { gameReleaseType } from '../work-release-cards';
import { selectedStatements } from '../release-fidelity/model';
import { gameSources } from './external';
import { calendarDay } from './calendar';
import type { GameDefinitions } from './contents';

const property = 'rezics:gameAccessStage';
const stages = ['playtest', 'demo', 'early-access', 'full'] as const;
export type Stage = (typeof stages)[number];

/** A publication describes the provider's window. It cannot grant a player a place. */
export function readGameAccess(
  subject: SubjectRead['subject'],
  definitions: GameDefinitions | undefined,
  locale: string,
) {
  const rows = subject.statements[property];
  if (subject.type !== gameReleaseType || !rows?.length) return;
  const selected = selectedStatements(rows);
  const row = selected[0];
  const field = definitions?.properties[property];
  const unknown = { state: 'unknown' as const };
  if (
    !definitions?.types[subject.type]?.properties.includes(property) ||
    !field ||
    !row ||
    selected.length !== 1 ||
    field.datatype !== 'string' ||
    row.property.id !== property ||
    row.property.data_type !== field.datatype ||
    row.rezics.release !== subject.release ||
    subject.resolution?.[property] !== undefined ||
    row.value.type !== 'value'
  )
    return unknown;
  const value = row.value.content;
  const stage = stages.find((id) => id === value);
  const sources = gameSources(row);
  if (!stage || !sources.length) return unknown;

  const qualifiers = new Map<string, string>();
  for (const part of row.qualifiers) {
    const { id, data_type } = part.property;
    if (
      qualifiers.has(id) ||
      !field.qualifiers?.includes(id) ||
      definitions.properties[id]?.datatype !== data_type ||
      part.value.type !== 'value'
    )
      return unknown;
    const content = part.value.content;
    const text =
      data_type === 'time'
        ? calendarDay(content, locale)
        : data_type === 'url'
          ? catalogueDestinationUrl(content)?.href
          : typeof content === 'string'
            ? content.trim()
            : '';
    if (!text) return unknown;
    qualifiers.set(id, text);
  }
  const start = qualifiers.get('schema:startDate');
  const end = qualifiers.get('schema:endDate');
  const applyThrough = qualifiers.get('rezics:gameApplicationsThrough');
  const eligibility = qualifiers.get('rezics:gameEligibility');
  const form = qualifiers.get('rezics:gameApplicationUrl');
  if (
    (start && end && end < start) ||
    (applyThrough && end && applyThrough > end) ||
    (stage === 'playtest' && (!end || !eligibility)) ||
    (form && (stage !== 'playtest' || !applyThrough))
  )
    return unknown;
  return {
    state: 'published' as const,
    stage,
    start,
    end,
    eligibility,
    applyThrough,
    sources,
    transfer: qualifiers.get('rezics:gameSaveTransfer'),
    application: catalogueDestinationUrl(form),
    feedback: catalogueDestinationUrl(qualifiers.get('rezics:gameFeedbackUrl')),
  };
}

export type GameAccess = ReturnType<typeof readGameAccess>;

export function accessOpen(access: GameAccess, day: string) {
  return (
    !access ||
    (access.state === 'published' && (!access.start || access.start <= day) && (!access.end || day <= access.end))
  );
}
