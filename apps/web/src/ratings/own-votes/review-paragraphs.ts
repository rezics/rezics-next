import { documentProse, type DocumentSnapshot } from '@rezics/document';

export function copyParagraphs(body: DocumentSnapshot) {
  return documentProse(body, () => ' […] ')
    .map((run) => (run.spoiler || run.subjectId ? ' […] ' : run.text))
    .join('')
    .trim();
}
