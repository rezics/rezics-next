import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { DefinitionGuide, DefinitionGuideContent } from '../../../features/catalogue/definition-guide-view';
import { gameCreatePath } from '../../../features/catalogue/game-create-path';
import { definitionGuideFixture, type GuideScenario } from '../../../kernel/fake/definition-guide';
import {
  definitionText,
  definitionGuideHref,
  fetchGuideRelease,
  readGuide,
  type GuideRelease,
} from '../../../features/catalogue/definition-guide';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';

function GuideStory({ scenario = 'active' }: { scenario?: GuideScenario }) {
  const locale = getLocale();
  const fixture = useMemo(() => definitionGuideFixture(scenario), [scenario, locale]);
  return (
    <PatternStory
      path={definitionGuideHref(locale, { ...fixture.address, returnTo: `/${locale}/catalogue/new` })}
      visitor="Signed Out"
    >
      <AppShell>
        <DefinitionGuide
          key={`${scenario}:${locale}`}
          locale={locale}
          address={{ ...fixture.address, returnTo: `/${locale}/catalogue/new` }}
          transport={fixture.transport}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Vocabulary/Type and Field Guide',
  id: 'pages-catalogue-type-and-field-guide',
  component: GuideStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Read-only released metadata and native editor return links. The two presentation cases use the recorded active bundle and an actual immutable historical bundle. Locale, theme and viewport are globals. Native binding/outcome proof and Web/Root visual review remain pending.',
      },
    },
  },
} satisfies Meta<typeof GuideStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function expectEditorLinks(canvasElement: HTMLElement, href: string) {
  const links = within(canvasElement).getAllByRole('link', { name: m.rwguilder_editor() });
  await expect(links).toHaveLength(2);
  for (const link of links) {
    await expect(link).toHaveAttribute('href', href);
    await expect(link).toHaveAccessibleDescription(m.rwguilder_draft());
  }
}

