import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { InlineSpoilerBlur } from '@rezics/ui/inline-spoiler-blur';
import { SpoilerBlur, type SpoilerBlurProps } from '@rezics/ui/spoiler-blur';
import { Button } from '../shadcn/button.tsx';
import { withSurface } from '../stories/support.tsx';
import { Cover, ReadingDisclosureScope, type CoverSummary } from './cover.tsx';
import { MediaImage } from './media-image.tsx';
import { CoverCard } from './cover-card.tsx';

const subject = { id: 'performer', title: 'Ada Finch', types: ['schema:Person'] };

function CreditExample(props: SpoilerBlurProps) {
  const [reading, setReading] = useState('first');
  const [opened, setOpened] = useState(false);
  return (
    <div className="max-w-md space-y-4">
      <ReadingDisclosureScope.Provider value={reading}>
        <SpoilerBlur {...props}>
          <CoverCard
            title={subject.title}
            href="#performer"
            density="small"
            creditAvatar="person"
            cover={{ subject, cover: null, src: () => '' }}
            essentialCredit={props.children}
            onClick={(event) => {
              event.preventDefault();
              setOpened(true);
            }}
          />
        </SpoilerBlur>
      </ReadingDisclosureScope.Provider>
      <Button
        variant="outline"
        className="ui-control"
        onClick={() => {
          setOpened(false);
          setReading((previous) => (previous === 'first' ? 'second' : 'first'));
        }}
      >
        Switch reader
      </Button>
      {opened && <p role="status">Performer opened</p>}
    </div>
  );
}

const meta = {
  title: 'Layout/Spoiler blur',
  component: SpoilerBlur,
  decorators: [withSurface],
  args: {
    label: 'Show spoiler',
    hideLabel: 'Hide spoiler',
    children: <span>The ferryman · English</span>,
  },
  render: (args) => <CreditExample {...args} />,
} satisfies Meta<typeof SpoilerBlur>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Credit: Story = {};
export const CreditInteraction: Story = {
  ...Credit,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: args.label });
    const switchReader = canvas.getByRole('button', { name: 'Switch reader' });
    const content = canvasElement.ownerDocument.getElementById(toggle.getAttribute('aria-controls')!)!;
    const link = canvas.getByRole('link', { hidden: true });
    const height = content.getBoundingClientRect().height;
    await expect(toggle).toBeEmptyDOMElement();
    await expect(toggle).toHaveAttribute('title', args.label);
    await expect(content).toHaveAttribute('inert');
    await expect(getComputedStyle(content).filter).toContain('blur(');
    await expect(canvas.queryByRole('link')).toBeNull();
    toggle.focus();
    link.focus();
    await expect(toggle).toHaveFocus();

    // A press over the normal link must reveal the row without following the link.
    const point = link.getBoundingClientRect();
    const target = canvasElement.ownerDocument.elementFromPoint(point.left + 2, point.top + 2);
    await expect(target).toBe(toggle);
    await userEvent.click(toggle);
    await expect(toggle).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: args.hideLabel })).toBeNull();
    await expect(content).toHaveFocus();
    await expect(content).not.toHaveAttribute('inert');
    await expect(content.getBoundingClientRect().height).toBe(height);
    await expect(canvas.queryByRole('status')).toBeNull();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: subject.title })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('status')).toHaveTextContent('Performer opened');
    await expect(content).not.toHaveAttribute('inert');
    for (let visit = 0; visit < 2; visit++) {
      await userEvent.click(switchReader);
      await expect(canvas.getByRole('button', { name: args.label })).toHaveAttribute('aria-expanded', 'false');
      await expect(canvas.queryByRole('link')).toBeNull();
    }
  },
};

export const WithRehide: Story = {
  args: { allowRehide: true },
  render: (args) => (
    <div className="max-w-xl">
      <SpoilerBlur {...args}>
        <span>{subject.title}</span>
      </SpoilerBlur>
    </div>
  ),
};
export const WithRehideInteraction: Story = {
  ...WithRehide,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: args.label });
    const name = canvas.getByText(subject.title);
    const before = name.getBoundingClientRect();
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    await expect(toggle).toHaveFocus();
    await expect(toggle).toHaveAccessibleName(args.hideLabel);
    await expect(toggle).toHaveAttribute('title', args.hideLabel);
    await expect(toggle.querySelector('svg')).toBeVisible();
    const after = name.getBoundingClientRect();
    const button = toggle.getBoundingClientRect();
    const gap = getComputedStyle(name).direction === 'rtl' ? after.left - button.right : button.left - after.right;
    await expect(gap).toBeGreaterThanOrEqual(-1);
    await expect(gap).toBeLessThan(5);
    await expect(after.top).toBeCloseTo(before.top, 0);
    await userEvent.keyboard(' ');
    await expect(toggle).toBeEmptyDOMElement();
    await expect(toggle).toHaveAccessibleName(args.label);
    await expect(toggle).toHaveFocus();
  },
};

