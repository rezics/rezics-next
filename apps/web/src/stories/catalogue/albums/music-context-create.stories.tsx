import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { chooseSelectValue } from '../../support/select-option';
import { m } from '../../../paraglide/messages.js';
import type { Release } from '@rezics/definitions';
import { CatalogueCreatePage } from '../../../features/catalogue/create-subject-layout';
import { allowedCreateAuthority } from '../../../features/catalogue/identity-intake';
import { MusicContextCreateSession } from '../../../features/catalogue/music-context-create-session';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const meta = {
  title: 'Catalogue/Music/Create a music context',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const initial = { ok: true as const, digest: definitions.digest, release: definitions.release as Release };

function ContextDraft() {
  const locale = getLocale();
  return (
    <PatternStory visitor="Signed In" path="/catalogue/music-context">
      <AppShell>
        <CatalogueCreatePage locale={locale}>
          <MusicContextCreateSession
            locale={locale}
            initial={initial}
            transport={{
              eligibility: async () => allowedCreateAuthority,
              submit: async () => ({ ok: false, reason: 'unavailable' }),
              read: async () => ({ state: 'unavailable' }),
            }}
          />
        </CatalogueCreatePage>
      </AppShell>
    </PatternStory>
  );
}

export const DraftByType: StoryObj<typeof meta> = {
  render: () => <ContextDraft />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.identity_intake_authority_allowed());
    const type = await canvas.findByRole('combobox', { name: m.catalogue_create_type() });
    await chooseSelectValue(type, 'schema:Place');
    const name = () => canvas.getByRole('textbox', { name: m.catalogue_create_label() });
    await userEvent.type(name(), 'Harbor Stage');
    await userEvent.type(canvas.getByRole('textbox', { name: m.catalogue_create_language() }), 'en');
    await chooseSelectValue(type, 'schema:MusicEvent');
    await expect(name()).toHaveValue('');
    await chooseSelectValue(type, 'schema:Place');
    await expect(name()).toHaveValue('Harbor Stage');
    await userEvent.click(canvas.getByRole('button', { name: m.catalogue_create_submit() }));
    await expect(await canvas.findByText(m.catalogue_create_review_terms_only())).toBeVisible();
  },
};
