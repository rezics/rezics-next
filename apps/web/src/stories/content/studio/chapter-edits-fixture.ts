import { fromPlainText } from '@rezics/document';
import type { ManuscriptInput } from '../../../studio/manuscript-contract';

export function crossingDraft(id: (n: number) => string) {
  let block = 3000;
  return fromPlainText(
    [
      'Mara reached the pier just after dusk.',
      'The bell rang twice.',
      'A boy hurried down the ramp.',
      'His coat was too thin for the crossing.',
      'I handed him a scarf.',
      'He pointed to the far shore.',
      'A light came on in the ticket booth.',
      'Mara put a finger to her lips.',
      'The bell rang twice.',
    ].join('\n'),
    'blocks',
    () => id(++block),
  );
}

export function phoneRevision({ title, body, licence, subjectIds }: ManuscriptInput, turn: number): ManuscriptInput {
  const next = structuredClone(body);
  const blocks = next.doc.content!;
  if (turn === 1) {
    blocks[1]!.content = [
      {
        type: 'text',
        text: 'The harbour bell',
        marks: [{ type: 'link', attrs: { href: 'https://example.org/bell' } }],
      },
      { type: 'text', text: ' rang three times.', marks: [{ type: 'italic' }] },
    ];
  } else {
    title = 'Last boat home';
    blocks[8]!.content = [{ type: 'text', text: 'Only the echo answered.' }];
  }
  return { title, body: next, licence, subjectIds };
}
