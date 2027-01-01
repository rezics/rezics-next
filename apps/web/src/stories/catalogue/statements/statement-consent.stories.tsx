import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { pickText } from '@rezics/composition';
import { peopleReadingFixture } from '../../../kernel/fake/people-reading';
import { expect, userEvent, within } from 'storybook/test';
import { StatementConsentPage } from '../../../features/catalogue/statement-consent-view';
import { consentFixture, type ConsentScenario } from '../../../kernel/fake/statement-consent';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';

function Example({
  scenario = 'private',
  locale: suppliedLocale,
  fromProfile = false,
}: {
  fromProfile?: boolean;
  scenario?: ConsentScenario | 'loading';
  locale?: string;
}) {
  const locale = suppliedLocale ?? getLocale();
  const profile = useMemo(
    () => (fromProfile ? peopleReadingFixture('sparse').profiles.person : undefined),
    [fromProfile],
  );
  const fixture = useMemo(
    () => consentFixture(scenario === 'loading' ? 'private' : scenario, profile),
    [scenario, locale, profile],
  );
  const { id, property, candidate, slot } = fixture.address;
  const publicLabel = profile
    ? pickText(profile.subject.labels, locale).text
    : scenario === 'public'
      ? 'River Ink'
      : '';
  const subject = subjectHref({ id, label: publicLabel }, locale);
  const query = new URLSearchParams({ property, candidate, ...slot });
  return (
    <PatternStory visitor="Signed In" path={`${subject.href}/statement-consent?${query}`}>
      <AppShell>
        <StatementConsentPage
          key={`${scenario}:${locale}`}
          address={fixture.address}
          publicLabel={publicLabel}
          locale={locale}
          transport={{
            ...fixture.transport,
            read: scenario === 'loading' ? () => new Promise<never>(() => {}) : fixture.transport.read,
          }}
        />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Statements/Statement Consent',
  id: 'pages-catalogue-statement-consent',
  component: Example,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A private review of one native candidate. These declared samples exercise the generated client request seam; they do not prove native eligibility, availability or visual acceptance. Sharing and terminal retraction each require confirmation. Public reading is independent of mutation success. Use locale, theme and viewport globals.',
      },
    },
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
async function open(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.statement_consent_open() }));
  return canvas;
}
async function confirm(canvasElement: HTMLElement, operation: 'disclose' | 'retract' = 'disclose') {
  const canvas = await open(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', {
      name: operation === 'disclose' ? m.statement_consent_share() : m.statement_consent_retract(),
    }),
  );
  const submit = await canvas.findByRole('button', {
    name: operation === 'retract' ? m.statement_consent_confirm_retract() : m.statement_consent_confirm(),
  });
  await expect(submit).toBeDisabled();
  await userEvent.click(await canvas.findByRole('checkbox', { name: m.statement_consent_own() }));
  await userEvent.click(submit);
  return canvas;
}
export const SignedOutForExactStatement: Story = {
  render: () => {
    const profile = peopleReadingFixture('sparse').profiles.person;
    const { id, property, candidate, slot } = consentFixture('private', profile).address;
    const href = subjectHref({ id, label: pickText(profile.subject.labels, getLocale()).text }, getLocale()).href;
    const query = new URLSearchParams({ property, candidate, ...slot });
    return <PageStory visitor="Signed Out" prepareSessionOnEntry path={`${href}/statement-consent?${query}`} />;
  },
  play: async ({ canvasElement }) => {
    const title = await within(canvasElement).findByRole('heading', { name: m.statement_consent_title(), level: 1 });
    const gate = within(title.closest('article')!);
    const link = await gate.findByRole('link', { name: m.account_sign_in() });
    const signIn = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
    const destination = new URL(signIn.searchParams.get('return_to')!, signIn);
    const { id, property, candidate, slot } = consentFixture(
      'private',
      peopleReadingFixture('sparse').profiles.person,
    ).address;
    expect(destination.pathname).toContain(`/subjects/${id}/`);
    expect(destination.pathname.endsWith('/statement-consent')).toBe(true);
    expect(Object.fromEntries(destination.searchParams)).toEqual({ property, candidate, ...slot });
    const back = new URL(title.closest('header')!.querySelector('a')!.getAttribute('href')!, signIn);
    expect(back.href).toBe(`${destination.origin}${destination.pathname.replace(/\/statement-consent$/, '')}`);
    expect(gate.queryByRole('button')).toBeNull();
    expect(gate.queryByRole('checkbox')).toBeNull();
  },
};
export const OpenReview: Story = { args: { fromProfile: true } };
export const Private: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText('River Ink')).toBeVisible();
    await expect(await canvas.findByText('Nora Chen')).toBeVisible();
    await expect(await canvas.findByText(m.statement_consent_not_shared())).toBeVisible();
    await expect(await canvas.findByText(m.statement_consent_absent())).toBeVisible();
  },
};
export const Confirmation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    const share = await canvas.findByRole('button', { name: m.statement_consent_share() });
    share.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { level: 3, name: m.statement_consent_share() })).toHaveFocus();
    await expect(await canvas.findByRole('button', { name: m.statement_consent_confirm() })).toBeDisabled();
    const cancel = await canvas.findByRole('button', { name: m.candidate_cancel() });
    cancel.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: m.statement_consent_share() })).toHaveFocus();
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('button', { name: m.statement_consent_share() }));
  },
};
export const Shared: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_shared())).toBeVisible();
    await expect(await canvas.findByText(m.statement_consent_public())).toBeVisible();
    const links = within(canvas.getByRole('navigation', { name: m.statement_consent_title() }));
    const why = links.getByRole('link', { name: m.value_why() });
    const back = links.getByRole('link', { name: m.sources_back() });
    canvas.getByRole('button', { name: m.statement_consent_refresh_public() }).focus();
    await userEvent.tab();
    await expect(why).toHaveFocus();
    await userEvent.tab();
    await expect(back).toHaveFocus();
  },
};
export const Retracted: Story = {
  args: { scenario: 'public' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement, 'retract');
    await expect(await canvas.findByText(m.statement_consent_terminal())).toBeVisible();
    const links = within(canvas.getByRole('navigation', { name: m.statement_consent_title() }));
    await expect(links.queryByRole('link', { name: m.value_why() })).not.toBeInTheDocument();
    await expect(links.getByRole('link', { name: m.sources_back() })).toHaveAttribute(
      'href',
      subjectHref({ id: consentFixture().address.id, label: 'River Ink' }, getLocale()).href,
    );
    await expect(canvas.queryByRole('button', { name: m.statement_consent_share() })).not.toBeInTheDocument();
    await expect(await canvas.findByText(m.statement_consent_absent())).toBeVisible();
  },
};
export const CheckingRemoval: Story = {
  args: { scenario: 'lagging-retraction' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement, 'retract');
    await expect(await canvas.findByText(m.statement_consent_checking())).toBeVisible();
    await expect(canvas.queryByText('Nora Chen')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: m.statement_consent_retract() })).not.toBeInTheDocument();
  },
};
export const LaterAssertion: Story = {
  args: { scenario: 'more' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.statement_consent_share() })).toBeEnabled();
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument();
  },
};
export const CurrentPublicRead: Story = {
  args: { scenario: 'public' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_public())).toBeVisible();
  },
};
export const SharedButNotListed: Story = {
  args: { scenario: 'shared-unlisted' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_shared())).toBeVisible();
    await expect(canvas.getByText(m.statement_consent_absent())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.statement_consent_share() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.statement_consent_retract() })).toBeEnabled();
  },
};

