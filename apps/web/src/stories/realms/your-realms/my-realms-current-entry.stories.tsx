import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { PageStory, PatternStory, pageReady, type PageStoryContext } from '../../page';
import {
  interfaceCursors,
  interfaceInventory,
  interfaceRealmId,
  interfaceRealmTitle,
  interfaceRealmAddress,
} from '../../../kernel/fake/realm-home-interface';
import { MyRealmsPageView } from '../../../community/my-realms-page';
import type {
  MyRealmsCurrentController,
  MyRealmsCurrentRow,
  MyRealmsNativePage,
} from '../../../community/my-realms-current/contract';
import { formatMyRealmsCurrent } from '../../../community/my-realms-native';
import recording from '../../../kernel/recorded/my-realms.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

// The entry state uses the recorder's actual response. Leave operation states exercise only the selected review UI.
const recorded = formatMyRealmsCurrent(recording as unknown as MyRealmsNativePage);
const member = recorded.realms[0];
if (!member) throw new Error('The My Realms response recording must contain its current member.');

const leaveAdvice = {
  state: 'available',
  method: 'DELETE',
  path: `/v1/realms/${member.realmId}/membership`,
  body: null,
  expectedStatus: 202,
} as const;
const selectedLeave: MyRealmsCurrentRow = {
  ...member,
  current: {
    ...member.current,
    actions: { ...member.current.actions, leave: leaveAdvice },
  },
};

const earlierId = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const earlier: MyRealmsCurrentRow = {
  ...selectedLeave,
  realmId: earlierId,
  name: 'Illustrative earlier Realm',
  current: {
    ...selectedLeave.current,
    description: 'Illustrative membership before the selected Realm.',
    destination: { ...selectedLeave.current.destination, realmId: earlierId },
    actions: {
      ...selectedLeave.current.actions,
      enter: { state: 'prohibited', reason: 'not_authorized' },
      manage: { state: 'prohibited', reason: 'not_authorized' },
      leave: { ...leaveAdvice, path: `/v1/realms/${earlierId}/membership` },
    },
  },
};
const illustrativePage = { signedIn: true, realms: [earlier, selectedLeave], next: null };

// Presentation-only fixture: the real controller owns retirement and original command operands.
function IllustrativeReview({ controller }: { controller: MyRealmsCurrentController }) {
  const [review, setReview] = useState(controller.review);
  const [retired, setRetired] = useState(false);
  return (
    <>
      <p>Illustrative review interactions; no membership command or session change is executed.</p>
      <MyRealmsPageView
        page={retired ? { ...illustrativePage } : illustrativePage}
        currentController={{
          ...controller,
          review: retired ? null : review,
          select: (row) => setReview({ ...controller.review!, row }),
          discard: () => setReview(null),
        }}
      />
      <button type="button" onClick={() => setRetired(true)}>
        Replace illustrative page/session
      </button>
    </>
  );
}

function reviewController(phase: 'pending' | 'uncertain'): MyRealmsCurrentController {
  return {
    ready: true,
    review: {
      row: selectedLeave,
      phase,
      standing: 'member',
      ...(phase === 'pending' ? { workflowId: 'recorded-pending-operation' } : {}),
      retryAllowed: phase === 'uncertain',
    },
    select() {},
    cancel() {},
    confirm() {},
    retry: fn(),
    refresh() {},
    discard() {},
  };
}

