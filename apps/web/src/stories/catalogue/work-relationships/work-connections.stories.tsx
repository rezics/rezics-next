import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';
import { WorkConnections } from '../../../features/catalogue/work-connections';
import { candidateContext } from '../../../features/catalogue/candidate-context';
import type { ConnectionRead } from '../../../features/pages/subject-connections-window';
import { subjectHref } from '../../../subject/subject-href';

const uuid = (n: number) => '01939240-28a1-7c61-870c-' + String(n).padStart(12, '0');
const holder = uuid(1);
const recording = uuid(2);
const part = 'rezics:usesMusic';
const name = 'North Quay · A winter crossing';
const song = 'Return to the Harbour';
const snak = (id: string, content: unknown, data_type = 'string') => ({
  property: { id, data_type },
  value: { type: 'value', content },
});
const read: ConnectionRead = async (address) => {
  const key = address.selection?.relations?.stream ?? 'out:' + part;
  const inbound = key.startsWith('in:');
  const property = key.slice(key.indexOf(':') + 1);
  const stream = {
    key,
    property,
    group: 'relations' as const,
    direction: inbound ? ('in' as const) : ('out' as const),
    label: 'Music',
    forwardLabel: 'Music',
    language: 'en',
  };
  const rows =
    property === part
      ? [0, 1, 2].map((i) => {
          const stmt = {
            ...snak(part, recording, 'wikibase-item'),
            id: uuid(20 + i),
            rank: 'normal',
            references: [],
            qualifiers: [
              snak('schema:position', String(i + 1)),
              snak('rezics:musicUse', ['opening', 'insert', 'ending'][i]),
              snak('rezics:timecode', ['00:15', '14:20', '22:40'][i]),
              snak('wdt:P642', uuid(100 + i), 'wikibase-item'),
              ...(i === 2 ? [snak('rezics:spoilerLevel', { amount: '+2', unit: '1' }, 'quantity')] : []),
            ],
          };
          const summary = {
            id: inbound ? holder : recording,
            type: inbound ? 'schema:Episode' : 'schema:MusicRecording',
            label: { language: 'en', value: inbound ? name : song },
          };
          return inbound
            ? { subject: holder, statement: stmt.id, assertion: stmt, property, summary }
            : { target: recording, statement: stmt, summary };
        })
      : [];
  return {
    ok: true,
    id: address.id,
    release: 'test',
    streams: [stream],
    sections: {
      relations: {
        stream,
        reading: 'a'.repeat(64),
        section: {
          ok: true,
          read: { kind: inbound ? 'links' : 'relations', id: address.id, property, limit: 12 },
          body: { [inbound ? 'links' : 'relations']: rows, next: null, freshness: { caught_up: true } },
        },
      },
    },
  };
};

function Example({ reverse = false, empty = false }: { reverse?: boolean; empty?: boolean }) {
  const locale = getLocale();
  const id = reverse ? recording : holder;
  const label = reverse ? song : name;
  return (
    <PatternStory visitor="Signed Out" path={subjectHref({ id, label }, locale).href}>
      <main className="mx-auto max-w-3xl space-y-5 p-4">
        <h1 className="text-2xl font-semibold">{label}</h1>
        <WorkConnections
          id={id}
          label={label}
          locale={locale}
          type={reverse ? 'schema:MusicRecording' : 'schema:Episode'}
          context={candidateContext}
          release={bundledRelease}
          populated={reverse ? [] : [empty ? 'rezics:scene' : part]}
          read={read}
        />
      </main>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Work Relationships/Works and parts',
  id: 'catalogue-work-connections',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RepeatedMusic: Story = {
  play: async ({ canvasElement }) => {
    const links = await within(canvasElement).findAllByRole('link', { name: song });
    await expect(links).toHaveLength(2);
    const destinations = links.map((link) => new URL((link as HTMLAnchorElement).href));
    await expect(destinations[0]!.pathname).toBe(destinations[1]!.pathname);
    await expect(destinations[0]!.searchParams.get('via')).toContain(uuid(20));
    await expect(destinations[1]!.searchParams.get('via')).toContain(uuid(21));
  },
};
export const Recording: Story = { args: { reverse: true } };
export const UnlistedScene: Story = { args: { empty: true } };
