import type { SubjectRead } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { RelationEditor } from '../../../features/catalogue/relation-editor';
import { RelatedWorkCreate } from '../../../features/catalogue/related-work-handoff-view';
import { claimRelatedWorkReturn, type RelatedWorkHandoff } from '../../../features/catalogue/related-work-handoff';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { relationFixture } from '../../../kernel/fake/catalogue-relations';
import definitions from '../../../kernel/recorded/definitions-release.json';
import recorded from '../../../kernel/recorded/subject.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { subjectViewHref } from '../../../subject/subject-href';
import { PatternStory } from '../../page';
import { catalogueIntakeFixture } from '../changes-and-corrections/catalogue-create-fixture';

const source = { id: '01939240-28a1-7c61-870c-f64ca28d03f2', label: 'North Quay · Winter colours' };
const live = () => true;
const existingChapter = {
  id: '01939240-28a1-7c61-870c-f64ca28d03f3',
  title: 'The River Crossing',
  types: ['schema:Chapter'],
  cover: null,
};

const examples = {
  variant: { property: 'rezics:variantOf', title: source.label, type: 'rezics:CreativeAsset' },
  scene: { property: 'rezics:scene', title: 'The Last Crossing', type: 'schema:Movie' },
  chapter: { property: 'rezics:chapter', title: 'The Night Train · Illustrated edition', type: 'bf:Instance' },
  track: { property: 'schema:track', title: 'Harbour sessions', type: 'schema:MusicAlbum' },
  bundle: { property: 'rezics:includedWork', title: 'Harbour lights · Complete collection', type: 'rezics:GameBundle' },
} as const;

