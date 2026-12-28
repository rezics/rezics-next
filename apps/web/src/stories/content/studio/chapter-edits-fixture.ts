import { fromPlainText } from '@rezics/document';
import type { ManuscriptInput } from '../../../studio/manuscript-contract';

export function illustratedDraft(id: (n: number) => string) {
  let block = 3000;
  const body = fromPlainText('“Who is it?”\n“Who is it?”', 'blocks', () => id(++block));
  const panel = (alt: string, conceal = false) => ({
    type: 'image',
    attrs: { id: id(++block), src: id(81), alt, conceal, title: 'landing.png', width: 360 },
  });
  const [first, second] = body.doc.content!;
  const content = [
    panel('Mara waits in the shadows beside the ticket booth.'),
    first!,
    panel('Mara steps into the light, wearing a yellow scarf.'),
    second!,
    panel('The boat is empty.', true),
  ];
  return { ...body, doc: { ...body.doc, content } };
}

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
