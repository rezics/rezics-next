import type { Meta, StoryObj } from '@storybook/react-vite';
import { realmConcurrentPin, realmModerationHome } from '../../support/realm-moderation-story';

const meta = {
  title: 'Realms/Moderation/Content Cards',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const ReadersAcrossLanguages: StoryObj<typeof meta> = realmModerationHome;

export const ConcurrentPin: StoryObj<typeof meta> = realmConcurrentPin;
