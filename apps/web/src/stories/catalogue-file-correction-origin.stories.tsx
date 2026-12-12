import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { CatalogueFileReader } from '../features/catalogue/catalogue-file-reader/reader';
import { catalogueFileReaderVisit } from '../features/catalogue/catalogue-file-reader/model';
import {
  CatalogueFileProfilePage,
  type CatalogueFileTransport,
} from '../features/catalogue/catalogue-file-profile/view';
import { CatalogueFileProfileContextUnavailable } from '../features/catalogue/catalogue-file-profile/context-unavailable';
import {
  catalogueFileGlobalHref,
  parseCatalogueFileCorrectionOrigin,
  type ParsedCatalogueFileCorrectionOrigin,
} from '../features/catalogue/catalogue-file-profile/origin';
import type { CatalogueFileRead } from '../features/catalogue/catalogue-file-profile/read';
import { catalogueFile, catalogueFileProfileFixture } from '../kernel/fake/catalogue-file-profile';
import { animeSpecial } from '../kernel/fixtures/anime-showcase';
import { subjectHref } from '../subject/subject-href';
import { CandidateReaderBoundary } from '../subject/candidate-lifetime';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { AppShell } from '../shell/shell';
import { PageStory, PatternStory } from './page';

function PublicCorrection({
  state = 'entry',
}: {
  state?: 'entry' | 'restart' | 'unsupported' | 'related' | 'concealed' | 'unreleased';
}) {
  const locale = getLocale();
  const initialHref = `/${locale}/subjects/${catalogueFile}/episode-file`;
  const [href, setHref] = useState(initialHref);
  const [origin, setOrigin] = useState<ParsedCatalogueFileCorrectionOrigin>();
  const fixture = useMemo(
    () =>
      catalogueFileProfileFixture(
        state === 'concealed' ? 'concealed-episode' : state === 'unreleased' ? 'unreleased' : 'ready',
        locale,
      ),
    [locale, state],
  );
  const [read, setRead] = useState<Extract<CatalogueFileRead, { ok: true }>>();
  // Each public return gets a fresh supplied composition, just as the ordinary route loader does.
  useEffect(() => {
    let current = true;
    setRead(undefined);
    void fixture.read().then((value) => {
      if (current && value.ok) setRead(value);
    });
    return () => {
      current = false;
    };
  }, [fixture, href]);
  const transport = useMemo<CatalogueFileTransport>(() => {
    const unexpected = async (): Promise<never> => {
      throw new Error('This navigation story does not submit commands');
    };
    return {
      read: async (stream, cursor, detail, session) => {
        if (detail) await new Promise((resolve) => setTimeout(resolve, 350));
        return fixture.read(
          state === 'unreleased' ? undefined : (stream ?? 'forward:schema:encodesCreativeWork'),
          cursor,
          detail,
          session,
        );
      },
      facts: {
        read: async () =>
          read
            ? { ok: true, public: read.public, release: read.release, source: null }
            : { ok: false, reason: 'unavailable' },
        propose: unexpected,
      },
      relation: () => ({ read: unexpected, propose: unexpected, confirm: unexpected }),
      review: () => ({ read: async () => ({ ok: false, reason: 'denied' }), confirm: unexpected }),
    };
  }, [fixture, read, state]);
  const correction = state !== 'entry' || !!origin;
  const returnHref = origin?.kind === 'valid' ? origin.origin.returnHref : `${initialHref}#catalogue-file-reader`;
  return (
    <PatternStory
      path={`/subjects/${catalogueFile}/episode-file${state === 'entry' ? '' : '/file'}`}
      visitor="Signed In"
    >
      <AppShell>
        <div
          className={correction ? 'min-w-0' : 'mx-auto max-w-4xl p-4 sm:p-6'}
          onClick={(event) => {
            const anchor = (event.target as Element).closest('a');
            if (!anchor || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey) return;
            const url = new URL(anchor.href);
            if (url.pathname.endsWith('/file') && url.searchParams.has('origin')) {
              event.preventDefault();
              setOrigin(parseCatalogueFileCorrectionOrigin(url.searchParams.get('origin'), locale, catalogueFile));
            } else if (anchor.getAttribute('href') === returnHref) {
              event.preventDefault();
              setOrigin(undefined);
              setHref(returnHref);
            }
          }}
        >
          {state === 'unsupported' ? (
            <CatalogueFileProfileContextUnavailable
              locale={locale}
              returnHref={returnHref}
              globalHref={catalogueFileGlobalHref(catalogueFile, locale, catalogueFile, returnHref)}
            />
          ) : correction ? (
            <CandidateReaderBoundary
              observed={{ state: 'signed-in', subject: catalogueFile, csrfToken: 'story-observation' }}
              address={`${initialHref}/file`}
            >
              <CatalogueFileProfilePage
                id={catalogueFile}
                locale={locale}
                transport={transport}
                search={async () => []}
                returnSourceId={catalogueFile}
                returnHref={returnHref}
                origin={origin?.kind === 'valid' ? origin.origin : undefined}
                originInvalid={state === 'restart' || origin?.kind === 'invalid'}
              />
            </CandidateReaderBoundary>
          ) : read ? (
            <CatalogueFileReader
              key={href}
              visit={catalogueFileReaderVisit({
                public: read.public,
                locale,
                release: read.release,
                digest: read.digest,
                allowCorrection: true,
              })}
              currentHref={href}
            />
          ) : (
            <p role="status">{m.candidate_loading()}</p>
          )}
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Sources/File Public Correction Origin',
  id: 'pages-subjects-file-public-correction-origin',
  component: PublicCorrection,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1440: { name: 'Desktop 1440', styles: { width: '1440px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component:
          'The actual public correction entry and installed receiver, with bounded supplied reads. Native and browser acceptance remain separate.',
      },
    },
  },
} satisfies Meta<typeof PublicCorrection>;
export default meta;
type Story = StoryObj<typeof meta>;
const correctAndReturn: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const inspect = await canvas.findAllByRole('button', { name: m.catalogue_file_inspect_assertion() });
  await userEvent.click(inspect[0]!);
  await userEvent.click(
    canvasElement.querySelector<HTMLAnchorElement>('[data-slot="catalogue-file-reader-correction"] a')!,
  );
  const edit = await canvas.findByText(m.release_fidelity_current_edit(), { selector: 'summary' });
  await expect(edit.closest('details')).toHaveAttribute('open');
  await userEvent.click(await canvas.findByRole('link', { name: m.catalogue_file_reader_return() }));
  await expect(await canvas.findByRole('region', { name: m.catalogue_file_inspection_title() })).toBeVisible();
};
export const PublicEntry: Story = { globals: { locale: 'en' } };
export const CurrentScalarReturn: Story = {
  globals: { locale: 'zh-Hant' },
  play: correctAndReturn,
};
export const Restart: Story = {
  args: { state: 'restart' },
  globals: { locale: 'zh-Hans' },
};
export const UnsupportedAndGlobal: Story = {
  args: { state: 'unsupported' },
  globals: { locale: 'ja' },
};
export const KoreanEntry: Story = { globals: { locale: 'ko' } };
export const GermanReturn: Story = {
  globals: { locale: 'de' },
  play: correctAndReturn,
};
export const FrenchRestart: Story = {
  args: { state: 'restart' },
  globals: { locale: 'fr' },
};
export const SpanishUnsupported: Story = {
  args: { state: 'unsupported' },
  globals: { locale: 'es' },
};

