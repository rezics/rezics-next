import { fromPlainText, type DocumentNode } from '@rezics/document';
import { choiceBlock, choiceMemoryKey, compileChapter, variantBlock, type ChoiceOption } from '@rezics/narrata';
import type { ManuscriptInput } from '../../../studio/manuscript-contract';

const token = (n: number) => n.toString().padStart(32, '0');
const option = (n: number) => 'option:' + token(n);

function chapter(title: string, opening: string, ...blocks: DocumentNode[]): ManuscriptInput {
  const body = fromPlainText(opening, 'blocks');
  return {
    title,
    licence: 'LicenseRef-rezics-terms',
    subjectIds: [],
    body: { ...body, doc: { ...body.doc, content: [...body.doc.content!, ...blocks] } },
  };
}

function decision(n: number, ...options: ChoiceOption[]) {
  return choiceBlock(
    'decision-' + n,
    { choicePointId: 'choice-point:' + token(n), options },
    options.map((row) => row.label).join(' / '),
  );
}

export function signalDesk(id: (n: number) => string, french = false) {
  const text = (en: string, fr: string) => (french ? fr : en);
  return chapter(
    text('The signal desk', 'Le poste de signalisation'),
    text(
      'A lamp swings above the tide chart. At the window, a ferryman holds out his hand. “Can I borrow that light?”',
      'Une lampe oscille au-dessus de la carte des marées. À la fenêtre, un passeur tend la main. « Vous me prêtez cette lampe ? »',
    ),
    decision(
      1,
      {
        id: option(1),
        remember: true,
        label: text('Lend him the lamp', 'Lui prêter la lampe'),
        outcome: { kind: 'continue' },
        effects: [{ key: 'trust', op: 'add', value: 1 }],
        reply: text('He takes it by the handle.', 'Il la prend par la poignée.'),
      },
      {
        id: option(2),
        remember: true,
        label: text('Keep it at the desk', 'La garder au poste'),
        outcome: { kind: 'continue' },
        effects: [{ key: 'lamp', op: 'set', value: 1 }],
      },
    ),
    variantBlock(
      'lamp-light',
      {
        variantId: 'variant:' + token(1),
        alternatives: [
          {
            id: 'alternative:' + token(1),
            when: [{ key: choiceMemoryKey(id(74), option(1)), op: 'eq', value: 1 }],
            text: text(
              'Down on the quay your light bobs over the black water.',
              'En bas du quai, votre lumière danse sur les eaux noires.',
            ),
          },
        ],
      },
      text('The map glows in the circle of lamplight.', 'La carte brille dans le halo de la lampe.'),
    ),
    decision(
      2,
      {
        id: option(3),
        label: text('Walk to the quay', 'Descendre au quai'),
        outcome: { kind: 'call', occurrenceId: id(77) },
      },
      {
        id: option(4),
        label: text('Take the unlit stairs', 'Prendre l’escalier sombre'),
        outcome: { kind: 'goto', occurrenceId: id(79) },
        enabledIf: [{ key: 'lamp', op: 'eq', value: 1 }],
        disabledReason: text('You need a light to see the steps.', 'Il faut une lampe pour voir les marches.'),
      },
      {
        id: option(5),
        label: text('Ask him to sound the bell', 'Lui demander de sonner'),
        outcome: { kind: 'goto', occurrenceId: id(79) },
        visibleIf: [{ key: 'trust', op: 'ge', value: 1 }],
      },
    ),
    ...fromPlainText(
      text(
        'Back at the desk a green needle trembles on the dial.',
        'De retour au poste, une aiguille verte frémit sur le cadran.',
      ),
      'blocks',
    ).doc.content!,
    decision(3, {
      id: option(6),
      label: text('Head to the junction', 'Aller à l’aiguillage'),
      outcome: { kind: 'goto', occurrenceId: id(79) },
    }),
  );
}

export function trialChapters(id: (n: number) => string, problems = false) {
  const desk = signalDesk(id);
  if (problems) compileChapter(desk.body).choices[1]!.options[2]!.outcome = { kind: 'goto', occurrenceId: id(308) };
  return [
    { document: 73, occurrence: 74, input: desk },
    {
      document: 76,
      occurrence: 77,
      input: chapter(
        'The quay',
        'The ferryman has left a coil of rope on the wet boards.',
        decision(4, {
          id: option(7),
          label: 'Tie up the boat and return',
          outcome: { kind: 'return' },
          ...(problems && { enabledIf: [{ key: 'trust', op: 'ge' as const, value: 2 }] }),
          effects: [{ key: 'trust', op: 'add', value: 1 }],
        }),
      ),
    },
    {
      document: 78,
      occurrence: 79,
      input: chapter(
        'Rail junction',
        'The points rattle. In the distance a train whistles.',
        decision(
          5,
          {
            id: option(8),
            label: 'Wait for another whistle',
            outcome: { kind: 'goto', occurrenceId: id(79) },
            effects: [{ key: 'whistles', op: 'add', value: problems ? 0 : 1 }],
            visibleIf: [{ key: 'whistles', op: 'lt', value: 2 }],
          },
          {
            id: option(9),
            label: 'Throw the switch',
            outcome: { kind: 'end' },
            enabledIf: [{ key: 'whistles', op: 'ge', value: 2 }],
          },
        ),
      ),
    },
    ...(problems
      ? [
          {
            document: 305,
            occurrence: 306,
            input: chapter('The waiting room', 'The benches are empty.'),
          },
        ]
      : []),
  ];
}
