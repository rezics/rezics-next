import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo, useState } from 'react';
import { defaultParseSearch } from '@tanstack/react-router';
import { allowedCreateAuthority, type CreateAuthority } from '../../../features/catalogue/identity-intake';
import { relationPicker } from '../../../features/catalogue/relation-editor-search';
import recorded from '../../../kernel/recorded/search.json';
import { PublicationEditor } from '../../../features/catalogue/publication-editor-form';
import { publicationEditorHref, publicationEditorSearch } from '../../../features/catalogue/publication-editor-address';
import { PublicationIsbnWorkPicker } from '../../../features/catalogue/publication-isbn-work-picker';
import {
  publicationCreatedId,
  publicationFixture,
  type PublicationScenario,
} from '../../../kernel/fake/publication-editor';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { lanternBooks, namesake } from '../../discover/search/book-namesakes';
import { PatternStory } from '../../page';

function PublicationStory({
  scenario = 'ready',
  workType = 'schema:Book',
  signedOut = false,
  authority = allowedCreateAuthority,
}: {
  scenario?: PublicationScenario;
  workType?: string;
  signedOut?: boolean;
  authority?: CreateAuthority;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => publicationFixture(scenario, locale, workType), [scenario, locale, workType]);
  return (
    <PatternStory
      path={`/catalogue/publication?work=${fixture.work.subject.id}`}
      visitor={signedOut ? 'Signed Out' : 'Signed In'}
    >
      <AppShell>
        <PublicationEditor
          key={`${scenario}:${locale}:${workType}`}
          work={fixture.work.subject.id}
          locale={locale}
          session={signedOut ? 'signed-out' : 'signed-in'}
          transport={{ ...fixture.transport, eligibility: async () => authority }}
          search={async () => [
            {
              id: '00000000-0000-4000-8000-00000000e003',
              title: 'Example Press',
              types: ['schema:Organization'],
              typeLabel: 'Publisher',
              cover: null,
            },
          ]}
          onNavigate={() => {
            /* Keep the exact confirmed reader link available for review. */
          }}
        />
      </AppShell>
    </PatternStory>
  );
}

const ferryBooks = [...lanternBooks, namesake(3, 'The Lantern Ferry')];

function DirectEditionStory() {
  const locale = getLocale();
  const [work, setWork] = useState(ferryBooks[1]!.id);
  const fixture = useMemo(() => {
    const fixture = publicationFixture('ready', locale);
    const book = ferryBooks.find((book) => book.id === work)!;
    const author = book.facts?.['schema:author']?.[0];
    const subject = fixture.work.subject;
    const credit = subject.statements['schema:author']![0]!;
    Object.assign(subject, {
      id: work,
      labels: book.labels,
      aliases: {},
      descriptions: {},
      statements: {},
      relationCounts: {},
    });
    Object.assign(fixture.work.summary!, { id: work, label: { language: 'en', value: book.labels.en } });
    fixture.work.related = {};
    if (author?.kind === 'item') {
      credit.value = { type: 'value', content: author.id };
      subject.statements['schema:author'] = [credit];
      fixture.work.related[author.id] = { type: 'schema:Person', labels: author.labels };
    }
    return fixture;
  }, [locale, work]);
  return (
    <PatternStory key={work} path={publicationEditorHref({ locale, work })} visitor="Signed In">
      <AppShell>
        <PublicationEditor
          work={work}
          locale={locale}
          session="signed-in"
          transport={{ ...fixture.transport, eligibility: async () => allowedCreateAuthority }}
          search={async () => []}
          searchBooks={async (text) =>
            ferryBooks
              .filter((book) => book.labels.en!.toLowerCase().includes(text.toLowerCase()))
              .map((book) => {
                const author = book.facts?.['schema:author']?.[0];
                return {
                  id: book.id,
                  title: book.labels.en!,
                  types: [book.type],
                  typeLabel: 'Book',
                  cover: fixture.work.summary?.cover ?? null,
                  ...(author?.kind === 'item' && { detail: author.labels.en! }),
                };
              })
          }
          onNavigate={(href) => {
            const address = publicationEditorSearch(defaultParseSearch(new URL(href, window.location.href).search));
            if (!address.isbn && ferryBooks.some((book) => book.id === address.work)) setWork(address.work);
          }}
        />
      </AppShell>
    </PatternStory>
  );
}

