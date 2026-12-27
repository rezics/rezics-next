import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import {
  prepareRoutedReadingFixture,
  readingFixture,
  readingPageFixture,
} from '../../../kernel/fake/settings-preferences-reading';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { activityReturnProfile, installActivityReturnFixture } from './activity-return-fixture';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { participationAccountId, prepareRealmParticipationFixture } from '../../../kernel/fake/realm-home-interface';

function installReadingVisit() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseRealm = prepareRealmParticipationFixture(false);
  const releaseActivity = installActivityReturnFixture('withheld');
  const releasePreferences = prepareRoutedReadingFixture(
    participationAccountId,
    readingFixture('default', {}, { spoilerLevel: 1, suitability: 'show', version: 2 }),
  );
  return () => {
    releasePreferences();
    releaseActivity();
    releaseRealm();
    releaseRequests();
  };
}

export function ReadingVisit({ posts = false, signedOut = false }: { posts?: boolean; signedOut?: boolean }) {
  return (
    <PageStory
      visitor={signedOut ? 'Signed Out' : 'Signed In'}
      {...(signedOut ? {} : { accountId: participationAccountId, credentialMode: 'session' as const })}
      path={posts ? '/@mira/posts' : '/@mira'}
      prepareFixture={installReadingVisit}
    />
  );
}

export async function admittedReading({ canvasElement }: { canvasElement: HTMLElement }) {
  const main = await within(canvasElement).findByRole('main');
  await within(main).findByRole('heading', { level: 1 });
  const cover = '[data-slot="agent-profile-card"] [data-slot="cover"]';
  await waitFor(() => {
    expect(main.querySelector(cover)).not.toBeNull();
    expect(main.querySelector(cover + '[data-state="withheld"]')).toBeNull();
  });
  await within(main).findByRole('button', { name: m.document_image_credit() });
  await expect(within(main).queryByText(m.profile_reading_ready())).toBeNull();
  await expect(within(main).queryByRole('button', { name: m.profile_reading_retry() })).toBeNull();
}

/** Interrupt just this deliberate reread. Sidebar and Follow use independent reads. */
export async function interruptReading(context: { canvasElement: HTMLElement }) {
  await admittedReading(context);
  const canvas = within(context.canvasElement);
  const trigger =
    canvas.queryByRole('button', { name: m.shell_you() }) ?? canvas.getByRole('button', { name: m.account_menu() });
  await userEvent.click(trigger);
  await userEvent.click(await screen.findByText(m.profile_reading_choices()));
  await screen.findByText(m.settings_spoiler_1_title());
  const reload = screen.getByRole('button', { name: m.profile_reading_retry() });
  const fixture = readingPageFixture()!;
  const read = fixture.io.read;
  fixture.io.read = readingFixture('unavailable').io.read;
  try {
    await userEvent.click(reload);
    await within(screen.getByRole('dialog')).findByText(m.profile_reading_unavailable());
  } finally {
    fixture.io.read = read;
  }
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
  const main = canvas.getByRole('main');
  await expect(await within(main).findByText(m.profile_reading_unavailable())).toBeVisible();
  await expect(main.querySelector('[data-slot="agent-profile-card"] [data-state="withheld"]')).not.toBeNull();
  await expect(within(main).queryByRole('button', { name: m.document_image_credit() })).toBeNull();
  await expect(within(main).getByRole('button', { name: m.profile_reading_retry() })).toBeEnabled();
}

export async function restoreReading(context: { canvasElement: HTMLElement }) {
  await interruptReading(context);
  const main = within(context.canvasElement).getByRole('main');
  const view = within(main);
  const profile = main.querySelector<HTMLElement>('[data-slot="agent-profile-card"]')!;
  const identity = within(profile);
  const handle = '@' + activityReturnProfile.handle;
  await expect(identity.getByText(handle)).toBeVisible();
  const retry = view.getByRole('button', { name: m.profile_reading_retry() });
  const fixture = readingPageFixture()!;
  const before = fixture.reads();
  const { notifications, ...preferences } = fixture.current();
  const release = fixture.holdNextRead({ signedIn: true, preferences, notifications, securityHref: null });
  try {
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(fixture.reads()).toBe(before + 1));
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await expect(profile.querySelector('[data-state="withheld"]')).not.toBeNull();
    await expect(identity.queryByRole('button', { name: m.document_image_credit() })).toBeNull();
  } finally {
    release();
  }
  await expect(await view.findByText(m.profile_reading_ready())).toBeVisible();
  await expect(retry).toHaveFocus();
  const credit = await identity.findByRole('button', { name: m.document_image_credit() });
  await expect(identity.getByText(handle)).toBeVisible();
  await expect(identity.getByText(activityReturnProfile.name)).toBeVisible();
  await expect(profile.querySelector('[data-state="loaded"] img')).toBeVisible();
  // A synthetic click addresses the same element even if the inline notice moves it on blur.
  const top = credit.getBoundingClientRect().top;
  let topAtRelease: number | undefined;
  credit.addEventListener(
    'mouseup',
    () => {
      topAtRelease = credit.getBoundingClientRect().top;
    },
    { once: true },
  );
  await userEvent.click(credit);
  await expect(topAtRelease).toBe(top);
  const attribution = await screen.findByRole('dialog', { name: m.document_image_credit() });
  await expect(attribution).toHaveTextContent(activityReturnProfile.name);
  await expect(attribution).toHaveTextContent('CC BY 4.0');
  await waitFor(() => expect(view.queryByText(m.profile_reading_ready())).toBeNull());
  await expect(view.queryByRole('button', { name: m.profile_reading_retry() })).toBeNull();
}
