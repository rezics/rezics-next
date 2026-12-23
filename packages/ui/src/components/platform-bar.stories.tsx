import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChevronsUpDown, CircleUserRound, KeyRound, Search, Sparkles } from 'lucide-react';
import { Button } from '../shadcn/button';
import { Kbd } from '../shadcn/kbd';
import { PlatformBar, platformSearchClass } from './platform-bar';
import { RezicsMark } from './rezics-mark';

const meta = { title: 'Navigation/Platform Bar', component: PlatformBar } satisfies Meta<typeof PlatformBar>;
export default meta;

export const Browser: StoryObj<typeof meta> = {
  args: {
    leading: (
      <Button
        variant="ghost"
        className="ui-touch-target min-w-0 shrink max-sm:gap-1 max-sm:px-0 max-[360px]:[&_svg.size-7]:size-5"
      >
        <RezicsMark />
        <span className="truncate">Personal</span>
        <ChevronsUpDown />
      </Button>
    ),
    children: (
      <div className={platformSearchClass + ' flex items-center justify-center gap-2 max-md:hidden'}>
        <Button variant="ghost">
          <Search /> Find in workspace <Kbd>/</Kbd>
        </Button>
        <Button variant="secondary">
          <Sparkles /> Ask REZICS
        </Button>
      </div>
    ),
    actionsClassName: 'max-sm:gap-0',
    actions: (
      <>
        <Button variant="ghost" size="icon" className="ui-touch-target md:hidden" aria-label="Find in workspace">
          <Search />
        </Button>
        <Button variant="secondary" size="icon" className="ui-touch-target md:hidden" aria-label="Ask REZICS">
          <Sparkles />
        </Button>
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
