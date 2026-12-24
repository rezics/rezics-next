import { useLayoutEffect, type ReactNode } from 'react';
import { prepareAudience, type AudienceFixture } from '../../kernel/fake/work-audience';
import { anime, animeEpisodes, animeSeasons, animeSpecial } from '../../kernel/fixtures/anime-showcase';
import { book, bookEditions } from '../../kernel/fixtures/book-showcase';
import { classicBook } from '../../kernel/fixtures/classic-books';
import { game, gameAddon, gameReleases, visualNovel } from '../../kernel/fixtures/game-showcase';

// Explicit public samples on individual works. An edition never inherits the work's state.
export const workAudienceFixtures = {
  classic: { [classicBook('dream-of-the-red-chamber').id]: ['book.reading', 'completed'] },
  book: {
    [book.id]: ['book.reading', 'in_progress', 'completed'],
    [bookEditions[2]!.id]: ['book.edition', 'planned'],
  },
  game: {
    [game.id]: ['game.playing', 'completed', 'in_progress'],
    [gameAddon.id]: ['game.addon', 'planned'],
    [gameReleases[0]!.id]: ['game.release', 'in_progress'],
    [visualNovel.id]: ['visual-novel.reading', 'completed'],
  },
  screen: {
    [anime.id]: ['anime.series', 'in_progress', 'completed'],
    [animeSpecial.id]: ['anime.film', 'completed'],
    [animeSeasons[0]!.id]: ['anime.season', 'planned'],
    [animeEpisodes[20]!.id]: ['anime.episode', 'completed'],
  },
  manga: {},
  music: {},
  software: {},
} satisfies Record<string, AudienceFixture>;

/** One visit shares the same private edges on the work, public profile and return. */
export function WorkAudienceProvider({ value, children }: { value: AudienceFixture | undefined; children: ReactNode }) {
  useLayoutEffect(() => value && prepareAudience(value), [value]);
  return children;
}