const meta = {
  title: 'Realms/Your Realms/Current Membership',
  id: 'pages-community-my-realms-current-entry',
  component: MyRealmsPageView,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Member entry uses the refreshed kernel recording. Pending and uncertain reviews, including the earlier Realm, use illustrative presentation fixtures; they do not execute membership commands.',
      },
    },
  },
  args: { page: { signedIn: true, realms: [member], next: null } },
  render: (args) => (
    <PatternStory visitor="Signed In" path="/realms">
      <MyRealmsPageView {...args} />
    </PatternStory>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.realms_heading() })).toBeVisible();
    for (const realm of args.page.realms) {
      const row = within(canvas.getByRole('article', { name: realm.name }));
      await expect(row.getByRole('heading', { level: 2, name: realm.name })).toBeVisible();
      await expect(row.getByText(realm.current.description)).toBeVisible();
      const open = row.queryByRole('link', { name: realm.name });
      if (realm.current.actions.enter.state === 'available') {
        await expect(open).toBeVisible();
        await expect(open).toHaveAttribute('href', `/${getLocale()}/realms/${realm.realmId}`);
      } else await expect(open).toBeNull();
      await expect(row.queryByRole('link', { name: m.my_realms_manage() })).toBeNull();
      const contributions = row.queryByRole('link', { name: m.my_realms_contributions() });
      if (realm.current.actions.enter.state === 'available') await expect(contributions).toBeVisible();
      else await expect(contributions).toBeNull();
      const membership = row.getByText(m.realm_membership_label(), { selector: 'summary' });
      await expect(membership.closest('details')).not.toHaveAttribute('open');
      if (realm.current.actions.leave.state === 'available' && args.currentController?.ready) {
        await expect(membership.closest('details')?.querySelector('time')).toBeInTheDocument();
        await expect(row.queryByText(m.my_realms_action_prohibited({ action: m.my_realms_manage() }))).toBeNull();
        continue;
      }
      if (realm.current.actions.leave.state !== 'available') {
        await expect(membership.closest('details')).toContainElement(row.getByText(m.my_realms_leave_owner()));
      }
      await userEvent.click(membership);
      await waitFor(() =>
        expect(row.getByText(m.my_realms_action_prohibited({ action: m.my_realms_manage() }))).toBeVisible(),
      );
    }
    if (args.currentController?.review?.phase === 'pending') {
      const review = canvasElement.querySelector('[data-slot="my-realms-leave-review"]');
      await expect(review).toHaveAttribute('data-phase', 'pending');
      await expect(review).toHaveAttribute('data-workflow-id', 'recorded-pending-operation');
      await expect(review).toHaveTextContent(m.realm_members_current());
    } else if (args.currentController?.review?.phase === 'uncertain') {
      const review = canvasElement.querySelector('[data-slot="my-realms-leave-review"]');
      await expect(review).toHaveAttribute('data-phase', 'uncertain');
      await expect(within(review as HTMLElement).getByText(m.realm_leave_uncertain())).toBeVisible();
      await expect(
        within(review as HTMLElement).getByRole('button', { name: m.realm_leave_retry_same() }),
      ).toBeVisible();
    } else {
      await expect(canvas.getByText(m.my_realms_leave_owner())).toBeVisible();
      await expect(canvas.queryByRole('button', { name: m.realm_leave() })).toBeNull();
    }
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
} satisfies Meta<typeof MyRealmsPageView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MemberEntry: Story = {};

export const SelectedLeavePending: Story = {
  args: {
    page: illustrativePage,
    currentController: reviewController('pending'),
  },
};

