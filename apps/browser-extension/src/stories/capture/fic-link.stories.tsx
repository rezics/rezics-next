import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ficTab } from '../../capture/browser';
import { ConnectStory } from '../connect-story';
import { createConversations } from '../conversations/runtime';
import { useRecord } from '../record';
import { wiki } from './fixtures';
import { createCapture } from './runtime';
import { createTab } from './tab';

const first = 'https://stories.example/the-long-ferry/second-edition/chapter-8';
const second = 'https://stories.example/the-long-ferry/second-edition/chapter-9';
const scenarios = ['story', 'changed', 'switched', 'private', 'access', 'interrupted'] as const;

function Visit({ scenario }: { scenario: (typeof scenarios)[number] }) {
  const record = useRecord();
  const [device] = useState(() => {
    const url = scenario === 'private' ? first + '?reader=private' : first;
    const captureServices = createCapture(record, {
      tab: createTab({ ...wiki, url, title: 'After the crossing' }, false),
    });
    let reads = 0;
    captureServices.readFicTab = async (expected) => {
      reads++;
      if (scenario === 'access' && reads === 1) return ficTab(undefined, expected);
      const address = scenario === 'changed' && reads > 1 ? second : url;
      const id = scenario === 'switched' && reads > 1 ? 2 : 1;
      return ficTab({ id, windowId: 1, url: address }, expected);
    };
    const conversations = createConversations(record);
    const download = conversations.download;
    let interrupted = scenario === 'interrupted';
    conversations.download = (name, file) => {
      if (name !== 'rezics-fic-link.json') return download(name, file);
      if (interrupted) {
        interrupted = false;
        throw Error('Interrupted download');
      }
      void file.text().then((text) => record(name + ' · ' + text));
    };
    return { captureServices, conversations };
  });
  return <ConnectStory section="clip" {...device} />;
}

const meta = {
  title: 'Connect/Fic link',
  component: Visit,
  args: { scenario: 'story' },
  render: (args) => <Visit key={args.scenario} {...args} />,
  argTypes: { scenario: { control: 'select', options: scenarios } },
  parameters: {
    docs: {
      description: {
        component:
          'Choose Link for Fic. Compare the exact JSON in the simulated download with the separate Web destination. The page and downloads are fictional. In Changed address, the source moves to chapter nine when you request the file. Review it again before downloading.',
      },
    },
  },
} satisfies Meta<typeof Visit>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Review: Story = {};
export const ChangedAddress: Story = { args: { scenario: 'changed' } };
export const SameLinkInAnotherTab: Story = { args: { scenario: 'switched' } };
export const PrivateLink: Story = { args: { scenario: 'private' } };
export const UnavailableTab: Story = { args: { scenario: 'access' } };
export const InterruptedDownload: Story = { args: { scenario: 'interrupted' } };
