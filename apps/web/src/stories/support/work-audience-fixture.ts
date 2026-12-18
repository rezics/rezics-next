import type { WorkAudience } from '../../features/pages/work-audience';
import { mangaSubjects } from '../../kernel/fake/a-narrative-showcase';
import { musicSubjects } from '../../kernel/fake/music-showcase';
import { fieldnotes, fieldnotesCurrent } from '../../kernel/fake/software-showcase';
import { anime, animeEpisodes, animeSeasons, animeSpecial } from '../../kernel/fixtures/anime-showcase';
import { book, bookEditions, bookSeries } from '../../kernel/fixtures/book-showcase';
import { classicBook } from '../../kernel/fixtures/classic-books';
import { game, gameAddon, gameReleases, gameSeries, visualNovel } from '../../kernel/fixtures/game-showcase';

const currentPortraits = [
  { id: 'sel', initials: 'SL' },
  { id: 'mika', initials: 'MO' },
  { id: 'rowan', initials: 'RV' },
];
const intentPortraits = [
  { id: 'ren', initials: 'RT' },
  { id: 'juno', initials: 'JS' },
  { id: 'ezra', initials: 'EK' },
];

function audience(activity: WorkAudience['activity'], current: number, intent: number): WorkAudience {
  return {
    activity,
    current: { count: { value: current, relation: 'exact' }, portraits: currentPortraits },
    intent: { count: { value: intent, relation: 'exact' }, portraits: intentPortraits },
  };
}

/** Synthetic public results. Each visit supplies only its admitted Subjects, including on onward visits and Back. */
export const workAudienceFixtures = {
  classic: new Map([[classicBook('dream-of-the-red-chamber').id, audience('reading', 6225, 13247)]]),
  book: new Map([
    [book.id, audience('reading', 1438, 4094)],
    [bookSeries.id, audience('reading', 1892, 5084)],
    [bookEditions[2]!.id, audience('reading', 218, 742)],
  ]),
  game: new Map([
    [game.id, audience('playing', 12684, 38210)],
    [gameSeries.id, audience('playing', 15230, 41762)],
    [gameAddon.id, audience('playing', 861, 2314)],
    [gameReleases[0]!.id, audience('playing', 4218, 7942)],
    [gameReleases[3]!.id, audience('playing', 3014, 7196)],
    [gameReleases[1]!.id, audience('playing', 1829, 5247)],
    [visualNovel.id, audience('playing', 935, 2741)],
  ]),
  screen: new Map([
    [anime.id, audience('watching', 6420, 10251)],
    [animeSpecial.id, audience('watching', 2523, 8936)],
    [animeSeasons[0]!.id, audience('watching', 2814, 5460)],
    [animeEpisodes[20]!.id, audience('watching', 176, 315)],
  ]),
  manga: new Map([
    [mangaSubjects.series.id, audience('reading', 5372, 8924)],
    [mangaSubjects.volume.id, audience('reading', 1623, 3712)],
    [mangaSubjects.arc.id, audience('reading', 830, 2411)],
  ]),
  music: new Map([
    [musicSubjects.album.id, audience('listening', 3254, 6138)],
    [musicSubjects.edition.id, audience('listening', 917, 1590)],
    [musicSubjects.recording.id, audience('listening', 1826, 4093)],
  ]),
  software: new Map([
    [fieldnotes.id, audience('using', 8431, 3218)],
    [fieldnotesCurrent.id, audience('using', 4290, 1127)],
  ]),
};
