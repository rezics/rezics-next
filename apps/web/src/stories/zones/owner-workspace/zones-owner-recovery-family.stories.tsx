import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { ZoneFeedback } from '../../../features/zones/manage/feedback';
import { ZonesRouteError } from '../../../features/zones/manage/route-feedback';
import { zonesNavigation } from '../../../features/zones/manage/navigation';
import type { Failure } from '../../../features/zones/manage/model';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const longReturnTo = `/ja/my/zones/new?name=${'読書と旅の記録 مكتبة الرحلات & "<書棚>" +/#?'.repeat(8)}&cursor=opaque+/cursor==#names`;
const desktop = {};
const phone = {};

const meta = {
  title: 'Zones/Owner Workspace/Owner Recovery Family',
  id: 'patterns-zones-owner-recovery-family',
  component: ZoneFeedback,
  tags: ['!dev', 'interaction'],
  args: { failure: { kind: 'unavailable' }, locale: 'en' },
  render: (args) => (
    <div lang={getLocale()} className="mx-auto min-w-0 max-w-3xl p-4">
      <ZoneFeedback {...args} locale={getLocale()} />
    </div>
  ),
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'ZoneFeedback renders nine failures with optional caller-owned retry. Recovery Targets checks pointer geometry, keyboard focus, and wrapping.',
      },
    },
  },
} satisfies Meta<typeof ZoneFeedback>;
export default meta;
type Story = StoryObj<typeof meta>;

function failure(kind: Failure['kind'], retry = false): Story {
  return {
    args: { failure: { kind }, ...(retry ? { onRetry: fn() } : {}) },
    globals: desktop,
    play: async ({ canvasElement, args }) => {
      const alert = within(canvasElement).getByRole('alert');
      const action = alert.querySelector<HTMLElement>('a,button');
      const signIn = args.failure.kind === 'signed-out';
      expect(alert.querySelector('p')?.textContent).not.toBe('');
      expect(alert.querySelector('details')).toBeNull();
      if (signIn || args.onRetry || args.failure.kind === 'unavailable') {
        expect(action?.tagName).toBe(signIn || !args.onRetry ? 'A' : 'BUTTON');
        action!.focus();
        expect(action).toHaveFocus();
        if (args.onRetry) {
          expect(args.onRetry).not.toHaveBeenCalled();
          if (!signIn) {
            await userEvent.keyboard('{Enter}');
            expect(args.onRetry).toHaveBeenCalledTimes(1);
            expect(within(canvasElement).getByRole('alert')).toBe(alert);
          }
        }
      } else expect(action).toBeNull();
    },
  };
}

export const SignedOut = failure('signed-out');
export const SignedOutWithCallback = failure('signed-out', true);
export const Denied = failure('denied');
export const DeniedWithCallback = failure('denied', true);
export const Closed = failure('closed');
export const ClosedWithCallback = failure('closed', true);
export const Actor = failure('actor');
export const ActorWithCallback = failure('actor', true);
export const Missing = failure('missing');
export const MissingWithCallback = failure('missing', true);
export const Invalid = failure('invalid');
export const InvalidWithCallback = failure('invalid', true);
export const Conflict = failure('conflict');
export const ConflictWithCallback = failure('conflict', true);
export const Stale = failure('stale');
export const StaleWithCallback = failure('stale', true);
export const Unavailable = failure('unavailable');
export const UnavailableWithCallback = failure('unavailable', true);
export const SignInEscaping: Story = {
  ...SignedOutWithCallback,
  globals: phone,
  args: { ...SignedOutWithCallback.args, returnTo: longReturnTo },
  play: async ({ canvasElement, args }) => {
    const link = within(canvasElement).getByRole('link');
    expect(link).toHaveAttribute('href', `/auth/sign-in?return_to=${encodeURIComponent(longReturnTo)}`);
    link.focus();
    expect(link).toHaveFocus();
    expect(args.onRetry).not.toHaveBeenCalled();
  },
};
export const ReturnNavigation: Story = {
  ...Unavailable,
  globals: phone,
  args: { returnTo: longReturnTo },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link');
    expect(link).toHaveAttribute('href', longReturnTo);
    link.focus();
    expect(link).toHaveFocus();
  },
};

export const RecoveryTargets: Story = {
  args: { onRetry: fn() },
  render: ({ onRetry }) => (
    <div className="space-y-3 p-4">
      <ZoneFeedback failure={{ kind: 'signed-out' }} locale="en" />
      <ZoneFeedback failure={{ kind: 'unavailable' }} locale="en" />
      <ZoneFeedback failure={{ kind: 'unavailable' }} locale="en" onRetry={onRetry} />
      <div className="w-24" dir="rtl" lang="de">
        <ZoneFeedback failure={{ kind: 'unavailable' }} locale="de" onRetry={onRetry} />
      </div>
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const retry = canvas.getByRole('button', { name: m.zones_owner_retry({}, { locale: 'en' }) });
    const touchTarget = matchMedia('(width < 48rem), (pointer: coarse)').matches;
    for (const action of [...canvas.getAllByRole('link'), retry]) {
      action.scrollIntoView({ block: 'center' });
      const { x, y, width, height } = action.getBoundingClientRect();
      expect(height).toBeGreaterThan(0);
      const centerX = x + width / 2;
      const centerY = y + height / 2;
      for (const dx of touchTarget ? [-21.5, 21.5] : [0]) {
        for (const dy of touchTarget ? [-21.5, 21.5] : [0]) {
          const hit = action.ownerDocument.elementFromPoint(centerX + dx, centerY + dy);
          expect(action.contains(hit), `Pointer target for ${action.textContent} at (${dx}, ${dy})`).toBe(true);
        }
      }
      const unfocusedShadow = getComputedStyle(action).boxShadow;
      await userEvent.tab();
      expect(action).toHaveFocus();
      expect(action.matches(':focus-visible')).toBe(true);
      await waitFor(() => expect(getComputedStyle(action).boxShadow).not.toBe(unfocusedShadow));
    }
    expect(args.onRetry).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(args.onRetry).toHaveBeenCalledTimes(1);
    const label = m.zones_owner_retry({}, { locale: 'de' });
    const wrapped = canvas.getByRole('button', { name: label });
    const wrappedBounds = wrapped.getBoundingClientRect();
    const text = wrapped.ownerDocument.createRange();
    text.selectNodeContents(wrapped);
    const lines = [...text.getClientRects()];
    expect(wrappedBounds.height).toBeGreaterThanOrEqual(lines.at(-1)!.bottom - lines[0]!.top);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every(({ left, right }) => left >= wrappedBounds.left && right <= wrappedBounds.right)).toBe(true);
    await userEvent.tab();
    expect(wrapped).toHaveFocus();
  },
};

export const RouteFailure: Story = {
  globals: phone,
  render: () => (
    <PatternStory path="/my/zones" visitor="Signed In">
      <AppShell navigation={zonesNavigation}>
        <ZonesRouteError />
      </AppShell>
    </PatternStory>
  ),
};
