import type { EntityPickerSubject } from '@rezics/ui/entity-picker';

export const communityPollMinOptions = 2;
export const communityPollMaxOptions = 16;
export const communityPollQuestionLimit = 500;
export const communityPollLabelLimit = 200;

export type CommunityPollChoice = { kind: 'text'; label: string } | { kind: 'subject'; subjectId: string };

export type CommunityPollInput = {
  question: string;
  options: CommunityPollChoice[];
  closesAt?: string;
};

type DraftChoice = { kind: 'text'; label: string } | { kind: 'subject'; subject: EntityPickerSubject | null };

export type CommunityPollDraft = {
  question: string;
  options: (DraftChoice & { key: number })[];
  closesAt: string;
};

const nativeSubjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isoDeadline = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/;

function text(value: unknown, limit: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && [...trimmed].length <= limit ? trimmed : null;
}

function choice(raw: unknown): CommunityPollChoice | null {
  if (typeof raw !== 'object' || raw === null) return null;
  if ('kind' in raw && raw.kind === 'text' && 'label' in raw && Object.keys(raw).length === 2) {
    const label = text(raw.label, communityPollLabelLimit);
    return label === null ? null : { kind: 'text', label };
  }
  if (
    'kind' in raw &&
    raw.kind === 'subject' &&
    'subjectId' in raw &&
    typeof raw.subjectId === 'string' &&
    nativeSubjectId.test(raw.subjectId) &&
    Object.keys(raw).length === 2
  )
    return { kind: 'subject', subjectId: raw.subjectId };
  return null;
}

/** The HTTP owner repeats validation against its live clock and current Subject authority. */
export function communityPollInput(value: unknown): CommunityPollInput | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !('question' in value) ||
    !('options' in value) ||
    !Array.isArray(value.options) ||
    value.options.length < communityPollMinOptions ||
    value.options.length > communityPollMaxOptions ||
    Object.keys(value).some((key) => key !== 'question' && key !== 'options' && key !== 'closesAt')
  )
    return null;
  const question = text(value.question, communityPollQuestionLimit);
  if (question === null) return null;
  const options: CommunityPollChoice[] = [];
  const ids = new Set<string>();
  for (const raw of value.options) {
    const option = choice(raw);
    if (option === null) return null;
    const id = option.kind === 'text' ? `text:${option.label}` : `subject:${option.subjectId}`;
    if (ids.has(id)) return null;
    ids.add(id);
    options.push(option);
  }
  if (!('closesAt' in value)) return { question, options };
  const closesAt = value.closesAt;
  if (typeof closesAt !== 'string' || !isoDeadline.test(closesAt) || !Number.isFinite(Date.parse(closesAt)))
    return null;
  return { question, options, closesAt };
}

export function pollInputFromDraft(draft: CommunityPollDraft): CommunityPollInput | null {
  const date = draft.closesAt ? new Date(draft.closesAt) : null;
  if (date && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) return null;
  return communityPollInput({
    question: draft.question,
    options: draft.options.map((option) =>
      option.kind === 'text'
        ? { kind: 'text', label: option.label }
        : { kind: 'subject', subjectId: option.subject?.id },
    ),
    ...(date === null ? {} : { closesAt: date.toISOString() }),
  });
}