export const ActiveType: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const prefix = await canvas.findByRole('textbox', { name: m.guide_prefix_label() });
    const label = definitionText(definitions.release.types['schema:Recipe'].labels, getLocale()).text;
    await userEvent.type(prefix, label);
    await userEvent.keyboard('{Enter}');
    const recipe = await canvas.findByRole('button', { name: label });
    recipe.focus();
    await userEvent.keyboard('{Enter}');
    await expect(recipe).toHaveAttribute('aria-current', 'true');
    await expect(canvasElement.querySelector('[data-guide-exact]')).not.toHaveAttribute('open');
    await expect(canvasElement.querySelector('[data-guide-exact] input')).toHaveValue('schema:Recipe');
    const name = definitionText(definitions.release.properties['schema:cookTime'].labels, getLocale()).text;
    const field = await canvas.findByRole('link', { name: (accessible: string) => accessible.startsWith(name) });
    expect(field.getAttribute('href')).toContain('property=schema%3AcookTime');
    await expect(canvasElement.ownerDocument.getElementById(recipe.getAttribute('aria-controls')!)).toHaveFocus();
    const filter = canvas.getByRole('searchbox', { name: m.rwguilder_filter() });
    await userEvent.type(filter, 'schema:cookTime');
    await userEvent.tab();
    await expect(field).toHaveFocus();
    await expectEditorLinks(canvasElement, `/${getLocale()}/catalogue/new`);
  },
};
export const GameReleaseWorks: Story = {
  render: () => {
    const locale = getLocale();
    return (
      <PageStory
        visitor="Signed Out"
        path={definitionGuideHref(locale, {
          type: 'wd:Q20631656',
          property: 'schema:exampleOfWork',
          returnTo: `/${locale}${gameCreatePath('release')}`,
        })}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.correction_multiple(), { selector: 'dd:not(details *)' })).toBeVisible();
    const targets = within(canvas.getByText(m.guide_targets(), { selector: 'dt:not(details *)' }).parentElement!);
    for (const id of ['schema:VideoGame', 'wd:Q209163'] as const)
      await expect(
        targets.getByText(definitionText(definitions.release.types[id].labels, getLocale()).text),
      ).toBeVisible();
    await expectEditorLinks(canvasElement, `/${getLocale()}${gameCreatePath('release')}`);
  },
};
export const PinnedField: Story = {
  args: { scenario: 'pinned' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summary = (await canvas.findByText(m.guide_pinned())).closest('summary')!;
    summary.focus();
    await expect(summary).toHaveFocus();
    await expect(getComputedStyle(summary).listStyleType).toBe('none');
    await userEvent.click(summary);
    expect(await canvas.findByText(/sha256:eb8bc8b/)).toBeVisible();
    expect(canvas.getByText(m.guide_integer())).toBeVisible();
    expect(canvas.getByText('min')).toBeVisible();
    const compare = canvas.getByRole('link', { name: m.guide_compare() });
    const { address } = definitionGuideFixture('pinned');
    const returnTo = `/${getLocale()}/catalogue/new`;
    await expect(compare).toHaveAttribute(
      'href',
      definitionGuideHref(getLocale(), { ...address, compare: 'current', returnTo }),
    );
    await expectEditorLinks(canvasElement, returnTo);
  },
};
export const MissingMeaning: Story = { args: { scenario: 'missing-meaning' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const Loading: Story = { args: { scenario: 'loading' } };
export const Denied: Story = { args: { scenario: 'denied' } };
export const InvalidRelease: Story = { args: { scenario: 'invalid' } };
export const UnavailableRetry: Story = {
  args: { scenario: 'unavailable' },
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: actual read-only guide recovery and navigation at 390px measure the editor link, Retry, the exact Type lookup, release disclosure and field links, including rendered label and page containment. Existing recovery behavior is retained. Browser, native and visual verification are deferred.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.guide_unavailable());
    const document = canvasElement.ownerDocument;
    const guide = canvas.getByRole('article');
    const phoneGeometry = async () => {
      const bounds = guide.getBoundingClientRect();
      await expect(bounds.width).toBeGreaterThan(0);
      await expect(bounds.left).toBeGreaterThanOrEqual(0);
      await expect(bounds.right).toBeLessThanOrEqual(canvasElement.ownerDocument.documentElement.clientWidth);
      await expect(guide.scrollWidth).toBeLessThanOrEqual(guide.clientWidth + 1);
      await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        canvasElement.ownerDocument.documentElement.clientWidth,
      );
      for (const target of guide.querySelectorAll<HTMLElement>('button, a, select, summary')) {
        const rect = target.getBoundingClientRect();
        await expect(rect.height).toBeGreaterThanOrEqual(44);
        await expect(rect.width).toBeGreaterThanOrEqual(44);
        await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
        await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
      }
      for (const label of guide.querySelectorAll<HTMLElement>('h1, h2, h3, p, label, button, a, summary')) {
        const box = label.getBoundingClientRect();
        const walker = document.createTreeWalker(label, 4 /* SHOW_TEXT */);
        while (walker.nextNode()) {
          if (!walker.currentNode.textContent?.trim() || walker.currentNode.parentElement?.closest('.sr-only'))
            continue;
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          for (const line of range.getClientRects()) {
            await expect(line.left).toBeGreaterThanOrEqual(box.left - 1);
            await expect(line.right).toBeLessThanOrEqual(box.right + 1);
          }
        }
      }
    };
    await phoneGeometry();
    await userEvent.click(canvas.getByRole('button', { name: m.guide_retry() }));
    expect(await canvas.findByText(m.guide_active())).toBeVisible();
    await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
    await phoneGeometry();
    const releaseSummary = canvas.getByText(m.guide_active()).closest('summary')!;
    releaseSummary.focus();
    await userEvent.click(releaseSummary);
    await expect(releaseSummary.parentElement).toHaveAttribute('open');
    await expect(canvas.getByText(definitions.digest)).toBeVisible();
    await phoneGeometry();
    await userEvent.click(releaseSummary);
    await expect(releaseSummary.parentElement).not.toHaveAttribute('open');
    await userEvent.click(canvas.getByText(m.guide_lookup(), { selector: 'summary' }));
    const exact = canvas.getByRole('textbox', { name: m.guide_exact_id_label() });
    await userEvent.clear(exact);
    await userEvent.type(exact, 'schema:Recipe{Enter}');
    const name = definitionText(definitions.release.properties['schema:cookTime'].labels, getLocale()).text;
    const field = await canvas.findByRole('link', { name: (accessible: string) => accessible.startsWith(name) });
    await expect(field).toHaveAttribute(
      'href',
      `/${getLocale()}/catalogue/definitions?type=schema%3ARecipe&property=schema%3AcookTime&returnTo=${encodeURIComponent(`/${getLocale()}/catalogue/new`)}`,
    );
    await expectEditorLinks(canvasElement, `/${getLocale()}/catalogue/new`);
    await phoneGeometry();
  },
};

function IndependentGuideStory() {
  const locale = getLocale();
  const fixture = useMemo(() => definitionGuideFixture(), [locale]);
  return (
    <PatternStory path="/catalogue/definitions" visitor="Signed Out">
      <AppShell>
        <div className="flex min-w-0 flex-col gap-12">
          <DefinitionGuide locale={locale} address={fixture.address} transport={fixture.transport} />
          <DefinitionGuide locale={locale} address={fixture.address} transport={fixture.transport} />
        </div>
      </AppShell>
    </PatternStory>
  );
}

