import type { SubjectSummary } from '../../media/summary';

/** Show the opening sentence in its own language. Do not substitute an excerpt from the work or the About Post. */
export function workDescriptionText(description: NonNullable<SubjectSummary>['description'], title: string) {
  if (typeof description?.value !== 'string' || typeof description.language !== 'string') return;
  const sentence = sentences.segment(description.value.trim()).containing(0)?.segment.trim();
  if (sentence && sentence !== title.trim()) return sentence;
}

/** A short edition clue can sit next to the reading status without turning a prompt into a synopsis. */
export function editionDescriptionLabel(description: NonNullable<SubjectSummary>['description'], title: string) {
  const sentence = workDescriptionText(description, title);
  return sentence && sentence.length <= 60 ? sentence.replace(/[.。]$/u, '') : undefined;
}

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