export const CanReadWithoutConsentAccess: Story = {
  args: { scenario: 'actions-refused' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_denied())).toBeVisible();
    await expect(canvas.getByText(m.statement_consent_authority())).toBeVisible();
    await expect(canvas.queryByText(m.statement_consent_shared())).toBeNull();
    await expect(canvas.queryByText(m.statement_consent_not_shared())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.statement_consent_retract() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.statement_consent_share() })).toBeNull();
  },
};

export const Sourced: Story = {
  args: { scenario: 'sourced' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_sourced())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.statement_consent_share() })).not.toBeInTheDocument();
  },
};
export const Empty: Story = {
  args: { scenario: 'empty' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_empty())).toBeVisible();
  },
};
export const Loading: Story = {
  args: { scenario: 'loading' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.candidate_loading());
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_denied())).toBeVisible();
    const links = within(canvas.getByRole('navigation', { name: m.statement_consent_title() }));
    await expect(links.getAllByRole('link')).toHaveLength(1);
    await expect(links.getByRole('link', { name: m.sources_back() })).toHaveAttribute(
      'href',
      subjectHref({ id: consentFixture().address.id, label: '' }, getLocale()).href,
    );
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await expect(await canvas.findByText(m.candidate_invalid())).toBeVisible();
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_conflict())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.statement_consent_share() })).toBeEnabled();
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_uncertain())).toBeVisible();
    await expect(canvas.queryByText(m.statement_consent_not_shared())).toBeNull();
    await expect(canvas.queryByText(m.statement_consent_absent())).toBeNull();
  },
};
export const UnconfirmedRetraction: Story = {
  args: { scenario: 'lost-response' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement, 'retract');
    await expect(await canvas.findByText(m.statement_consent_uncertain())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.statement_consent_retry_retraction() })).toBeEnabled();
    await expect(canvas.queryByText(m.statement_consent_not_shared())).toBeNull();
    await expect(canvas.queryByText(m.statement_consent_terminal())).toBeNull();
  },
};