export const IndependentGuides: Story = {
  render: () => <IndependentGuideStory />,
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: two actual same-address guides share the ordinary read query while retaining independent Type ID inputs and label associations. Uses the recorded active release through the existing fixture transport.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const entries = await canvas.findAllByText(m.guide_lookup(), { selector: 'summary' });
    for (const entry of entries) await userEvent.click(entry);
    const pickers = await canvas.findAllByRole('textbox', { name: m.guide_exact_id_label() });
    await expect(pickers).toHaveLength(2);
    await expect(pickers[0]!.id).not.toBe(pickers[1]!.id);
    const labels = canvas.getAllByText(m.guide_exact_id_label(), { selector: 'label' });
    for (const [index, label] of labels.entries()) {
      await expect(label).toHaveAttribute('for', pickers[index]!.id);
      await userEvent.click(label);
      await expect(pickers[index]).toHaveFocus();
    }
    await userEvent.clear(pickers[1]!);
    await userEvent.type(pickers[1]!, 'schema:Recipe{Enter}');
    await expect(pickers[0]!).toHaveValue('schema:Book');
    await expect(pickers[1]!).toHaveValue('schema:Recipe');
    const guides = canvas.getAllByRole('article');
    const locale = getLocale();
    const book = definitionText(definitions.release.types['schema:Book'].labels, locale).text!;
    const recipe = definitionText(definitions.release.types['schema:Recipe'].labels, locale).text!;
    await expect(
      await within(guides[0]!).findByRole('heading', {
        level: 2,
        name: (accessible: string) => accessible.startsWith(book),
      }),
    ).toBeVisible();
    await expect(
      await within(guides[1]!).findByRole('heading', {
        level: 2,
        name: (accessible: string) => accessible.startsWith(recipe),
      }),
    ).toBeVisible();
  },
};

function LongGuideStory() {
  const locale = getLocale();
  // Constructed long-label presentation inputs, retaining recorded constraint/reference values. Not a new release.
  const release = useMemo(() => {
    const copy = { ...structuredClone(definitions.release), digest: definitions.digest } as GuideRelease;
    for (const labels of [
      copy.types['schema:Book']!.labels,
      copy.properties['schema:author']!.labels,
      copy.properties['schema:position']!.labels,
    ]) {
      labels[locale] = Array(12).fill(definitionText(labels, locale).text).join(' · ');
    }
    return copy;
  }, [locale]);
  const { transport } = useMemo(() => definitionGuideFixture(), [locale]);
  const type = release.types['schema:Book']!;
  const summary = definitionText(type.labels, locale);
  const description = definitionText(type.descriptions, locale);
  const descriptor = {
    typeId: 'schema:Book',
    releaseDigest: release.digest,
    label: summary.text,
    language: summary.lang,
    parents: [],
    description: description.text || null,
    descriptionLanguage: description.lang,
    definition: type,
    properties: Object.fromEntries(type.properties.map((id) => [id, release.properties[id]!])),
  };
  const read = { ok: true as const, pin: 'active' as const, descriptor };
  return (
    <PatternStory path="/catalogue/definitions" visitor="Signed Out">
      <AppShell>
        <div className="flex min-w-0 flex-col gap-12">
          <DefinitionGuideContent
            transport={transport}
            locale={locale}
            address={{ type: 'schema:Book' }}
            read={read}
            retry={() => {}}
          />
          <DefinitionGuideContent
            transport={transport}
            locale={locale}
            address={{ type: 'schema:Book', property: 'schema:author' }}
            read={read}
            retry={() => {}}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

export const LongNamesAndKeyboard: Story = {
  render: () => <LongGuideStory />,
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: constructed long localized names on the actual list and selected-field components at 390px. The recorded active digest, regex and qualifier constraints remain exact. Keyboard disclosure, target geometry, focus and full text ranges are authored browser witnesses, not measured results.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const document = canvasElement.ownerDocument;
    const guides = canvas.getAllByRole('article');
    const geometry = async () => {
      for (const guide of guides) {
        const bounds = guide.getBoundingClientRect();
        await expect(bounds.left).toBeGreaterThanOrEqual(0);
        await expect(bounds.right).toBeLessThanOrEqual(canvasElement.ownerDocument.documentElement.clientWidth);
        await expect(guide.scrollWidth).toBeLessThanOrEqual(guide.clientWidth + 1);
        const touch = document.defaultView?.matchMedia('(width < 48rem), (pointer: coarse)').matches;
        // Closed native details have no visible target or text geometry until expanded.
        for (const target of guide.querySelectorAll<HTMLElement>('a, select, summary, button')) {
          if (target.getClientRects().length === 0) continue;
          const rect = target.getBoundingClientRect();
          if (touch) {
            await expect(rect.width).toBeGreaterThanOrEqual(44);
            await expect(rect.height).toBeGreaterThanOrEqual(44);
          }
          await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
          await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
        }
        for (const text of guide.querySelectorAll<HTMLElement>('h1, h2, h3, p, label, a, summary, dt, dd, code')) {
          if (text.getClientRects().length === 0) continue;
          const box = text.getBoundingClientRect();
          const walker = document.createTreeWalker(text, 4 /* SHOW_TEXT */);
          while (walker.nextNode()) {
            if (!walker.currentNode.textContent?.trim() || walker.currentNode.parentElement?.closest('.sr-only'))
              continue;
            const range = document.createRange();
            range.selectNodeContents(walker.currentNode);
            for (const line of range.getClientRects()) {
              await expect(line.left).toBeGreaterThanOrEqual(Math.max(bounds.left, box.left) - 1);
              await expect(line.right).toBeLessThanOrEqual(Math.min(bounds.right, box.right) + 1);
            }
          }
        }
      }
      await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        canvasElement.ownerDocument.documentElement.clientWidth,
      );
    };
    await geometry();
    const fieldGuide = within(guides[1]!);
    const release = fieldGuide.getByText(m.guide_active()).closest('summary')!;
    release.focus();
    await expect(release).toHaveFocus();
    await userEvent.click(release);
    await expect(release.parentElement).toHaveAttribute('open');
    await expect(fieldGuide.getByText(definitions.digest)).toBeVisible();
    await geometry();
    const qualifierHeading = fieldGuide.getByRole('heading', { level: 3, name: m.guide_qualifiers() });
    const qualifiers = qualifierHeading.closest('section')!.querySelectorAll('summary');
    for (const summary of qualifiers) {
      summary.focus();
      await expect(summary).toHaveFocus();
      await userEvent.click(summary);
      await expect(summary.parentElement).toHaveAttribute('open');
      await geometry();
    }
    const identifier = fieldGuide.getAllByText(m.guide_identifier()).at(-1)!.closest('summary')!;
    identifier.focus();
    await userEvent.click(identifier);
    await expect(identifier.parentElement).toHaveAttribute('open');
    await expect(fieldGuide.getByText('schema:author', { selector: 'code' })).toBeVisible();
    await expect(
      fieldGuide.getByText(definitions.release.properties['wdt:P648'].value.pattern, { selector: 'code' }),
    ).toBeVisible();
    await geometry();
    await userEvent.tab();
    await expect(fieldGuide.getByText('schema:author', { selector: 'code' }).closest('button')).toHaveFocus();
    await userEvent.tab();
    await expect(fieldGuide.getByRole('link', { name: m.guide_fields() })).toHaveFocus();
  },
};

