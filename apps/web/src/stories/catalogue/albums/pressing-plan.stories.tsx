import type { SubjectRead } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { RelationEditor } from '../../../features/catalogue/relation-editor';
import { relationFixture } from '../../../kernel/fake/catalogue-relations';
import definitions from '../../../kernel/recorded/definitions-release.json';
import recorded from '../../../kernel/recorded/subject.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { subjectViewHref } from '../../../subject/subject-href';
import { PatternStory } from '../../page';

const id = (n: number) => '0193f141-0000-7000-8000-' + String(n).padStart(12, '0');
const label = 'Folio of tides · RI-07-D';
const choices = [
  { id: id(2), title: 'Salt lens', type: 'schema:MusicRecording', typeLabel: 'Recording', year: 2017 },
  { id: id(3), title: 'Salt lens', type: 'schema:MusicRecording', typeLabel: 'Recording', year: 2025 },
  { id: id(4), title: 'Jetty at noon', type: 'schema:MusicComposition', typeLabel: 'Composition', year: 2017 },
  { id: id(20), title: 'Disc 1 · 02', type: 'skos:Concept', typeLabel: 'Placement' },
  { id: id(21), title: 'Disc 2 · 11', type: 'skos:Concept', typeLabel: 'Placement' },
];

function Pressing({ interrupted = false, mismatch = false }: { interrupted?: boolean; mismatch?: boolean }) {
  const locale = getLocale();
  const editor = useMemo(() => {
    const work = structuredClone(recorded) as unknown as SubjectRead;
    Object.assign(work.subject, {
      id: id(11),
      type: 'schema:MusicRelease',
      release: definitions.digest,
      labels: { en: label },
      statements: {},
      relationCounts: {},
    });
    work.related = {};
    work.account = null;
    const relations = relationFixture('empty', locale, work);
    relations.setActions(['subject.propose']);
    if (interrupted) relations.setScenario('lost-proposal-response');
    return relations;
  }, [interrupted, locale]);
  const path = subjectViewHref({ id: editor.id, label }, locale, 'relation-edit', 'property=schema%3Atrack');
  return (
    <PatternStory visitor="Signed In" path={path}>
      <AppShell>
        <article className="mx-auto w-full min-w-0 max-w-4xl space-y-4 p-4 wrap-anywhere">
          <div className="border-b py-1 font-medium">{label}</div>
          <RelationEditor
            id={editor.id}
            locale={locale}
            autoOpen
            propertyIds={['schema:track']}
            initialProperty="schema:track"
            transport={editor.transport}
            search={async (text, _signal, types) =>
              choices
                .filter((item) => types?.includes(item.type) && item.title.toLowerCase().includes(text.toLowerCase()))
                .map((item) => ({ ...item, types: [item.type], cover: null }))
            }
            trackLookup={async (key) => {
              const entry = choices.find((item) => item.id === key);
              return entry
                ? {
                    state: 'ready',
                    href: subjectViewHref({ id: key, label: entry.title }, locale, 'overview'),
                    identity: {
                      id: key,
                      type: mismatch && key === id(3) ? 'schema:MusicComposition' : entry.type,
                      label: entry.title,
                    },
                  }
                : { state: 'concealed' };
            }}
          />
        </article>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Albums/Pressing plan',
  id: 'catalogue-pressing-plan',
  component: Pressing,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Choose Plan track list. Stage Salt lens (2017) at 2 with Disc 1 · 02 and booklet page 3. Repeat it at 21 with Disc 2 · 11 and booklet page 9. Review and submit each separately.',
      },
    },
  },
} satisfies Meta<typeof Pressing>;
export default meta;
export const Booklet: StoryObj<typeof meta> = {};
export const Interrupted: StoryObj<typeof meta> = {
  args: { interrupted: true },
  parameters: {
    docs: {
      description: { story: 'The first submission loses its receipt. Submit the other row before retrying the first.' },
    },
  },
};
export const Mismatch: StoryObj<typeof meta> = {
  args: { mismatch: true },
  parameters: {
    docs: {
      description: {
        story:
          'The 2025 suggestion resolves to a composition. Review it, then correct the target to the 2017 recording.',
      },
    },
  },
};
