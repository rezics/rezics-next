import type { Meta, StoryObj } from '@storybook/react-vite';
import { realmModerationHome } from '../../support/realm-moderation-story';

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Moderation',
  id: 'realms-readers-across-languages-moderation',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const Home: StoryObj<typeof meta> = realmModerationHome;
