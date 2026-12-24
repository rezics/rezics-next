import { useMemo } from 'react';
import { chooseSelectValue } from '../../support/select-option';
import { allowedCreateAuthority } from '../../../features/catalogue/identity-intake';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { DefinitionPublicationWorkspace } from '../../../features/catalogue/definition-publication/workspace';
import {
  definitionPublicationFixture,
  type PublicationScenario,
} from '../../../features/catalogue/definition-publication/fixtures';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function PublicationStory({ scenario = 'review' }: { scenario?: PublicationScenario }) {
  const locale = getLocale();
  const fixture = useMemo(() => definitionPublicationFixture(scenario), [scenario, locale]);
  return (
    <PatternStory
      path="/catalogue/definitions/publish"
      visitor={scenario === 'signed-out' ? 'Signed Out' : 'Signed In'}
    >
      <AppShell>
        <DefinitionPublicationWorkspace
          locale={locale}
          scope="platform"
          initial={fixture.initial}
          eligibility={async () => allowedCreateAuthority}
          transport={fixture.transport}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Staff/Catalogue/Definition Publication',
  id: 'pages-catalogue-definition-publication',
  component: PublicationStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Grant-controlled author workspace for native catalogue publication. Review, build continuation, reconciliation and completed publication. Locale, theme and viewport are globals.',
      },
    },
  },
} satisfies Meta<typeof PublicationStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function upload(canvasElement: HTMLElement, scenario: PublicationScenario) {
  const canvas = within(canvasElement);
  const file = await canvas.findByLabelText(m.definition_publication_file());
  const document = definitionPublicationFixture(scenario).preview.document;
  await userEvent.upload(
    file,
    new File([JSON.stringify(document)], scenario === 'build' ? 'catalogue.json' : 'board.json', {
      type: 'application/json',
    }),
  );
  return canvas;
}
async function importReview(canvasElement: HTMLElement, scenario: PublicationScenario = 'review') {
  const canvas = await upload(canvasElement, scenario);
  expect(await canvas.findByText(m.definition_publication_identity())).toBeVisible();
  const publish = await canvas.findByRole('button', {
    name: scenario === 'build' ? m.definition_publication_build() : m.definition_publication_publish(),
  });
  await expect(publish).toBeEnabled();
  if (scenario !== 'build') {
    await expect(canvas.getByText(m.rw_authoring_added_fields())).toBeVisible();
    await expect(canvas.getByText('ex:recommendedAgeForIndependentPlay')).toBeVisible();
  }
}

export const Review: Story = {
  play: async ({ canvasElement }) => importReview(canvasElement),
};

export const BuildContinuation: Story = {
  args: { scenario: 'build' },
  play: async ({ canvasElement }) => {
    await importReview(canvasElement, 'build');
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.definition_publication_build() }));
    const cont = await canvas.findByRole('button', { name: m.definition_publication_continue_build() });
    cont.focus();
    expect(cont).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('button', { name: m.definition_publication_activate() })).toBeEnabled();
  },
};

export const Stale: Story = {
  args: { scenario: 'reconciliation' },
  play: async ({ canvasElement }) => {
    await importReview(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.definition_publication_publish() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.definition_publication_activate() }));
    const reload = await canvas.findByRole('button', { name: m.definition_publication_reload() });
    reload.focus();
    expect(reload).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: m.definition_publication_activate() })).toBeNull();
  },
};

export const Reconciliation: Story = {
  args: { scenario: 'reconciliation' },
  play: async (context) => {
    await Stale.play!(context);
    const canvas = within(context.canvasElement);
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText('ex:CooperativeGame')).toBeVisible();
    await expect(canvas.queryByText('ex:BoardGame')).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: m.definition_publication_activate() }));
    await expect(await canvas.findByText(m.definition_publication_completed())).toBeVisible();
  },
};

export const Completed: Story = {
  args: { scenario: 'completed' },
  play: async ({ canvasElement }) => {
    await importReview(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.definition_publication_publish() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.definition_publication_activate() }));
    expect(await canvas.findByText(m.definition_publication_completed())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.definition_publication_create_subject() })).toBeNull();
    await chooseSelectValue(
      await canvas.findByRole('combobox', { name: m.definition_publication_create_type() }),
      'ex:GameExpansion',
    );
    const create = await canvas.findByRole('button', { name: m.definition_publication_create_subject() });
    create.focus();
    expect(create).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: m.definition_publication_read_subject() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/019a1b2c-3d4e-7f00-8a00-def000000001`,
    );
  },
};

export const Closed: Story = {
  args: { scenario: 'closed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.definition_publication_closed());
    await expect(canvas.queryByLabelText(m.definition_publication_file())).toBeNull();
  },
};
export const Denied: Story = { args: { scenario: 'denied' } };

export const Readback: Story = {
  args: { scenario: 'readback' },
  play: async ({ canvasElement }) => {
    const canvas = await upload(canvasElement, 'readback');
    await userEvent.click(await canvas.findByRole('button', { name: m.definition_publication_publish() }));
    const verify = await canvas.findByRole('button', { name: m.rw_authoring_verify() });
    await expect(canvas.queryByRole('button', { name: m.definition_publication_publish() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.definition_publication_activate() })).toBeNull();
    await userEvent.click(verify);
    await expect(await canvas.findByRole('button', { name: m.definition_publication_activate() })).toBeEnabled();
  },
};
export const InspectionOnly: Story = {
  args: { scenario: 'inspect' },
  play: async ({ canvasElement }) => {
    const canvas = await upload(canvasElement, 'inspect');
    await expect(await canvas.findByText(m.rw_authoring_preview_only())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.definition_publication_publish() })).toBeNull();
  },
};
export const SignInReturn: Story = {
  args: { scenario: 'signed-out' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      '/auth/sign-in?return_to=' + encodeURIComponent('/' + getLocale() + '/catalogue/definitions/publish'),
    );
    await expect(canvas.queryByLabelText(m.definition_publication_file())).toBeNull();
  },
};

export const Uncertain: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await upload(canvasElement, 'uncertain');
    const publish = await canvas.findByRole('button', { name: m.definition_publication_publish() });
    await userEvent.click(publish);
    const resume = await canvas.findByRole('button', { name: m.definition_publication_resume() });
    await expect(publish).toBeDisabled();
    await expect(canvas.getByLabelText(m.definition_publication_file())).toBeDisabled();
    await userEvent.click(resume);
    await expect(await canvas.findByRole('button', { name: m.definition_publication_activate() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.definition_publication_publish() })).toBeNull();
  },
};
export const RepairFile: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await upload(canvasElement, 'invalid');
    await expect(await canvas.findByRole('alert')).toHaveTextContent('/release/types/ex:BoardGame/labels/en');
    await expect(canvas.queryByRole('button', { name: m.definition_publication_publish() })).toBeNull();
  },
};