export const RetrySameRequest: Story = {
  args: { scenario: 'lost-response' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.candidate_retry() }));
    await expect(await canvas.findByText(m.statement_consent_shared())).toBeVisible();
  },
};
export const PublicReadUnavailable: Story = {
  args: { scenario: 'read-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_shared())).toBeVisible();
    await expect(await canvas.findByText(m.candidate_public_unconfirmed())).toBeVisible();
  },
};
export const Pending: Story = {
  args: { scenario: 'pending' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_shared())).toBeVisible();
    await expect(await canvas.findByText(m.statement_consent_absent())).toBeVisible();
  },
};

export const IdentityWithheld: Story = {
  args: { scenario: 'identity-withheld' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_identity_help())).toBeVisible();
    await expect(canvas.queryByText('Nora Chen')).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: m.statement_consent_share() })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.statement_consent_retract() })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.candidate_reload() })).toBeEnabled();
  },
};

export const SubjectUnlabelled: Story = {
  args: { scenario: 'subject-unlabelled' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.statement_consent_identity_help())).toBeVisible();
    await expect(canvas.queryByText('River Ink')).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: m.statement_consent_share() })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.statement_consent_retract() })).toBeDisabled();
  },
};

export const PrivateReadDenied: Story = {
  args: { scenario: 'read-denied' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.statement_consent_denied());
    await expect(canvas.queryByText('River Ink')).not.toBeInTheDocument();
    await expect(canvas.queryByText('Nora Chen')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: m.statement_consent_share() })).not.toBeInTheDocument();
  },
};

export const RetractionConfirmation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    const retract = canvas.getByRole('button', { name: m.statement_consent_retract() });
    retract.focus();
    await userEvent.keyboard('{Enter}');
    const confirmation = canvas.getByRole('region', { name: m.statement_consent_retract() });
    await expect(within(confirmation).getByText('River Ink')).toBeVisible();
    await expect(within(confirmation).getByText('Nora Chen')).toBeVisible();
    await expect(within(confirmation).getByRole('heading')).toHaveFocus();
    await expect(
      within(confirmation).getByRole('button', { name: m.statement_consent_confirm_retract() }),
    ).toBeDisabled();
    within(confirmation).getByRole('button', { name: m.candidate_cancel() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('button', { name: m.statement_consent_retract() })).toHaveFocus();
  },
};