export const UncertainExactRetry: Story = {
  render: (args) => (
    <PatternStory visitor="Signed In" path="/realms">
      <IllustrativeReview controller={args.currentController!} />
    </PatternStory>
  ),
  args: {
    page: illustrativePage,
    currentController: reviewController('uncertain'),
  },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    const leaves = await view.findAllByRole('button', { name: m.realm_leave() });
    await expect(leaves).toHaveLength(2);
    const leave = leaves[1]!;
    leave.scrollIntoView({ block: 'center' });
    const top = leave.getBoundingClientRect().top;
    await userEvent.click(leave);
    await expect(leave.getBoundingClientRect().top).toBe(top);
    const focus = fn(leave.focus.bind(leave));
    leave.focus = focus;
    const review = view.getByRole('region', { name: m.my_realms_leave_review() });
    await expect(leave).toHaveAttribute('aria-controls', review.id);
    await expect(leave).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(review).toBeVisible();
    await userEvent.tab();
    const retry = within(review).getByRole('button', { name: m.realm_leave_retry_same() });
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.currentController!.retry).toHaveBeenCalledTimes(1);
    await expect(review).toHaveTextContent(m.realm_leave_uncertain());
    await userEvent.keyboard('{Escape}');
    await expect(review).toBeVisible();
    await userEvent.click(within(review).getByRole('button', { name: m.realm_membership_command_discard() }));
    await expect(leave).toHaveFocus();
    await expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    await userEvent.click(leaves[0]!);
    await expect(view.getByRole('region', { name: m.my_realms_leave_review() }).previousElementSibling).toBe(
      leaves[0]!,
    );
    await userEvent.click(leave);
    await expect(view.getAllByRole('region', { name: m.my_realms_leave_review() })).toHaveLength(1);
    await userEvent.click(
      within(view.getByRole('region', { name: m.my_realms_leave_review() })).getByRole('button', {
        name: m.realm_membership_command_discard(),
      }),
    );
    await expect(leave).toHaveFocus();
    await userEvent.click(leave);
    const replacement = view.getByRole('button', { name: 'Replace illustrative page/session' });
    await userEvent.click(replacement);
    await expect(view.queryByRole('region', { name: m.my_realms_leave_review() })).toBeNull();
    await expect(replacement).toHaveFocus();
  },
};

const routedMemberPath = `/realms?cursor=${interfaceCursors.member}`;
let routedMemberContext: PageStoryContext | undefined;

function captureRoutedMember(context: PageStoryContext) {
  routedMemberContext = context;
  return () => {
    if (routedMemberContext === context) routedMemberContext = undefined;
  };
}

export const RoutedMemberEntry: Story = {
  name: 'Actual route · member entry',
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={routedMemberPath} onReady={captureRoutedMember} />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const view = within(canvas.getByRole('main'));
    const row = within(await view.findByRole('article', { name: interfaceRealmTitle }));
    const source = interfaceInventory(interfaceCursors.member)!.items[0]!.current.viewer.membership;
    if (source.state !== 'member') throw new Error('Expected an admitted membership.');
    const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(source.since),
    );
    const joined = row.getByText(m.rw_directory_joined_on({ date }));
    await expect(joined).toHaveAttribute('datetime', source.since);
    await expect(joined).not.toBeVisible();
    const membership = row.getByText(m.realm_membership_label());
    await userEvent.click(membership);
    await waitFor(() => expect(joined).toBeVisible());
    await userEvent.click(membership);
    await expect(view.getByRole('link', { name: m.realm_directory_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/directory?view=all`,
    );
    await expect(view.getByRole('link', { name: m.realm_setup_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/new`,
    );
    const open = row.getByRole('link', { name: interfaceRealmTitle });
    const href = `/${getLocale()}/realms/${interfaceRealmId}`;
    await expect(open).toHaveAttribute('href', href);
    await expect(row.getByRole('link', { name: m.my_realms_manage() })).toHaveAttribute('href', `${href}/members`);
    await expect(view.queryByRole('region', { name: m.my_realms_leave_review() })).toBeNull();

    if (!routedMemberContext) throw new Error('The routed member story did not mount.');
    const { router } = routedMemberContext;
    open.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceRealmTitle })).toBeVisible();
    await expect(open).not.toBeInTheDocument();
    await expect(router.state.location.publicHref).toBe(`/${getLocale()}/realms/by-address/${interfaceRealmAddress}`);

    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(`/${getLocale()}${routedMemberPath}`));
    const restored = within(await canvas.findByRole('article', { name: interfaceRealmTitle }));
    const restoredOpen = restored.getByRole('link', { name: interfaceRealmTitle });
    await expect(restoredOpen).toHaveAttribute('href', href);
    await waitFor(() => expect(restoredOpen).toHaveFocus());
  },
};