const handoffIsbn = '9780156012195';

function IsbnHandoffStory() {
  const locale = getLocale();
  const [work, setWork] = useState('');
  const pickerHref = publicationEditorHref({ locale, isbn: handoffIsbn });
  const fixture = useMemo(() => {
    if (!work) return;
    const fixture = publicationFixture('ready', locale);
    if (fixture.work.subject.id === work) return fixture;
    const selected = recorded.subjects.find((item) => item.id === work);
    if (!selected) return;
    // The sparse search records have no public credits, even when the titles match.
    Object.assign(fixture.work.subject, {
      id: selected.id,
      labels: selected.labels,
      aliases: {},
      descriptions: {},
      statements: {},
      relationCounts: {},
    });
    fixture.work.related = {};
    fixture.work.summary = null;
    return fixture;
  }, [locale, work]);
  return (
    <PatternStory key={work} path={publicationEditorHref({ locale, isbn: handoffIsbn, work })} visitor="Signed In">
      <AppShell>
        {fixture ? (
          <div
            onClickCapture={(event) => {
              if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0) return;
              if (!(event.target instanceof Element) || event.target.closest('a')?.getAttribute('href') !== pickerHref)
                return;
              event.preventDefault();
              setWork('');
            }}
          >
            <PublicationEditor
              work={work}
              initialIsbn={handoffIsbn}
              locale={locale}
              session="signed-in"
              transport={{ ...fixture.transport, eligibility: async () => allowedCreateAuthority }}
              search={async () => []}
              onNavigate={() => {}}
            />
          </div>
        ) : (
          <PublicationIsbnWorkPicker
            isbn={handoffIsbn}
            locale={locale}
            session="signed-in"
            onRetrySession={() => {}}
            search={relationPicker(locale, 'publicationBook')}
            onNavigate={(href) => {
              const address = publicationEditorSearch(defaultParseSearch(new URL(href, window.location.href).search));
              if (address.isbn === handoffIsbn) setWork(address.work);
            }}
          />
        )}
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Editorial Workspace/Publication Editor',
  id: 'pages-catalogue-publication-editor',
  component: PublicationStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Choose the existing work, check for a matching publication, then review the work link and evidence. Requests and reader recovery use local fixtures.',
      },
    },
  },
} satisfies Meta<typeof PublicationStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function fill(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_label() }), 'A distinct edition');
  const language = canvas.getByRole('textbox', { name: m.catalogue_create_language() });
  await userEvent.clear(language);
  await userEvent.type(language, 'en');
  await userEvent.click(canvas.getByRole('checkbox', { name: m.publication_independent() }));
  await userEvent.type(
    within(canvasElement.querySelector('[id$="-work-link"]') as HTMLElement).getByRole('textbox', {
      name: m.correction_url(),
    }),
    'https://publisher.example/edition',
  );
  const field = canvas.getByRole('combobox', { name: m.publication_field() });
  await chooseSelectValue(field, 'schema:isbn');
  await userEvent.click(within(field.closest('fieldset')!).getByRole('button', { name: m.correction_add() }));
  await userEvent.type(canvas.getByRole('textbox', { name: m.correction_value() }), '978-0-140-44430-8');
  return canvas;
}
async function submit(canvasElement: HTMLElement) {
  const canvas = await fill(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: m.publication_review() }));
  await expect(await canvas.findByRole('heading', { name: m.publication_review() })).toHaveFocus();
  await userEvent.click(canvas.getByRole('button', { name: m.publication_submit() }));
  return canvas;
}
export const DirectEdition: Story = {
  render: () => <DirectEditionStory />,
  parameters: {
    docs: {
      description: {
        story:
          'Add a French translation of The Lantern Ferry by Ada Marsh without an ISBN. Start on the Book by Otis Reed, change the Work and check the parent at review. A third Book has no public credit.',
      },
    },
  },
};
export const IsbnHandoff: Story = {
  render: () => <IsbnHandoffStory />,
  parameters: {
    docs: {
      description: {
        story:
          'Search for The Little Prince. Inspect the sparse Work, then change to the one credited to Antoine de Saint-Exupéry and check the ISBN before review.',
      },
    },
  },
};
export const Ready: Story = {};
export const Loading: Story = { args: { scenario: 'loading' } };
export const NoReleasedProfile: Story = { args: { scenario: 'empty' } };
export const SignedOut: Story = { args: { signedOut: true } };
export const WorkUnavailable: Story = { args: { scenario: 'concealed' } };
export const SuccessfulCreation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('link', { name: m.catalogue_create_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${publicationCreatedId}/a-distinct-edition`,
    );
    expect(canvas.queryByRole('button', { name: m.publication_submit() })).toBeNull();
  },
};
export const GrainRequired: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole('textbox', { name: m.catalogue_create_label() }), 'A file in French');
    await userEvent.click(canvas.getByRole('button', { name: m.publication_review() }));
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_invalid());
    expect(canvas.getByRole('checkbox', { name: m.publication_independent() })).toHaveAttribute('aria-invalid', 'true');
  },
};
export const AnthologyWorkLink: Story = {
  args: { workType: 'schema:Movie' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelectValue(await canvas.findByRole('combobox', { name: m.relation_property() }), 'bf:hasPart');
    await expectSelectValue(canvas.getByRole('combobox', { name: m.relation_property() }), 'bf:hasPart');
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_denied());
    expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toHaveValue('A distinct edition');
  },
};
export const Invalid: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_invalid());
    expect(canvas.getByRole('textbox', { name: m.correction_value() })).toHaveValue('978-0-140-44430-8');
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_conflict());
    expect(canvas.getByRole('button', { name: m.publication_review() })).toBeDisabled();
  },
};
export const UnavailableRetry: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.catalogue_create_retry() }));
    expect(await canvas.findByRole('textbox', { name: m.catalogue_create_label() })).toBeVisible();
  },
};
export const UncertainRetry: Story = {
  args: { scenario: 'uncertain' },
  parameters: {
    docs: {
      description: {
        story:
          'Review an edition, recover an interrupted submission and open the exact publication without losing or duplicating the draft.',
      },
    },
  },
  play: async ({ canvasElement, step }) => {
    await step(
      'Review the publication, retry the same edition after a lost response and open the reader for the confirmed edition',
      async () => {
        const canvas = within(canvasElement);
        await canvas.findByRole('textbox', { name: m.catalogue_create_label() });
        const article = canvas.getByRole('article');
        const bounds = article.getBoundingClientRect();
        await expect(bounds.width).toBeLessThanOrEqual(canvasElement.ownerDocument.documentElement.clientWidth);
        const contained = async (element: HTMLElement) => {
          const rect = element.getBoundingClientRect();
          await expect(element).toBeVisible();
          await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
          await expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
        };
        const readable = async (element: HTMLElement) => {
          await contained(element);
          await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
          await expect(element.scrollHeight).toBeLessThanOrEqual(element.clientHeight + 1);
          const text = canvasElement.ownerDocument.createRange();
          text.selectNodeContents(element);
          const rect = element.getBoundingClientRect();
          for (const line of text.getClientRects()) {
            await expect(line.left).toBeGreaterThanOrEqual(rect.left - 1);
            await expect(line.right).toBeLessThanOrEqual(rect.right + 1);
            await expect(line.bottom).toBeLessThanOrEqual(rect.bottom + 1);
          }
          return text.getClientRects().length;
        };
        const touch = window.matchMedia('(width < 48rem), (pointer: coarse)').matches;
        const target = async (element: HTMLElement) => {
          await contained(element);
          await expect(element.getBoundingClientRect().height).toBeGreaterThanOrEqual(touch ? 44 : 32);
          await expect(element.getBoundingClientRect().width).toBeGreaterThanOrEqual(touch ? 44 : 32);
        };
        const field = canvas.getByRole('combobox', { name: m.publication_field() });
        const add = within(field.closest('fieldset')!).getByRole('button', { name: m.correction_add() });
        const create = canvas.getByRole('button', { name: m.publication_review() });
        const back = canvas.getByRole('link', { name: m.publication_back() });
        const discovery = canvas.getByRole('link', { name: m.publication_search() });
        const workUrl = within(canvasElement.querySelector('[id$="-work-link"]') as HTMLElement).getByRole('textbox', {
          name: m.correction_url(),
        });
        for (const control of [
          canvas.getByRole('textbox', { name: m.catalogue_create_label() }),
          canvas.getByRole('textbox', { name: m.catalogue_create_language() }),
          canvas.getByRole('combobox', { name: m.relation_property() }),
          field,
          add,
          workUrl,
          create,
          back,
          discovery,
        ])
          await target(control);
        // The selector keeps its own phone row instead of shrinking beside Add.
        if (window.matchMedia('(width < 40rem)').matches)
          await expect(add.getBoundingClientRect().top).toBeGreaterThanOrEqual(field.getBoundingClientRect().bottom);
        for (const action of [add, create, back, discovery]) await readable(action);
        // Constrain the actual localized action to exercise wrapping without substituting its copy or component.
        const previousMaxWidth = discovery.style.maxWidth;
        try {
          discovery.style.maxWidth = '7rem';
          await target(discovery);
          const lines = await readable(discovery);
          if (getLocale() === 'en') await expect(lines).toBeGreaterThan(1);
        } finally {
          discovery.style.maxWidth = previousMaxWidth;
        }
        const independent = canvas.getByRole('checkbox', { name: m.publication_independent() });
        const confirmation = canvas.getByText(m.publication_independent(), { selector: 'label', exact: true });
        await target(confirmation);
        await readable(confirmation);
        await userEvent.click(confirmation);
        await expect(independent).toBeChecked();
        await userEvent.click(confirmation);
        await expect(independent).not.toBeChecked();
        await chooseSelectValue(field, 'schema:isbn');
        await userEvent.click(add);
        const remove = canvas.getByRole('button', { name: m.relation_remove() });
        await target(remove);
        await readable(remove);
        const isbn = within(
          article.querySelector<HTMLElement>('[data-publication-property="schema:isbn"] section[id$="-fact"]')!,
        );
        await target(isbn.getByRole('textbox', { name: m.correction_value() }));
        await target(isbn.getByRole('combobox', { name: m.correction_value_state() }));
        await userEvent.click(remove);
        await expect(canvas.queryByRole('textbox', { name: m.correction_value() })).toBeNull();

        await submit(canvasElement);
        expect(await canvas.findByRole('alert')).toHaveTextContent(m.catalogue_create_uncertain());
        expect(canvas.getByRole('textbox', { name: m.catalogue_create_label() })).toBeDisabled();
        for (const [name, value] of [
          [m.catalogue_create_label(), 'A distinct edition'],
          [m.catalogue_create_language(), 'en'],
          [m.correction_value(), '978-0-140-44430-8'],
        ] as const) {
          const control = canvas.getByRole('textbox', { name });
          await expect(control).toBeDisabled();
          await expect(control).toHaveValue(value);
        }
        const sealedIndependent = canvas.getByRole('checkbox', { name: m.publication_independent() });
        await expect(sealedIndependent).toBeChecked();
        await expect(sealedIndependent).toBeDisabled();
        await expect(canvas.getByRole('combobox', { name: m.publication_field() })).toBeDisabled();
        const sealedUrl = within(canvasElement.querySelector('[id$="-work-link"]') as HTMLElement).getByRole(
          'textbox',
          {
            name: m.correction_url(),
          },
        );
        await expect(sealedUrl).toBeDisabled();
        await expect(sealedUrl).toHaveValue('https://publisher.example/edition');
        const retry = canvas.getByRole('button', { name: m.catalogue_create_retry() });
        await target(retry);
        await readable(retry);
        await userEvent.click(retry);
        const open = await canvas.findByRole('link', { name: m.catalogue_create_open() });
        expect(open).toHaveAttribute('href', `/${getLocale()}/subjects/${publicationCreatedId}/a-distinct-edition`);
        await target(open);
        await readable(open);
        await expect(canvas.queryByRole('button', { name: m.publication_submit() })).toBeNull();
        await expect(canvas.queryByRole('button', { name: m.catalogue_create_retry() })).toBeNull();
      },
    );
  },
};
export const Saving: Story = {
  args: { scenario: 'saving' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('button', { name: m.catalogue_create_saving() })).toBeDisabled();
  },
};
export const CreatedReaderUnavailable: Story = {
  args: { scenario: 'reader-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByText(m.catalogue_create_reader_unavailable())).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
  },
};
export const CreatedReaderConcealed: Story = {
  args: { scenario: 'reader-concealed' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByText(m.catalogue_create_concealed())).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.catalogue_create_open() })).toBeNull();
  },
};

// Constructed supplied metadata for presentation coverage; these are not new native profiles or recordings.
function PublicationFamilyStory({ longNames = false, rtl = false }: { longNames?: boolean; rtl?: boolean }) {
  const locale = getLocale();
  const fixtures = useMemo(
    () =>
      Array.from({ length: 2 }, (_, index) => {
        const fixture = publicationFixture(index === 0 ? 'invalid' : 'ready', locale);
        if (longNames) {
          fixture.work.subject.labels[locale] =
            'The collected journeys through the extraordinarily long unbroken archive ' + '星の図書館'.repeat(18);
          fixture.release.types['bf:Instance']!.labels[locale] =
            'An independently identified illustrated publication with a complete supplied profile ' + '版'.repeat(45);
          fixture.release.properties['schema:isbn']!.labels[locale] =
            'The complete international standard book number for this particular publication ' + '識別'.repeat(24);
          fixture.release.properties['schema:url']!.labels[locale] =
            'The publisher’s complete citation and supporting source for this independent publication ' +
            '出典'.repeat(24);
        }
        return fixture;
      }),
    [locale, longNames],
  );
  return (
    <PatternStory path={`/catalogue/publication?work=${fixtures[0]!.work.subject.id}`} visitor="Signed In">
      <AppShell>
        <div dir={rtl ? 'rtl' : undefined} className="grid min-w-0 gap-8 lg:grid-cols-2">
          {fixtures.map((fixture, index) => (
            <PublicationEditor
              key={index}
              work={fixture.work.subject.id}
              locale={locale}
              session="signed-in"
              transport={{ ...fixture.transport, eligibility: async () => allowedCreateAuthority }}
              search={async () => []}
              onNavigate={() => {
                /* Review only the reader returned by this instance's actual fixture transport. */
              }}
            />
          ))}
        </div>
      </AppShell>
    </PatternStory>
  );
}

async function independentFamily(canvasElement: HTMLElement, longNames = false) {
  const canvas = within(canvasElement);
  const articles = canvas.getAllByRole('article');
  const first = articles[0]!;
  const second = articles[1]!;
  const names = [
    await within(first).findByRole('textbox', { name: m.catalogue_create_label() }),
    await within(second).findByRole('textbox', { name: m.catalogue_create_label() }),
  ];
  const local = within(first);
  const other = within(second);
  const ids = [...canvasElement.querySelectorAll('[id]')].map((element) => element.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const article of [first, second]) {
    for (const label of article.querySelectorAll<HTMLLabelElement>('label[for]')) {
      expect(article.contains(canvasElement.ownerDocument.getElementById(label.htmlFor))).toBe(true);
    }
  }
  await userEvent.type(names[1]!, 'Another independent draft');
  await userEvent.click(local.getByRole('button', { name: m.publication_review() }));
  expect(await local.findByRole('alert')).toHaveTextContent(m.catalogue_create_invalid());
  expect(other.queryByRole('alert')).toBeNull();
  expect(names[1]).toHaveValue('Another independent draft');
  // Use the original native-shaped creation flow; only this first editor is invalid at the transport boundary.
  await fill(first);
  await userEvent.click(local.getByRole('button', { name: m.publication_review() }));
  await local.findByRole('heading', { name: m.publication_review() });
  await userEvent.click(local.getByRole('button', { name: m.publication_submit() }));
  const corrections = await local.findAllByRole('alert');
  expect(corrections.some((alert) => alert.textContent?.includes(m.catalogue_create_invalid()))).toBe(true);
  for (const link of first.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
    const target = canvasElement.ownerDocument.getElementById(decodeURIComponent(link.hash.slice(1)))!;
    expect(first.contains(target)).toBe(true);
    expect(second.contains(target)).toBe(false);
    expect(target.tabIndex).toBeGreaterThanOrEqual(-1);
    await userEvent.click(link);
    expect(target).toHaveFocus();
  }
  expect(other.queryByRole('textbox', { name: m.correction_value() })).toBeNull();
  expect(names[1]).toHaveValue('Another independent draft');
  if (longNames) {
    for (const article of [first, second]) {
      const bounds = article.getBoundingClientRect();
      expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
      for (const heading of within(article).getAllByRole('heading')) {
        expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth + 1);
        const range = canvasElement.ownerDocument.createRange();
        range.selectNodeContents(heading);
        for (const line of range.getClientRects()) {
          expect(line.left).toBeGreaterThanOrEqual(bounds.left - 1);
          expect(line.right).toBeLessThanOrEqual(bounds.right + 1);
        }
      }
    }
  }
}

const familyEvidence = {
  docs: {
    description: {
      story:
        'UNRUN: two actual independent editors sharing the same supplied work, with local labels, validation, fact drafts and keyboard fragment targets. Constructed fixture metadata supports phone/desktop/RTL wrapping review; it supplies no native, SSR or visual proof.',
    },
  },
};
export const IndependentEditors: Story = {
  render: () => <PublicationFamilyStory />,
  parameters: familyEvidence,
  play: async ({ canvasElement }) => independentFamily(canvasElement),
};

export const IndependentEditorsRtl: Story = {
  render: () => <PublicationFamilyStory rtl />,
  parameters: familyEvidence,
  play: async ({ canvasElement }) => independentFamily(canvasElement),
};
export const LongSuppliedNames: Story = {
  render: () => <PublicationFamilyStory longNames />,
  parameters: familyEvidence,
  play: async ({ canvasElement }) => independentFamily(canvasElement, true),
};

export const LongSuppliedNamesRtl: Story = {
  render: () => <PublicationFamilyStory longNames rtl />,
  parameters: familyEvidence,
  play: async ({ canvasElement }) => independentFamily(canvasElement, true),
};

export const Refused: Story = {
  args: { authority: { state: 'refused', reason: 'permission' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.identity_intake_authority_refused_permission());
    await expect(await canvas.findByRole('link', { name: m.publication_back() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.publication_review() })).toBeDisabled();
  },
};
export const EligibilityUnavailable: Story = {
  args: { authority: { state: 'unknown', reason: 'dependency' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.identity_intake_authority_dependency());
    await userEvent.click(canvas.getByRole('button', { name: m.identity_intake_authority_retry() }));
    await expect(await canvas.findByRole('button', { name: m.publication_review() })).toBeDisabled();
  },
};
export const CorrectReviewedLink: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.publication_review() }));
    await expect(await canvas.findByRole('heading', { name: m.publication_review() })).toHaveFocus();
    const [work] = canvas.getAllByRole('button', { name: m.publication_edit() });
    if (!work) throw new Error('Missing work correction');
    work.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvasElement.querySelector('[id$="-work-link"]')).toHaveFocus();
    await expect(canvas.getByRole('textbox', { name: m.correction_value() })).toHaveValue('978-0-140-44430-8');
  },
};
