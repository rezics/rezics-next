import { choiceBlock } from '@rezics/narrata';
import { fromMarkdown, normalizeDocument, withDocumentIds, type DocumentNode } from '@rezics/document';

export function crossingScene(revised = false) {
  const body = fromMarkdown(
    [
      '# Northbound',
      ...Array.from(
        { length: 22 },
        (_, i) => '## Log ' + (i + 1) + '\n\nThe quay was quiet on the morning of day ' + (i + 1) + '.',
      ),
      '## The crossing',
      'Mira left the harbour at **noon**.',
      '### The letter',
      'Someone had torn off the signature.',
      '## The crossing',
      revised ? 'At **dawn** the lighthouse went dark.' : 'At **dusk** the lighthouse went dark.',
      '### The letter',
      '> Wait for the *third* bell.',
      '- A brass key\n- Two tickets',
      '## Harbour lights',
      'A private note followed the inventory.',
    ].join('\n\n'),
  );
  return normalizeDocument({
    ...body,
    doc: withDocumentIds({
      type: 'doc',
      content: [
        ...body.doc.content!,
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'The old ferryman was her brother.', marks: [{ type: 'spoiler' }] }],
        },
      ],
    }),
  });
}

export function scenesInProgress(choice: boolean) {
  const body = fromMarkdown(
    [
      '# Northbound',
      '## The crossing',
      'At dawn Mira boarded an empty boat.',
      '### Tickets',
      'The ferryman tore her ticket.',
      '## The crossing',
      'At dusk Mira recognised the ferryman.',
      '### Tickets',
      'She kept both tickets beside the [timetable](https://example.org/ferry).',
      '> ### A warning\n> Wait for the *third* bell.',
      '- A brass key\n- Two tickets',
      '# The logbook',
      ...Array.from({ length: 20 }, (_, index) => '## Day ' + (index + 1) + '\n\nThe tide rose before sunset.'),
      '# Homecoming',
      'This time, she let the last boat go without her.',
    ].join('\n\n'),
  );
  // Opening this same saved revision again must keep its block identities and digest.
  let block = 0;
  const stable = (node: DocumentNode): DocumentNode => ({
    ...node,
    ...(node.attrs?.id ? { attrs: { ...node.attrs, id: 'northbound-' + ++block } } : {}),
    ...(node.content ? { content: node.content.map(stable) } : {}),
  });
  const content = body.doc.content!.map(stable);
  const dusk = content[6]!;
  content[6] = {
    ...dusk,
    content: [...dusk.content!, { type: 'text', text: ' Her brother.', marks: [{ type: 'spoiler' }] }],
  };
  if (choice)
    content.splice(
      9,
      0,
      choiceBlock(
        'tickets',
        {
          choicePointId: 'choice-point:' + '1'.repeat(32),
          options: [{ id: 'option:' + '2'.repeat(32), label: 'Keep the tickets', outcome: { kind: 'continue' } }],
        },
        'Keep the tickets',
      ),
    );
  return normalizeDocument({ ...body, doc: { ...body.doc, content } });
}