function MissingWorkExample({
  refused = false,
  part,
  onPropose,
}: {
  refused?: boolean;
  part?: keyof typeof examples;
  onPropose?: () => void;
}) {
  const { property, title, type } = examples[part ?? 'variant'];
  const locale = getLocale();
  const { creation, relations } = useMemo(() => {
    const read = structuredClone(recorded) as unknown as SubjectRead;
    Object.assign(read.subject, {
      id: source.id,
      type,
      release: definitions.digest,
      labels: { en: title },
      statements: {},
    });
    read.related = {};
    const relations = relationFixture('empty', locale, read);
    relations.setActions(['subject.propose']);
    if (onPropose) {
      const propose = relations.transport.propose;
      relations.transport.propose = (input) => {
        onPropose();
        return propose(input);
      };
    }
    return { creation: catalogueIntakeFixture('ready', locale, false, refused ? 'gate' : undefined), relations };
  }, [locale, refused, type, title, onPropose]);
  const [token, setToken] = useState<string>();
  const [returned, setReturned] = useState<RelatedWorkHandoff>();
  const path = subjectViewHref({ id: source.id, label: title }, locale, 'relation-edit');
  return (
    <PatternStory
      key={token ?? source.id}
      visitor="Signed In"
      path={token ? '/catalogue/new?relatedWorkHandoff=' + token : path}
    >
      <AppShell>
        {token ? (
          <RelatedWorkCreate
            locale={locale}
            session="signed-in"
            transport={creation.transport}
            identityIntake={creation.identityIntake}
            token={token}
            reader={catalogueContributor}
            readerLive={live}
            onNavigate={(href) => {
              const target = new URL(href, location.origin);
              if (target.pathname !== path || target.searchParams.get('relatedWorkHandoff') !== token)
                throw new Error('Unexpected related work destination');
              setReturned(claimRelatedWorkReturn(token, source.id, catalogueContributor));
              setToken(undefined);
            }}
          />
        ) : (
          <article className="mx-auto w-full min-w-0 max-w-3xl space-y-4 p-4">
            <h1 className="font-serif text-2xl">{title}</h1>
            <RelationEditor
              id={source.id}
              embedded
              autoOpen
              locale={locale}
              initialProperty={property}
              propertyIds={part ? [property] : undefined}
              transport={relations.transport}
              search={async (query) =>
                part === 'chapter' && existingChapter.title.toLowerCase().includes(query.toLowerCase())
                  ? [
                      {
                        ...existingChapter,
                        typeLabel: pickText(definitions.release.types['schema:Chapter'].labels, locale).text,
                      },
                    ]
                  : []
              }
              handoffReader={catalogueContributor}
              handoffReaderLive={live}
              {...(returned ? { relatedWorkHandoff: returned } : {})}
              onRelatedWorkHandoffConsumed={() => setReturned(undefined)}
              openCreator={(href) => {
                const target = new URL(href, location.origin);
                const next = target.searchParams.get('relatedWorkHandoff');
                if (!next || !target.pathname.endsWith('/catalogue/new'))
                  throw new Error('Unexpected creation destination');
                setToken(next);
              }}
            />
          </article>
        )}
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Work Relationships/Missing related work',
  id: 'catalogue-missing-related-work',
  component: MissingWorkExample,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof MissingWorkExample>;
export default meta;
export const Variant: StoryObj<typeof meta> = {};

export const PrintChapter: StoryObj<typeof meta> = { args: { part: 'chapter' } };
export const AlbumTrack: StoryObj<typeof meta> = { args: { part: 'track' } };

const reference = 'https://example.org/folio/17';
const title = 'North Quay';

async function startVariant(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  await userEvent.type(await page.findByRole('textbox', { name: m.relation_citation() }), reference);
  await userEvent.click(page.getByRole('button', { name: m.relation_add_citation() }));
  await userEvent.click(page.getByRole('button', { name: m.relation_create_related_work() }));
  return page;
}

async function createAndReturn(
  page: ReturnType<typeof within>,
  identity: 'rezics:CreativeAsset' | 'rezics:Scene' | 'schema:Chapter' | 'schema:MusicComposition',
) {
  const type = pickText(definitions.release.types[identity].labels, getLocale()).text;
  await userEvent.click(await page.findByRole('button', { name: type }));
  await userEvent.type(await page.findByRole('textbox', { name: m.catalogue_create_label() }), title);
  await userEvent.type(page.getByRole('textbox', { name: m.catalogue_create_language() }), 'en');
  if (identity === 'rezics:CreativeAsset')
    await userEvent.type(
      page.getByRole('textbox', { name: m.catalogue_create_description() }),
      'Ink illustration for the winter edition',
    );
  await userEvent.click(page.getByRole('button', { name: m.identity_intake_search() }));
  await userEvent.click(await page.findByRole('button', { name: m.identity_intake_continue() }));
  await userEvent.click(page.getByRole('button', { name: m.rw_catalogue_review() }));
  const review = await page.findByRole('region', { name: m.catalogue_create_review_title() });
  await expect(review).toHaveTextContent(title);
  await userEvent.click(page.getByRole('button', { name: m.catalogue_create_submit() }));
  const back = await page.findByRole('button', { name: m.related_work_return_to_draft() });
  back.focus();
  await userEvent.keyboard('{Enter}');
  const choose = await page.findByRole('button', { name: m.relation_use_created_work() });
  await waitFor(() => expect(choose).toHaveFocus());
  const chapter = identity === 'schema:Chapter';
  const preview = page.getByRole('button', { name: chapter ? m.chapter_preview() : m.relation_propose() });
  await expect(preview).toBeDisabled();
  await userEvent.keyboard('{Enter}');
  preview.focus();
  await userEvent.keyboard('{Enter}');
  const question = await page.findByRole('group', {
    name: m.candidate_confirm_title({ action: chapter ? m.correction_submit() : m.relation_propose() }),
  });
  await expect(within(question).getByRole('link', { name: title })).toBeVisible();
  return question;
}

async function submitProposal(page: ReturnType<typeof within>, question: HTMLElement, action = m.relation_propose()) {
  await userEvent.click(within(question).getByRole('button', { name: action }));
  await expect(await page.findByText(m.relation_proposed())).toBeVisible();
  await expect(page.queryByRole('button', { name: m.candidate_accept() })).toBeNull();
}

export const CreateAndReturn: StoryObj<typeof meta> = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const page = await startVariant(canvasElement);
    const question = await createAndReturn(page, 'rezics:CreativeAsset');
    await expect(question).toHaveTextContent(source.label);
    await expect(within(question).getByRole('link', { name: reference })).toBeVisible();
    await submitProposal(page, question);
  },
};

function addPart(part: 'chapter' | 'track'): StoryObj<typeof meta> {
  return {
    args: { part },
    tags: ['interaction'],
    play: async ({ canvasElement }) => {
      const page = within(canvasElement);
      const chapter = part === 'chapter';
      await userEvent.type(await page.findByRole('textbox', { name: m.catalogue_part_position() }), '2');
      await userEvent.click(
        page.getByRole('checkbox', {
          name: chapter ? m.catalogue_part_cite_contents() : m.catalogue_part_cite_tracks(),
        }),
      );
      await userEvent.click(page.getByRole('button', { name: m.catalogue_part_create() }));
      const question = await createAndReturn(page, chapter ? 'schema:Chapter' : 'schema:MusicComposition');
      await expect(question).toHaveTextContent('2');
      await expect(question).toHaveTextContent(chapter ? m.subject_contents() : m.music_release_occurrences());
      await expect(
        within(question).getByRole('link', {
          name: chapter ? 'The Night Train · Illustrated edition' : 'Harbour sessions',
        }),
      ).toBeVisible();
      await submitProposal(page, question, chapter ? m.correction_submit() : m.relation_propose());
    },
  };
}

