import type { ProgressSessionCore } from '../progress/progress-reads';

export const bookReading = (type: string) => type === 'schema:Book' || type === 'bf:Instance';

export function bookSessionSubject({ subject, subjectId }: ProgressSessionCore) {
  return subject && subject.id === subjectId && bookReading(subject.type) ? subject : null;
}
