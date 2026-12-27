import { CharacterDirectory, type WorkCharacter } from '../../features/pages/character-directory/view';
import { getLocale } from '../../paraglide/runtime.js';
import source from './vndb/ever17-characters.json';

const descriptions: Record<string, string> = {
  c24: 'On a trip to the marine park, a university student suddenly has to think less about the holiday and more about finding the rest of the party. His practical side comes to the fore once he starts helping the people around him.',
  c23: 'The others meet a quiet boy who cannot explain how he got there. He is more comfortable drawing than answering their questions, and a notebook is one of the few belongings he recognizes.',
  c32: 'Sora understands the complicated routines that keep the underwater park going. She walks the group through what they can still use while the ordinary way out is closed.',
  c30: 'Tsugumi keeps apart from the rest of the visitors. She rarely explains where she has been or what she has been doing, even when the others could use her help.',
  c31: 'Sara brings a laptop and a habit of digging into technical puzzles. She makes a joke out of unfamiliar situations before deciding what to do about them.',
  c28: 'Yu works at the park and can usually supply a brisk answer when somebody is lost. Being familiar with the exhibits does not prepare her for everything the group finds after closing.',
  c27: 'Koko has a collection of games, a small companion and an easy way of attracting an audience. Her energy is a welcome interruption when the others have been waiting in one place for too long.',
  c103515:
    'Pipi accompanies Koko around the park. The little dog has a bell, a collar and a tendency to appear from the other end of a corridor at just the right moment.',
  c149389:
    'This small black-and-white pet travels with the group. The others notice his whiskers and tail even when they cannot get a clear look at him.',
  c103516: 'A researcher whose belongings and notes offer another way to piece together the story behind the park.',
  c88537:
    'A perspective whose place becomes clearer only after the story has passed through different accounts of the same events.',
  c25: 'The young man connects several details that initially look unrelated. Returning to the notebook gives his part in the story a different emphasis.',
  c26: 'This catalogue entry distinguishes another appearance of Takeshi from the one shown alongside the opening group.',
  c29: 'A similarly named attendant appears within a different set of events. Looking carefully at the names and their written forms separates the two records.',
  c149084:
    'A researcher connected to the earlier scientific work. His part is pieced together through the accounts in which he is mentioned.',
  c103518: 'A scientist whose connection to the other people at LeMU is disclosed late in the story.',
};

export const ever17CharacterCounts = [8, 10, 16] as const;

const recordings = source.map((rows) =>
  rows.map((row): WorkCharacter => ({
    key: row.id,
    id: row.id,
    name: row.name,
    original: row.original,
    originalLanguage: 'ja',
    role: row.role as WorkCharacter['role'],
    ...(row.identity ? { identity: row.identity } : {}),
    href: `https://vndb.org/${row.id}`,
    portrait: row.portrait ? null : false,
    ...(row.portrait ? { portraitRatio: row.portrait as NonNullable<WorkCharacter['portraitRatio']> } : {}),
    performances: row.facts.filter((fact) => fact.label === 'Voiced by').flatMap((fact) => fact.values),
    facts: row.facts.filter((fact) => fact.label !== 'Voiced by'),
    ...(rows.some((other) => other.id !== row.id && other.name === row.name)
      ? { hint: descriptions[row.id]!.replace(/[.]$/u, '') }
      : {}),
    description: { text: descriptions[row.id]!, lang: 'en' },
  })),
);

export function Ever17Characters({ locale = getLocale() }: { locale?: string }) {
  return (
    <CharacterDirectory
      characters={(level) => recordings[level]!}
      locale={locale}
      attribution={
        <p className="mx-auto max-w-[50rem] text-xs leading-5 text-muted-foreground" lang="en">
          Character metadata from{' '}
          <a className="underline" href="https://vndb.org/v17/chars#chars">
            VNDB
          </a>
          . Database licensed under{' '}
          <a className="underline" href="https://opendatacommons.org/licenses/odbl/1.0/">
            ODbL 1.0
          </a>
          . Individual entries under{' '}
          <a className="underline" href="https://opendatacommons.org/licenses/dbcl/1.0/">
            DbCL 1.0
          </a>
          . Descriptions are written for this demo. Portraits are omitted.
        </p>
      }
    />
  );
}
