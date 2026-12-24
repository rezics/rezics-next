import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { pickText } from '@rezics/composition';
import { RelationEditor } from '../../../features/catalogue/relation-editor';
import { PeopleProfileEditor } from '../../../features/catalogue/people-profile-view';
import { claimCreditTargetReturn, type CreditTargetHandoff } from '../../../features/catalogue/credit-target-handoff';
import { peopleProfileFixture, peopleWorkId, peoplePersonId } from '../../../kernel/fake/catalogue-people-profile';
import { relationFixture } from '../../../kernel/fake/catalogue-relations';
import { albumFixture, artistId, roleId } from '../../../kernel/fake/catalogue-album-profile';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const reader = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10';
const live = () => true;

function MissingArtist() {
  const locale = getLocale();
  const { people, relations } = useMemo(() => {
    const people = peopleProfileFixture('ready', locale);
    const album = albumFixture('ready', locale).publicRead;
    album.subject.id = peopleWorkId;
    album.subject.labels = people.work.subject.labels;
    const credit = album.subject.statements['schema:contributor']![0]!;
    const alias = credit.qualifiers.find((part) => part.property.id === 'wdt:P1932')!;
    alias.value = { type: 'value', content: 'M. Sato' };
    album.related[artistId] = { type: 'schema:Person', labels: { en: 'Mira Sato' } };
    album.related[peoplePersonId] = { type: 'schema:Person', labels: { en: 'Mira Sato' } };
    album.related[roleId] = { type: 'skos:Concept', labels: { en: 'Composer' } };
    album.related['00000000-0000-4000-8000-00000000d190'] = { type: 'skos:Concept', labels: { en: 'Performer' } };
    return { people, relations: relationFixture('empty', locale, album) };
  }, [locale]);
  const [token, setToken] = useState<string>();
  const [returned, setReturned] = useState<CreditTargetHandoff>();
  return (
    <PatternStory visitor="Signed In" path="/subjects/lantern-songs/relation-edit">
      <AppShell>
        <article className="mx-auto w-full min-w-0 max-w-3xl space-y-4 p-4">
          {token ? (
            <PeopleProfileEditor
              work={peopleWorkId}
              locale={locale}
              session="signed-in"
              creditHandoffToken={token}
              handoffReader={reader}
              handoffReaderLive={live}
              transport={people.transport}
              propose={people.propose}
              review={people.review}
              onNavigate={(href) => {
                const result = new URL(href, location.origin);
                if (result.searchParams.get('creditHandoff') !== token || !result.pathname.endsWith('/relation-edit'))
                  throw new Error('Incorrect credit return');
                setReturned(claimCreditTargetReturn(token, peopleWorkId, reader));
                setToken(undefined);
              }}
            />
          ) : (
            <>
              <h1 className="font-serif text-2xl">Lantern Songs</h1>
              <RelationEditor
                id={peopleWorkId}
                embedded
                autoOpen
                initialProperty="schema:contributor"
                locale={locale}
                transport={relations.transport}
                handoffReader={reader}
                handoffReaderLive={live}
                {...(returned ? { creditTargetHandoff: returned } : {})}
                onCreditTargetHandoffConsumed={() => setReturned(undefined)}
                openCreditCreator={(href) =>
                  setToken(new URL(href, location.origin).searchParams.get('creditHandoff')!)
                }
                search={async (text) =>
                  Object.entries(relations.publicRead.related).flatMap(([id, item]) => {
                    const title = pickText(item.labels, locale).text;
                    return title.toLowerCase().includes(text.toLowerCase())
                      ? [{ id, title, types: item.type ? [item.type] : [], typeLabel: '', cover: null }]
                      : [];
                  })
                }
              />
            </>
          )}
        </article>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Albums/Missing artist',
  component: MissingArtist,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof MissingArtist>;
export default meta;
export const CreditDraft: StoryObj<typeof meta> = {};