export const ChoosePrintChapter: StoryObj<typeof meta> = {
  args: { part: 'chapter', onPropose: fn() },
  tags: ['interaction'],
  play: async ({ canvasElement, args }) => {
    const page = within(canvasElement);
    const preview = await page.findByRole('button', { name: m.chapter_preview() });
    await expect(preview).toBeDisabled();
    await expect(preview).toHaveAccessibleDescription(m.chapter_find_or_create());
    const label = pickText(definitions.release.properties['rezics:chapter'].labels, getLocale()).text;
    const picker = page.getByRole('combobox', { name: label });
    await userEvent.type(picker, 'River');
    const option = await page.findByRole('option', { name: /The River Crossing/ });
    await userEvent.click(option);
    const position = page.getByRole('textbox', { name: m.catalogue_part_position() });
    await userEvent.type(position, '3');
    await expect(preview).toHaveAccessibleDescription(m.chapter_cite());
    await expect(preview).toBeDisabled();
    await userEvent.click(page.getByRole('button', { name: m.chapter_view_relations() }));
    const comparison = await page.findByRole('region', { name: m.chapter_relations() });
    await expect(comparison).toHaveTextContent(existingChapter.title);
    await userEvent.click(within(comparison).getByRole('button', { name: m.rw_relations_back_draft() }));
    await userEvent.click(page.getByText(m.relation_citation(), { selector: 'summary' }));
    const citation = page.getByRole('textbox', { name: m.relation_citation() });
    await userEvent.type(citation, reference);
    await expect(preview).toHaveAccessibleDescription(m.chapter_attach_url({ action: m.relation_add_citation() }));
    await expect(preview).toBeDisabled();
    await userEvent.clear(citation);
    await userEvent.click(page.getByRole('checkbox', { name: m.catalogue_part_cite_contents() }));
    const locator = page.getByRole('textbox', { name: m.work_parts_locator() });
    await userEvent.clear(locator);
    await expect(preview).toHaveAccessibleDescription(m.chapter_complete_locator());
    await expect(preview).toBeDisabled();
    await userEvent.type(locator, 'p. vi');
    await expect(preview).toBeEnabled();
    await userEvent.click(preview);
    const question = await page.findByRole('group', {
      name: m.candidate_confirm_title({ action: m.correction_submit() }),
    });
    await expect(within(question).getByRole('link', { name: existingChapter.title })).toBeVisible();
    await expect(question).toHaveTextContent('p. vi');
    await userEvent.click(within(question).getByRole('button', { name: m.candidate_cancel() }));
    await expect(position).toHaveValue('3');
    await expect(picker).toHaveValue(existingChapter.title);
    await expect(preview).toBeEnabled();
    await expect(args.onPropose).not.toHaveBeenCalled();
  },
};

export const AddPrintChapter = addPart('chapter');
export const AddTrackWithoutAudio = addPart('track');

export const Bundle: StoryObj<typeof meta> = { args: { part: 'bundle' } };
export const Scene: StoryObj<typeof meta> = { args: { part: 'scene' } };
export const AddSceneWithoutVideo: StoryObj<typeof meta> = {
  args: { part: 'scene' },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.type(await page.findByRole('textbox', { name: m.catalogue_part_position() }), '7');
    await userEvent.click(page.getByRole('checkbox', { name: m.work_parts_cite() }));
    const locator = page.getByRole('textbox', { name: m.work_parts_locator() });
    await userEvent.clear(locator);
    await userEvent.type(locator, 'Festival cut · 28:15');
    await userEvent.click(page.getByRole('button', { name: m.catalogue_part_create() }));
    const question = await createAndReturn(page, 'rezics:Scene');
    await expect(question).toHaveTextContent('Festival cut · 28:15');
    await submitProposal(page, question);
  },
};

export const RefusedCreation: StoryObj<typeof meta> = {
  args: { refused: true },
  play: async ({ canvasElement }) => {
    const page = await startVariant(canvasElement);
    const refusal = await page.findByText(m.identity_intake_authority_refused_gate());
    await userEvent.click(page.getByRole('button', { name: m.identity_intake_authority_retry() }));
    await waitFor(() => expect(refusal).toBeVisible());
    await expect(page.queryByRole('button', { name: m.catalogue_create_submit() })).toBeNull();
    await userEvent.click(page.getByRole('button', { name: m.related_work_cancel() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: m.related_work_cancel() }));
    await expect(await page.findByRole('link', { name: reference })).toBeVisible();
    await expect(page.getByRole('button', { name: m.relation_propose() })).toBeDisabled();
  },
};