function ComparisonStory() {
  const locale = getLocale();
  const fixture = useMemo(() => definitionGuideFixture('pinned'), [locale]);
  const address = {
    ...fixture.address,
    type: 'schema:Book',
    property: 'rezics:representativeEdition',
    compare: 'current' as const,
    returnTo: `/${locale}/catalogue/new`,
  };
  return (
    <PatternStory path={definitionGuideHref(locale, address)} visitor="Signed Out">
      <AppShell>
        <DefinitionGuide
          locale={locale}
          address={address}
          transport={{
            ...fixture.transport,
            read: () =>
              readGuide(
                address,
                (digest) => fetchGuideRelease(fixture.client, digest),
                () => fixture.transport.directory(locale, ''),
                (type) => fixture.transport.exact(locale, type),
                async () => definitions.digest,
              ),
          }}
        />
      </AppShell>
    </PatternStory>
  );
}
export const PinnedComparison: Story = {
  render: () => <ComparisonStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.guide_pinned_definition() })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: m.guide_current_definition() })).toBeVisible();
    await expect(canvas.getAllByText(m.guide_changed()).length).toBeGreaterThan(0);
    const close = canvas.getByRole('link', { name: m.guide_close_compare() });
    await expect(close.getAttribute('href')).toContain('property=rezics%3ArepresentativeEdition');
    await expect(close.getAttribute('href')).not.toContain('compare=');
    await expect(close.getAttribute('href')).toContain(encodeURIComponent('/' + getLocale() + '/catalogue/new'));
    if (window.matchMedia('(width < 64rem)').matches) {
      const jump = canvas.getByRole('button', { name: m.rwguilder_jump() });
      jump.focus();
      await userEvent.keyboard('{Enter}');
      await expect(canvas.getByRole('heading', { name: m.guide_current_definition() })).toHaveFocus();
    }
    await expectEditorLinks(canvasElement, `/${getLocale()}/catalogue/new`);
  },
};
