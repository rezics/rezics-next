import { fromMarkdown, normalizeDocument, withDocumentIds } from '@rezics/document';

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
