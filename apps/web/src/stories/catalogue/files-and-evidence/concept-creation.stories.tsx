import { releaseDigest } from '@rezics/definitions';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { CharacterClassifications } from '../../../features/catalogue/character-profile-classification';
import {
  classificationMissingConceptTargets,
  createClassificationCreateHandoff,
  discardClassificationCreateHandoff,
  snapshotClassificationDrafts,
} from '../../../features/catalogue/classification-create-return';
import { ConceptCreateSession } from '../../../features/catalogue/concept-create-session';
import { CatalogueCreatePage } from '../../../features/catalogue/create-subject-layout';
import type { CreatedReader } from '../../../features/catalogue/create-subject';
import { allowedCreateAuthority, identityBinding } from '../../../features/catalogue/identity-intake';
import { factHolder, type FactDraft } from '../../../features/catalogue/subject-facts';
import { pageText } from '../../../features/pages/shared';
import { characterProfileFixture, characterProfileId } from '../../../kernel/fake/catalogue-character-profile';
import { getLocale } from '../../../paraglide/runtime.js';
import { useSession } from '../../../session/query';
import { AppShell } from '../../../shell/shell';
import { candidateContext } from '../../../subject/candidates';
import { PatternStory } from '../../page';

const property = 'schema:keywords';
const id = '00000000-0000-4000-8000-00000000c402';

function MissingKeyword() {
  const locale = getLocale();
  const { subject: reader } = useSession();
  const fixture = useMemo(() => characterProfileFixture('ready', locale), [locale]);
  const { release, character, props } = fixture;
  const read = useMemo(() => ({ ok: true as const, release, public: character, source: null }), [fixture]);
  const [token, setToken] = useState<string>();
  const [returned, setReturned] = useState(false);
  const [created, setCreated] = useState<CreatedReader>({ state: 'unavailable' });
  useEffect(() => {
    if (!reader) return;
    const draft: FactDraft = {
      holder: crypto.randomUUID(),
      property,
      source: null,
      baseline: null,
      included: true,
      statement: {
        property: { id: property },
        value: { type: 'value', content: '' },
        qualifiers: [],
        references: [],
        rank: 'normal',
      },
    };
    const handoff = createClassificationCreateHandoff({
      sourceId: characterProfileId,
      sourceType: character.subject.type,
      sourceLabel: pageText(character.subject.labels, locale).text,
      reader,
      context: candidateContext,
      releaseDigest: releaseDigest(release),
      returnPath: '/' + locale + '/catalogue/character',
      propertyId: property,
      propertyLabel: pageText(release.properties[property]!.labels, locale).text,
      holder: factHolder(draft),
      originalStatementId: null,
      targets: classificationMissingConceptTargets(release, property),
      drafts: snapshotClassificationDrafts([draft])!,
      reviewFingerprint: '',
    });
    if (!handoff) throw new Error('Missing classification draft');
    setToken(handoff.token);
    return () => discardClassificationCreateHandoff(handoff.token);
  }, [reader, read, locale]);
  if (!reader || !token) return null;
  if (returned)
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold">{pageText(character.subject.labels, locale).text}</h1>
        <CharacterClassifications
          changedSetReview
          requireProfileAdvice
          properties={[property]}
          locale={locale}
          read={read}
          search={props.search}
          transport={props.facts(characterProfileId)}
          review={(field, session) => props.review(characterProfileId, field, session)}
          handoffToken={token}
          handoffReader={reader}
          handoffReaderLive={() => true}
        />
      </main>
    );
  return (
    <CatalogueCreatePage locale={locale}>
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
    <PatternStory path="/catalogue/concept" visitor="Signed In">
      <AppShell>
        <MissingKeyword />
      </AppShell>
    </PatternStory>
  ),
};
