import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import {
  prepareRoutedReadingFixture,
  readingFixture,
  readingPageFixture,
} from '../../../kernel/fake/settings-preferences-reading';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { installActivityReturnFixture } from './activity-return-fixture';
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
