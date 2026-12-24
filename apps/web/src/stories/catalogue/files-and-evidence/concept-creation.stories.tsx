import { releaseDigest } from '@rezics/definitions';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { CharacterClassifications } from '../../../features/catalogue/character-profile-classification';
import { ConceptCreateSession } from '../../../features/catalogue/concept-create-session';
import { CatalogueCreatePage } from '../../../features/catalogue/create-subject-layout';
import type { CreatedReader } from '../../../features/catalogue/create-subject';
import { allowedCreateAuthority, identityBinding } from '../../../features/catalogue/identity-intake';
import { pageText } from '../../../features/pages/shared';
import { characterProfileFixture, characterProfileId } from '../../../kernel/fake/catalogue-character-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { useSession } from '../../../session/query';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const property = 'schema:keywords';
const id = '00000000-0000-4000-8000-00000000c402';

function MissingKeyword({ sameName = false }: { sameName?: boolean }) {
  const locale = getLocale();
  const { subject: reader } = useSession();
  const fixture = useMemo(() => {
    const fixture = characterProfileFixture('ready', locale);
    if (sameName) {
      const other = '00000000-0000-4000-8000-00000000c401';
      fixture.character.related[other] = { type: 'skos:Concept', labels: { en: 'Night' } };
      fixture.character.subject.statements[property] = [
        {
          ...structuredClone(fixture.character.subject.statements['schema:height']![0]!),
          id: '00000000-0000-4000-8000-00000000c403',
          property: { id: property, data_type: 'wikibase-item' },
          value: { type: 'value', content: other },
        },
      ];
    }
    return fixture;
  }, [locale, sameName]);
  const { release, character, props } = fixture;
  const read = useMemo(
    () => ({
      ok: true as const,
      release,
      public: character,
      source: null,
      actions: {
        subject: {
          state: 'available' as const,
          actions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }],
        },
        context: {
          state: 'available' as const,
          actions: [{ action: 'statement:propose', operations: ['subject.propose'] }],
        },
      },
    }),
    [fixture],
  );
  const [token, setToken] = useState<string>();
  const [returned, setReturned] = useState(false);
  const [created, setCreated] = useState<CreatedReader>({ state: 'unavailable' });
  if (!reader) return null;
  if (!token || returned)
    return (
      <div className="mx-auto w-full max-w-3xl space-y-5 py-5">
        <h1 className="text-2xl font-semibold">{pageText(character.subject.labels, locale).text}</h1>
        <h2 className="text-xl font-semibold">{m.character_traits({}, { locale })}</h2>
        <CharacterClassifications
          changedSetReview
          requireProfileAdvice
          properties={[property]}
          locale={locale}
          read={read}
          search={props.search}
          transport={props.facts(characterProfileId)}
          review={(field, session) => props.review(characterProfileId, field, session)}
          {...(token ? { handoffToken: token } : {})}
          openCreate={(href) => {
            setToken(new URL(href, location.origin).searchParams.get('classificationHandoff')!);
            setReturned(false);
          }}
          handoffReader={reader}
          handoffReaderLive={() => true}
        />
      </div>
    );
  return (
    <CatalogueCreatePage contextual locale={locale}>
      <ConceptCreateSession
        token={token}
        locale={locale}
        initial={{ ok: true, release, digest: releaseDigest(release) }}
        hostActions={{
          returnToDraft: (href) =>
            setReturned(new URL(href, location.origin).searchParams.get('classificationHandoff') === token),
          intake: async (input, generation) => ({
            binding: identityBinding(input, generation),
            viewer: { state: 'signed-in' },
            status: 'empty',
            results: [],
            actions: {
              createAuthority: allowedCreateAuthority,
              openExisting: false,
              continueWithResults: true,
              continueUnverified: false,
              retry: false,
            },
          }),
          transport: {
            eligibility: async () => allowedCreateAuthority,
            submit: async ({ item }) => {
              const label = pageText(item.labels, locale).text;
              const result: CreatedReader = {
                state: 'ready',
                href: '/' + locale + '/subjects/' + id,
                identity: { id, type: item.type, label },
              };
              setCreated(result);
              return { ok: true, id, reader: result };
            },
            read: async () => created,
          },
        }}
      />
    </CatalogueCreatePage>
  );
}
const meta = {
  title: 'Catalogue/Files and Evidence/Concept creation',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
export const MissingKeywordDraft: StoryObj<typeof meta> = {
  render: () => (
    <PatternStory path="/catalogue/character" visitor="Signed In">
      <AppShell>
        <MissingKeyword />
      </AppShell>
    </PatternStory>
  ),
};

export const SameNameKeyword: StoryObj<typeof meta> = {
  render: () => (
    <PatternStory path="/catalogue/character" visitor="Signed In">
      <AppShell>
        <MissingKeyword sameName />
      </AppShell>
    </PatternStory>
  ),
};