const garden = 'the ferryman’s garden beyond the old harbour wall';

export const Inline: Story = {
  render: ({ label, hideLabel, allowRehide }) => (
    <p className="max-w-[32ch]">
      The map points to{' '}
      <InlineSpoilerBlur allowRehide={allowRehide ?? false} label={label} hideLabel={hideLabel} preview={garden}>
        <a className="underline" href="#garden">
          {garden}
        </a>
      </InlineSpoilerBlur>{' '}
      on the other side of the river.
    </p>
  ),
};
export const InlineInteraction: Story = {
  ...Inline,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: args.label });
    await expect(toggle).toHaveAttribute('title', args.label);
    await expect(toggle.getClientRects().length).toBeGreaterThan(1);
    await expect(getComputedStyle(toggle.querySelector('[inert]')!).filter).toContain('blur(');
    await expect(toggle.querySelector('svg, a')).toBeNull();
    await expect(canvasElement.querySelector('a')).toBeNull();
    toggle.focus();
    await userEvent.keyboard(' ');
    const link = canvas.getByRole('link', { name: garden });
    await expect(link.parentElement).toHaveFocus();
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

function DeferredExample({ label, hideLabel }: SpoilerBlurProps) {
  const [level, setLevel] = useState(0);
  return (
    <div className="max-w-md space-y-4">
      <SpoilerBlur label={label} hideLabel={hideLabel} defer resetKey={level} gated={level < 2}>
        <a href="#evidence" className="inline-flex min-h-11 items-center underline">
          Inspect the original artwork
        </a>
      </SpoilerBlur>
      <Button variant="outline" onClick={() => setLevel((previous) => (previous + 1) % 3)}>
        Change spoiler level ({level})
      </Button>
    </div>
  );
}

export const Deferred: Story = {
  render: (args) => <DeferredExample {...args} />,
};
export const DeferredInteraction: Story = {
  ...Deferred,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const reveal = () => canvas.getByRole('button', { name: args.label });
    const change = canvas.getByRole('button', { name: /Change spoiler level/ });
    await expect(canvasElement.querySelector('a')).toBeNull();
    await userEvent.click(reveal());
    await expect(canvas.getByRole('link')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: args.hideLabel })).toBeNull();
    await userEvent.click(change);
    await expect(canvasElement.querySelector('a')).toBeNull();
    await userEvent.click(reveal());
    const original = canvas.getByRole('link');
    await userEvent.click(change);
    await expect(canvas.getByRole('link')).toBe(original);
    await expect(canvas.queryByRole('button', { name: args.hideLabel })).toBeNull();
    await userEvent.click(change);
    await expect(reveal()).toHaveAttribute('aria-expanded', 'false');
    await expect(canvasElement.querySelector('a')).toBeNull();
  },
};

const portrait: CoverSummary = {
  media: 'portrait',
  width: 32,
  height: 32,
  placeholder: { thumbhash: '3OcRJYB4d3h/iIeHeEh3eIhw+j3A', color: '#5f6b80' },
  variants: [{ format: 'webp', width: 32 }],
  focalPoint: null,
  credit: null,
  withheld: 'suitability',
};
const swatch = () =>
  `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#5f6b80"/></svg>')}`;

export const NestedMedia: Story = {
  args: { allowRehide: true },
  render: (args) => (
    <div className="max-w-xs">
      <SpoilerBlur {...args}>
        <div className="flex items-center gap-4">
          <Cover subject={subject} cover={portrait} src={swatch} size="xs" suitability="blur" />
          <MediaImage
            media="sample"
            width={32}
            height={32}
            variants={portrait.variants}
            src={swatch}
            sizes="32px"
            alt="Colour sample"
          />
        </div>
      </SpoilerBlur>
    </div>
  ),
};
export const NestedMediaInteraction: Story = {
  ...NestedMedia,
  tags: ['!dev', '!autodocs', 'interaction'],
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const cover = canvasElement.querySelector('[data-slot="cover"]');
    await expect(cover).toHaveAttribute('data-state', 'placeholder');
    await expect(canvasElement.querySelector('img, source')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: args.label }));
    await expect(cover).toHaveAttribute('data-state', 'withheld');
    await expect(cover?.querySelector('img, source')).toBeNull();
    await expect(canvas.getByRole('img', { name: 'Colour sample' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: args.hideLabel }));
    await expect(canvasElement.querySelector('img, source')).toBeNull();
  },
};
