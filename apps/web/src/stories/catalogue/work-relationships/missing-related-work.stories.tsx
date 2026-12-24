import type { SubjectRead } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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

function MissingWorkExample({ refused = false }: { refused?: boolean }) {
  const locale = getLocale();
  const { creation, relations } = useMemo(() => {
    const read = structuredClone(recorded) as unknown as SubjectRead;
    Object.assign(read.subject, {
      id: source.id,
      type: 'rezics:CreativeAsset',
      release: definitions.digest,
      labels: { en: source.label },
      statements: {},
    });
    read.related = {};
    const relations = relationFixture('empty', locale, read);
    relations.setActions(['subject.propose']);
    return { creation: catalogueIntakeFixture('ready', locale, false, refused ? 'gate' : undefined), relations };
  }, [locale, refused]);
  const [token, setToken] = useState<string>();
  const [returned, setReturned] = useState<RelatedWorkHandoff>();
  const path = subjectViewHref(source, locale, 'relation-edit');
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
            <h1 className="font-serif text-2xl">{source.label}</h1>
            <RelationEditor
              id={source.id}
              embedded
              autoOpen
              locale={locale}
              initialProperty="rezics:variantOf"
              transport={relations.transport}
              search={async () => []}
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

const reference = 'https://example.org/folio/17';
const title = 'North Quay';

async function startVariant(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  await userEvent.type(await page.findByRole('textbox', { name: m.relation_citation() }), reference);
  await userEvent.click(page.getByRole('button', { name: m.relation_add_citation() }));
  await userEvent.click(page.getByRole('button', { name: m.relation_create_related_work() }));
  return page;
}

export const CreateAndReturn: StoryObj<typeof meta> = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const page = await startVariant(canvasElement);
    const type = pickText(definitions.release.types['rezics:CreativeAsset'].labels, getLocale()).text;
    await userEvent.click(await page.findByRole('button', { name: type }));
    await userEvent.type(await page.findByRole('textbox', { name: m.catalogue_create_label() }), title);
    await userEvent.type(page.getByRole('textbox', { name: m.catalogue_create_language() }), 'en');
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
    await expect(page.getByRole('button', { name: m.relation_propose() })).toBeDisabled();
    await userEvent.keyboard('{Enter}');
    const propose = page.getByRole('button', { name: m.relation_propose() });
    propose.focus();
    await userEvent.keyboard('{Enter}');
    const question = await page.findByRole('group', {
      name: m.candidate_confirm_title({ action: m.relation_propose() }),
    });
    await expect(question).toHaveTextContent(source.label);
    await expect(within(question).getByRole('link', { name: title })).toBeVisible();
    await expect(within(question).getByRole('link', { name: reference })).toBeVisible();
    await userEvent.click(within(question).getByRole('button', { name: m.relation_propose() }));
    await expect(await page.findByText(m.relation_proposed())).toBeVisible();
    await expect(page.queryByRole('button', { name: m.candidate_accept() })).toBeNull();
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
