import type { Meta, StoryObj } from '@storybook/react-vite';
import { bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { useMemo } from 'react';
import { allowedCreateAuthority } from '../../../features/catalogue/identity-intake';
import { SubjectQuotes } from '../../../features/catalogue/quotation/subject-quotes';
import { catalogueCreateFixture } from '../../../kernel/fake/catalogue-create';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const source = '0193d101-0000-7000-8000-000000008213';
const title = 'Clockwork Harbour — The Midnight Departure from the Old North Pier';

function Example({ retry = false, recording = false }: { retry?: boolean; recording?: boolean }) {
  const locale = getLocale();
  const fixture = useMemo(() => catalogueCreateFixture(retry ? 'uncertain' : 'ready', locale), [retry, locale]);
  return (
    <PatternStory visitor="Signed In" path={'/subjects/' + source + '/clockwork-harbour'}>
      <AppShell>
        <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <SubjectQuotes
            id={source}
            subjectType={recording ? 'schema:MusicRecording' : 'schema:VideoGame'}
            title={title}
            locale={locale}
            transport={{
              authority: async () => allowedCreateAuthority,
              editionSearch: async (text) =>
                'clockwork harbour'.includes(text.trim().toLowerCase())
                  ? [
                      {
                        id: '0193d101-0000-7000-8000-000000008340',
                        title: 'Clockwork Harbour · North America',
                        typeLabel: 'Music release',
                        types: ['schema:MusicRelease'],
                        cover: null,
                      },
                    ]
                  : [],
              titles: async () => [
                { id: '0193d101-0000-7000-8000-000000008214', label: 'A farewell on the platform' },
                { id: '0193d101-0000-7000-8000-000000008215', label: 'The last train · 01:24–01:48' },
              ],
              submit: async (command) => {
                const { violations } = checkSubjectInput(command.item, bundledRelease, undefined, true);
                if (violations.length) return { ok: false, reason: 'invalid', errors: violations };
                return fixture.transport.submit(command);
              },
            }}
          />
        </main>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Quotations/Add a Quote',
  id: 'pages-subjects-add-quote',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const GameScene: Story = {};
export const Recording: Story = { args: { recording: true } };
export const LostResponse: Story = { args: { retry: true } };