// Independent holders consume the same declared native sample without changing its identities or authority.
function IndependentPanelsExample() {
  const locale = getLocale();
  const first = useMemo(() => consentFixture(), [locale]);
  const second = useMemo(() => consentFixture(), [locale]);
  return (
    <PatternStory visitor="Signed In">
      <AppShell>
        <div className="grid min-w-0 gap-6 xl:grid-cols-2">
          <div data-consent-panel="first">
            <StatementConsentPage key={locale} address={first.address} locale={locale} transport={first.transport} />
          </div>
          <div data-consent-panel="second">
            <StatementConsentPage key={locale} address={second.address} locale={locale} transport={second.transport} />
          </div>
        </div>
      </AppShell>
    </PatternStory>
  );
}

// Authored UNRUN. These plays exercise actual panels; DOM assertions do not establish target geometry.
export const IndependentPanels: Story = {
  render: () => <IndependentPanelsExample />,
  play: async ({ canvasElement }) => {
    const first = within(canvasElement.querySelector<HTMLElement>('[data-consent-panel="first"]')!);
    const second = within(canvasElement.querySelector<HTMLElement>('[data-consent-panel="second"]')!);
    for (const panel of [first, second]) {
      await userEvent.click(panel.getByRole('button', { name: m.statement_consent_open() }));
      await userEvent.click(await panel.findByRole('button', { name: m.statement_consent_share() }));
    }
    const firstCheckbox = first.getByRole('checkbox', { name: m.statement_consent_own() });
    const secondCheckbox = second.getByRole('checkbox', { name: m.statement_consent_own() });
    await expect(firstCheckbox.id).not.toBe(secondCheckbox.id);
    await userEvent.click(first.getByText(m.statement_consent_own()));
    await expect(first.getByRole('button', { name: m.statement_consent_confirm() })).toBeEnabled();
    await expect(second.getByRole('button', { name: m.statement_consent_confirm() })).toBeDisabled();
    await expect(secondCheckbox).not.toBeChecked();
    first.getByRole('button', { name: m.candidate_cancel() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(first.getByRole('button', { name: m.statement_consent_share() })).toHaveFocus();
    await expect(second.getByRole('region', { name: m.statement_consent_share() })).toBeVisible();
    await expect(second.getByRole('button', { name: m.statement_consent_confirm() })).toBeDisabled();
  },
};

export const LongLocalizedConfirmation: Story = {
  args: { locale: 'de' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: 'de' as const };
    await userEvent.click(canvas.getByRole('button', { name: m.statement_consent_open({}, options) }));
    (await canvas.findByRole('button', { name: m.statement_consent_retract({}, options) })).focus();
    await userEvent.keyboard('{Enter}');
    const confirmation = canvas.getByRole('region', { name: m.statement_consent_retract({}, options) });
    await expect(within(confirmation).getByRole('heading', { level: 3 })).toHaveFocus();
    await expect(within(confirmation).getByText(m.statement_consent_retract_help({}, options))).toBeVisible();
    await expect(within(confirmation).getByText('River Ink')).toBeVisible();
    await expect(within(confirmation).getByText('Nora Chen')).toBeVisible();
    await expect(
      within(confirmation).getByRole('button', { name: m.statement_consent_confirm_retract({}, options) }),
    ).toBeDisabled();
  },
};

export const LongLocalizedRecovery: Story = {
  args: { scenario: 'lost-response', locale: 'fr' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: 'fr' as const };
    await userEvent.click(canvas.getByRole('button', { name: m.statement_consent_open({}, options) }));
    await userEvent.click(await canvas.findByRole('button', { name: m.statement_consent_share({}, options) }));
    await userEvent.click(canvas.getByText(m.statement_consent_own({}, options)));
    await userEvent.click(canvas.getByRole('button', { name: m.statement_consent_confirm({}, options) }));
    await expect(await canvas.findByText(m.statement_consent_uncertain({}, options))).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.candidate_retry({}, options) })).toBeEnabled();
    await expect(canvas.getByRole('checkbox')).toHaveAttribute('data-disabled');
    await expect(canvas.queryByRole('button', { name: m.candidate_cancel({}, options) })).not.toBeInTheDocument();
  },
};