export const RoutedWithheldDestination: Story = {
  name: 'Actual route · membership with withheld destination',
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`/realms?cursor=${interfaceCursors.withheld}`} />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(within(canvasElement).getByRole('main'));
    await expect(await view.findByRole('heading', { level: 2, name: interfaceRealmTitle })).toBeVisible();
    await expect(view.queryByRole('link', { name: interfaceRealmTitle })).toBeNull();
    await expect(view.queryByRole('link', { name: m.my_realms_manage() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.my_realms_contributions() })).toBeNull();
    await expect(view.getByRole('button', { name: m.realm_leave() })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_directory_heading() })).toBeVisible();
    await expect(view.getByText(m.my_realms_action_prohibited({ action: m.my_realms_open() }))).toBeVisible();
  },
};

export const RoutedDeliberateLeave: Story = {
  name: 'Actual route · deliberate leave review and cancel',
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={routedMemberPath} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const view = within(main);
    const leave = await view.findByRole('button', { name: m.realm_leave() });
    await expect(leave).toHaveAttribute('aria-expanded', 'false');
    const focus = fn(leave.focus.bind(leave));
    leave.focus = focus;
    leave.focus();
    const top = leave.getBoundingClientRect().top;
    await userEvent.keyboard('{Enter}');
    const review = await view.findByRole('region', { name: m.my_realms_leave_review() });
    await expect(leave).toHaveFocus();
    await expect(leave.getBoundingClientRect().top).toBe(top);
    await expect(review.closest('[data-slot="my-realms-item"]')).toBe(leave.closest('[data-slot="my-realms-item"]'));
    await expect(leave).toHaveAttribute('aria-controls', review.id);
    await expect(view.getByRole('link', { name: interfaceRealmTitle })).toBeVisible();
    await expect(within(review).getByText(m.my_realms_leave_confirm({ realm: interfaceRealmTitle }))).toBeVisible();
    await userEvent.tab();
    await expect(within(review).getByRole('button', { name: m.my_realms_leave_confirm_button() })).toHaveFocus();
    await userEvent.tab();
    await expect(within(review).getByRole('button', { name: m.action_cancel() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(view.queryByRole('region', { name: m.my_realms_leave_review() })).toBeNull();
    await expect(leave).toHaveFocus();
    await expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    await userEvent.click(leave);
    await expect(leave).toHaveFocus();
    await userEvent.click(
      within(view.getByRole('region', { name: m.my_realms_leave_review() })).getByRole('button', {
        name: m.action_cancel(),
      }),
    );
    await expect(leave).toHaveFocus();
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};

export const RoutedSparseContinuation: Story = {
  name: 'Actual route · sparse inventory keeps continuation',
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`/realms?cursor=${interfaceCursors.sparse}`} />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(within(canvasElement).getByRole('main'));
    await expect(await view.findByText(m.realm_list_details_sparse_page_empty())).toBeVisible();
    await expect(view.queryByText(m.realms_empty())).toBeNull();
    const next = view.getByRole('link', { name: visitedPageName('next') });
    await expect(new URL(next.getAttribute('href')!, location.origin).searchParams.get('cursor')).toBe(
      interfaceCursors.next,
    );
    await expect(view.queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
    next.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('heading', { level: 2, name: interfaceRealmTitle })).toBeVisible();
    await waitFor(() => expect(view.getByRole('heading', { level: 1, name: m.realms_heading() })).toHaveFocus());
    const previous = view.getByRole('link', { name: visitedPageName('previous') });
    await expect(previous).toBeVisible();
    await expect(new URL(previous.getAttribute('href')!, location.origin).searchParams.get('cursor')).toBe(
      interfaceCursors.sparse,
    );
    await userEvent.click(previous);
    await expect(await view.findByText(m.realm_list_details_sparse_page_empty())).toBeVisible();
    await expect(view.queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
    await expect(view.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms`,
    );
    await userEvent.click(view.getByRole('link', { name: visitedPageName('next') }));
    await expect(await view.findByRole('link', { name: visitedPageName('previous') })).toBeVisible();
  },
};
