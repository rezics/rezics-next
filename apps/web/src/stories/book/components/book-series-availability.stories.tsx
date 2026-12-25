import { getLocale } from '../../../paraglide/runtime';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { LiteraryReaderEntry } from '../../../features/catalogue/literary-reader/entry';
import {
  literaryGrainExample,
  literaryIds,
  literaryStatement,
} from '../../../features/catalogue/literary-reader/examples';
import { grainExample, literaryReaderContext } from '../../support/literary-grain-story';

const meta = {
  title: 'Book/Components/Volume List States',
  id: 'book-components-volume-states',
  tags: ['api-owner'],
  render: (args) => <LiteraryReaderEntry {...args} compactContents locale={getLocale()} />,
  component: LiteraryReaderEntry,
  args: grainExample(),
  decorators: [literaryReaderContext],
} satisfies Meta<typeof LiteraryReaderEntry>;
export default meta;
type Story = StoryObj<typeof meta>;
const windowState = (status: number): Story => {
  const input = grainExample();
  return { args: { ...input, windows: [{ ...input.windows[0]!, status }] } };
};
export const Preparing: Story = {
  parameters: { __id: 'pages-subjects-literary-grain--preparing' },
  ...windowState(202),
};
export const Withheld: Story = { parameters: { __id: 'pages-subjects-literary-grain--withheld' }, ...windowState(403) };
export const Unavailable: Story = {
  parameters: { __id: 'pages-subjects-literary-grain--unavailable' },
  ...windowState(503),
};
const { next: _next, ...terminal } = literaryGrainExample().windows[0]!;
const { status: _status, ...loading } = literaryGrainExample().windows[0]!;
export const Empty: Story = {
  parameters: { __id: 'pages-subjects-literary-grain--empty' },
  args: { windows: [{ ...terminal, rows: [], complete: true }] },
};
export const Unsupported: Story = {
  parameters: { __id: 'pages-subjects-literary-grain--unsupported' },
  args: { descriptorState: 'unsupported', definitions: undefined },
};
export const Loading: Story = {
  parameters: { __id: 'pages-subjects-literary-grain--loading' },
  args: { windows: [loading] },
};
const multipleStreams = () => {
  const input = grainExample();
  const member = input.windows[0]!;
  const assertion = literaryStatement('schema:exampleOfWork', literaryIds.series);
  return {
    ...input,
    windows: [
      member,
      { ...member, node: 'members-secondary' },
      {
        ...member,
        node: 'editions-supplied',
        property: 'schema:exampleOfWork',
        direction: 'inverse' as const,
        rows: [
          {
            subject: literaryIds.edition,
            property: 'schema:exampleOfWork',
            statement: assertion.id,
            assertion,
            label: 'Harbour edition',
            type: 'bf:Instance',
            related: {},
            summary: {
              id: literaryIds.edition,
              type: 'bf:Instance',
              label: { value: 'Harbour edition', language: 'en' },
            },
          },
        ],
      },
    ],
  };
};
export const MultipleStreams: Story = {
  parameters: { __id: 'pages-subjects-literary-grain--multiple-streams' },
  args: multipleStreams(),
};
