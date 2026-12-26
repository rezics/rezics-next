import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { button, waitFor } from '../../support/auth-story';
import {
  RosterEntry,
  observed,
  sameNameMembers,
  firstName,
  nextName,
  nextMember,
  nextCursor,
} from './membership.fixture';

export default {
  title: 'Account/Organizations/Membership Page',
  id: 'pages-account-organization-membership-entry',
  parameters: { docs: { story: { inline: false } } },
};

type Interaction = { canvasElement: HTMLElement };

export const OwnerRoster = {
  render: () => <RosterEntry role="owner" />,
};

export const RestrictedRoster = {
  render: () => <RosterEntry role="member" />,
  play: async ({ canvasElement }: Interaction) => {
    await waitFor(() => canvasElement.textContent?.includes(firstName));
    if (button(canvasElement, m.auth_members_change_role()) || button(canvasElement, m.auth_members_remove()))
      throw new Error('A member must not receive owner controls.');
  },
};

export const ReviewSelectedMember = {
  tags: ['!dev'],
  render: () => <RosterEntry role="owner" />,
  play: async ({ canvasElement }: Interaction) => {
    const forward = await waitFor(() => button(canvasElement, m.auth_inventory_next()));
    forward.click();
    await waitFor(
      () => canvasElement.textContent?.includes(nextName) && !canvasElement.textContent.includes(firstName),
    );
    const change = await waitFor(() => button(canvasElement, m.auth_members_change_role()));
    change.click();
    const confirmation = await waitFor(() => canvasElement.querySelector('#membership-confirmation'));
    const submit = await waitFor(() => button(canvasElement, m.auth_members_make_owner()));
    const observation = observed(canvasElement);
    if (
      confirmation.textContent !== m.auth_members_confirm_heading() ||
      !submit.disabled ||
      observation.addresses.length !== 2 ||
      observation.addresses[1] !== nextCursor ||
      observation.reviews.length !== 1 ||
      observation.reviews[0] !== nextMember ||
      observation.writes !== 0
    )
      throw new Error('Review must bind the exact page and member before any write can be sent.');
    const cancel = await waitFor(() => button(canvasElement, m.auth_inventory_cancel()));
    cancel.click();
    await waitFor(() => canvasElement.ownerDocument.activeElement === change);
    if (observation.writes || observation.addresses.length !== 2 || confirmation.isConnected)
      throw new Error('Cancel must restore the selected action on the same page without a write.');
  },
};

export const SimilarMembers = { render: () => <RosterEntry role="owner" scenario="similar" /> };

export const ReviewNamesake = {
  ...SimilarMembers,
  play: async ({ canvasElement }: Interaction) => {
    const member = sameNameMembers[1]!;
    const cue = shortenIdentifier(member, sameNameMembers);
    const row = await waitFor(() =>
      [...canvasElement.querySelectorAll('li')].find((item) => item.textContent?.includes(cue)),
    );
    const remove = button(row, m.auth_members_remove());
    if (!remove?.getAttribute('aria-label')?.includes(cue))
      throw new Error('The roster action must identify the namesake.');
    remove.click();
    const review = await waitFor(() =>
      canvasElement.querySelector('section[aria-labelledby="membership-confirmation"]'),
    );
    const observation = observed(canvasElement);
    if (!review.textContent?.includes(cue) || observation.reviews[0] !== member || observation.writes !== 0)
      throw new Error('Keep the chosen namesake recognizable through review of the exact membership.');
  },
};

export const AnotherOwner = { render: () => <RosterEntry role="owner" scenario="coOwner" /> };

export const MemberWithoutLeave = { render: () => <RosterEntry role="member" scenario="noLeave" /> };
export const MembersUnavailable = { render: () => <RosterEntry role="owner" scenario="unavailable" /> };
export const EmptyWithNext = { name: 'Empty first page', render: () => <RosterEntry role="owner" scenario="empty" /> };
export const UnresolvedAfterAuthorityLoss = {
  name: 'Lost owner access',
  render: () => <RosterEntry role="member" scenario="lost" />,
  play: async ({ canvasElement }: Interaction) => {
    const review = await waitFor(() => button(canvasElement, m.auth_members_recovery_retry()));
    await waitFor(() => !review.disabled);
    review.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_members_denied()));
  },
};
export const InaccessiblePrevious = {
  name: 'Previous page failed',
  render: () => <RosterEntry role="owner" scenario="failedPrevious" />,
  play: async ({ canvasElement }: Interaction) => {
    (await waitFor(() => button(canvasElement, m.auth_inventory_next()))).click();
    await waitFor(() => canvasElement.textContent?.includes(nextName));
    button(canvasElement, m.auth_members_previous_page())!.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_members_conflict()));
  },
};
