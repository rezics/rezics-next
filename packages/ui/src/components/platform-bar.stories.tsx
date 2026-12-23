import type { Meta, StoryObj } from '@storybook/react-vite';
import { CircleUserRound, KeyRound } from 'lucide-react';
import { Button } from '../shadcn/button';
import { Input } from '../shadcn/input';
import { PlatformBar, platformSearchClass } from './platform-bar';
import { RezicsMark } from './rezics-mark';

const meta = { title: 'Navigation/Platform Bar', component: PlatformBar } satisfies Meta<typeof PlatformBar>;
export default meta;

export const Browser: StoryObj<typeof meta> = {
  args: {
    leading: (
      <>
        <RezicsMark />
        <strong>REZICS</strong>
      </>
    ),
    children: (
      <div className={platformSearchClass}>
        <Input aria-label="Search" placeholder="Search or enter a URL" />
      </div>
    ),
    actions: (
      <>
        <Button variant="ghost" size="icon" className="ui-touch-target" aria-label="Vault">
          <KeyRound />
        </Button>
        <Button variant="ghost" size="icon" className="ui-touch-target" aria-label="REZICS Account">
          <CircleUserRound />
        </Button>
      </>
    ),
  },
};