export const RelatedEpisodeWindow: Story = {
  args: { state: 'related' },
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const buttons = await canvas.findAllByRole('button', { name: m.release_fidelity_select_detail() });
    await expect(buttons).toHaveLength(2);
    const second = buttons[1]!;
    second.focus();
    await userEvent.keyboard('{Enter}');
    const related = canvasElement.querySelector('[data-slot="catalogue-file-related"]')!;
    await expect(related).toHaveAttribute('aria-busy', 'true');
    await expect(buttons[0]).toBeVisible();
    await waitFor(() => expect(second).toHaveAttribute('aria-expanded', 'true'));
    await expect(buttons[0]).toHaveAttribute('aria-expanded', 'false');
    await expect(related.querySelectorAll('[data-slot="catalogue-file-detail"]')).toHaveLength(1);
    await expect(second).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(related.querySelector('[data-slot="catalogue-file-detail"]')).toBeNull();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
export const ConcealedEpisode: Story = {
  args: { state: 'concealed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByText(m.catalogue_file_episode_concealed());
    const related = canvasElement.querySelector('[data-slot="catalogue-file-related"] ul')!;
    await expect(related.querySelector('button,a')).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="catalogue-file-technical"]')).toBeVisible();
  },
};
export const Unreleased: Story = {
  args: { state: 'unreleased' },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.catalogue_file_unreleased())).toBeVisible();
    await expect(
      canvasElement.querySelector('[data-slot="specialist-task"],[data-slot="catalogue-file-related"]'),
    ).toBeNull();
  },
};
export const SignedOutRoute: Story = {
  globals: { locale: 'en' },
  render: () => <PageStory visitor="Signed Out" path={`${subjectHref(animeSpecial, getLocale()).href}/file`} />,
  play: async ({ canvasElement }) => {
    const heading = await within(canvasElement).findByRole('heading', { name: m.catalogue_file_title(), level: 1 });
    const link = await within(heading.closest('section')!).findByRole('link', { name: m.account_sign_in() });
    await expect(new URL(link.getAttribute('href')!, 'https://example.test').searchParams.get('return_to')).toContain(
      `${subjectHref(animeSpecial, getLocale()).href}/file`,
    );
    await expect(canvasElement.querySelector('[data-slot="catalogue-file-profile"]')).toBeNull();
  },
};
