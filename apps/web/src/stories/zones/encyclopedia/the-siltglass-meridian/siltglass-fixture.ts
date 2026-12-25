import type { ZonePageResponse } from '../../../../zones/appearance';
import type { CompositionDocument, CompositionNode, ZoneConfiguration } from '@rezics/composition';

export const archiveName = 'Siltglass Archive';
export const seriesTitle = 'The Siltglass Meridian';
export const seriesSummary =
  'When a low tide vanishes from every clock on the coast, a surveyor follows the missing hour through a chain of flooded signal stations.';

export const archivePath = '/zones/0193e826-9f20-7000-8000-000000000001';
export const seriesPath = '/subjects/0193e826-9f20-7000-8000-000000000002/the-siltglass-meridian';
export const readingPath = `${archivePath}/reading-order`;
export const timelinePath = `${archivePath}/timeline`;
export const editingPath = `${archivePath}/editing-guide`;
export const workshopPath = `${archivePath}/wiki-workshop`;
export const cataloguePath = `${archivePath}/catalogue`;
export const directoryTitle = 'Wiki directory';
export const directorySummary = 'Browse the books, people, places and events of the trilogy.';
export const characterSummary =
  'The Coast Survey measures the tides. The Tidemark Assembly hears disputes about the readings. Look up a first appearance or find a character by name or organization.';

export const categories = {
  works: { title: 'Works', summary: 'Novels, companion texts, and editions' },
  characters: { title: 'Characters', summary: 'Surveyors, delegates, and their affiliations' },
  world: { title: 'World', summary: 'Places, organizations, and lore of the coast' },
} as const;

export type Category = keyof typeof categories;
export const categoryIds = Object.keys(categories) as Category[];

export const groups = {
  'main-trilogy': {
    category: 'works',
    title: 'Main trilogy',
    summary: 'The three novels in recommended reading order.',
  },
  companions: {
    category: 'works',
    title: 'Companion texts',
    summary: 'Supplementary reading from the archives and logbooks of the coast.',
  },
  'coast-survey': {
    category: 'characters',
    title: 'Coast Survey',
    summary: 'The observers who time the tides and keep the signal stations running.',
    faction: 'coast-survey-faction',
  },
  'tidemark-assembly': {
    category: 'characters',
    title: 'Tidemark Assembly',
    summary: 'Harbour delegates and clerks who examine disputed readings.',
    faction: 'tidemark-assembly-faction',
  },
  places: {
    category: 'world',
    title: 'Places',
    summary: 'Signal stations, working harbours, and the channels between them.',
  },
  factions: {
    category: 'world',
    title: 'Organizations',
    summary: 'The institutions that measure coastal time and decide how it is used.',
  },
  lore: {
    category: 'world',
    title: 'Lore',
    summary: 'The instruments and phenomena behind the coast’s missing hour.',
  },
} as const satisfies Record<string, { category: Category; title: string; summary: string; faction?: string }>;

export type Group = keyof typeof groups;
type CharacterGroup = keyof {
  [Id in Group as (typeof groups)[Id]['category'] extends 'characters' ? Id : never]: true;
};
export const groupIds = Object.keys(groups) as Group[];

export function groupsIn(category: Category) {
  return groupIds.filter((id) => groups[id].category === category);
}

export function categoryPath(category: Category) {
  return `${cataloguePath}/${category}`;
}

export function groupPath(group: Group) {
  return `${categoryPath(groups[group].category)}/${group}`;
}

export function entryPath(id: string) {
  return `/knowledge/documents/${id}`;
}

type Fact = { label: string } & ({ value: string } | { entry: string });
type Edition = { label: string; format: 'print' | 'digital' };

type Passage = {
  id: string;
  location: string;
  edition: Edition;
  excerpt: string;
  references: readonly string[];
};

const paperback = { label: 'First paperback', format: 'print' } as const;
const supplement = { label: 'Digital supplement', format: 'digital' } as const;
const ebook = { label: 'E-book', format: 'digital' } as const;

export type ArchiveEntry = {
  id: string;
  title: string;
  summary: string;
  sections: readonly { title: string; text: string }[];
  facts?: readonly Fact[];
  publication?: {
    year: number;
    editions: readonly Edition[];
    passages: readonly Passage[];
  };
} & (
  | { kind: 'Character'; group?: CharacterGroup; indexName: string; firstAppearance: string }
  | { kind: 'Volume 1' | 'Volume 2' | 'Volume 3' | 'Companion' | 'Place' | 'Organization' | 'Lore'; group: Group }
);

export type CharacterEntry = Extract<ArchiveEntry, { kind: 'Character' }>;

export const entries: readonly ArchiveEntry[] = [
  {
    id: 'the-hour-below',
    group: 'main-trilogy',
    kind: 'Volume 1',
    title: 'The Hour Below',
    summary: 'A surveyor at North Sill records a low tide that the harbour clocks insist never happened.',
    sections: [
      {
        title: 'Synopsis',
        text: 'Iona Venn has one night to reconcile a tide sheet with the station clock. When her deputy finds the same gap in a glass record kept miles away, she takes a sounding boat out beyond the last survey stake.',
      },
    ],
    publication: {
      year: 2024,
      editions: [paperback, ebook, { label: 'Annotated field edition', format: 'print' }],
      passages: [
        {
          id: 'brass-gauge',
          edition: paperback,
          location: 'Chapter 1 · The brass gauge',
          excerpt:
            'The Coast Survey had set the first gauge at North Sill in the year 62. Iona could still feel the date beneath her thumb, punched into the brass one dot at a time.',
          references: ['first-coast-survey', 'north-sill', 'coast-survey-faction', 'iona-venn'],
        },
        {
          id: 'last-stake',
          edition: paperback,
          location: 'Chapter 4 · The last stake',
          excerpt:
            'The clock said flood. Iona walked dry-footed to the last stake, turned and waved. Pell held up the siltglass. Her shadow stayed on it long after she came in.',
          references: ['north-sill-unmarked-hour', 'iona-venn', 'pell-adair', 'siltglass', 'the-unmarked-hour'],
        },
      ],
    },
  },
  {
    id: 'a-chart-for-the-drift',
    group: 'main-trilogy',
    kind: 'Volume 2',
    title: 'A Chart for the Drift',
    summary: 'The inquiry moves to Brinecross, where each harbour has kept a different record of the same night.',
    sections: [
      {
        title: 'Synopsis',
        text: 'A winter hearing brings pilots, station keepers, and glassmakers to Brinecross. Iona must draw a chart that all three can use before the next spring tide reaches their quays.',
      },
    ],
    publication: {
      year: 2025,
      editions: [paperback, ebook],
      passages: [
        {
          id: 'two-quays',
          edition: paperback,
          location: 'Chapter 2 · Two quays',
          excerpt:
            'Sera Orr read the accord of 84 aloud. Each harbour owed the Tidemark Assembly a copy. The original stayed where the watch had been set, which in Brinecross meant naming the quay.',
          references: ['brinecross-accord', 'brinecross', 'tidemark-assembly-faction', 'sera-orr'],
        },
        {
          id: 'one-clock',
          edition: paperback,
          location: 'Chapter 7 · One clock',
          excerpt:
            'Dain Aster laid the ferry logs beside Iona’s sealed sheet. “Two crews,” he told Sera, “but one clock. They both took the hour from the notice on the outer quay.”',
          references: ['winter-hearing', 'dain-aster', 'sera-orr', 'iona-venn', 'north-sill-unmarked-hour'],
        },
      ],
    },
  },
  {
    id: 'the-last-true-sounding',
    group: 'main-trilogy',
    kind: 'Volume 3',
    title: 'The Last True Sounding',
    summary: 'On the first public resurvey, the crew descends to the benchmark beneath the old coast road.',
    sections: [
      {
        title: 'Synopsis',
        text: 'The coastal stations agree to keep their clocks open for one tide. Iona and the harbour pilots follow the original datum south, where the road they need is still under water.',
      },
    ],
    publication: {
      year: 2026,
      editions: [paperback, ebook],
      passages: [
        {
          id: 'pin-hole',
          edition: paperback,
          location: 'Chapter 6 · The pin hole',
          excerpt:
            'Nella Voss pushed the spare pin into the milestone. At Iona’s signal every boat along the drowned road lowered a line. At North Sill the keeper raised his lamp and the crews called out their depths.',
          references: ['open-sounding', 'nella-voss', 'iona-venn', 'old-coast-road', 'north-sill'],
        },
      ],
    },
  },
  {
    id: 'salt-ledger',
    group: 'companions',
    kind: 'Companion',
    title: 'Salt Ledger',
    summary: 'Harbour testimony, station letters, and corrections to the first chart of the missing hour.',
    sections: [
      {
        title: 'Contents',
        text: 'Seven short records revisit the trilogy from the viewpoints of ferry crews and glassworkers. The collection assumes that the reader has finished The Last True Sounding.',
      },
    ],
    publication: {
      year: 2026,
      editions: [supplement],
      passages: [
        {
          id: 'paired-watch',
          edition: supplement,
          location: 'Record 5 · The paired watch',
          excerpt:
            'From the Coast Survey training rota, in Iona Venn’s hand. “Give each apprentice a clean sheet. Keep Pell Adair’s lamp log folded until both have signed.”',
          references: ['iona-venn', 'pell-adair', 'coast-survey-faction'],
        },
      ],
    },
  },
  {
    id: 'iona-venn',
    group: 'coast-survey',
    kind: 'Character',
    title: 'Iona Venn',
    indexName: 'Venn, Iona',
    firstAppearance: 'the-hour-below',
    summary: 'The North Sill tide surveyor who made the first surviving record of the missing hour.',
    facts: [
      { label: 'Role', value: 'Tide surveyor' },
      { label: 'Station', entry: 'north-sill' },
    ],
    sections: [
      {
        title: 'Life at North Sill',
        text: 'Iona began as an apprentice to the harbour’s clockmaker. At North Sill she checks every clock reading against the wet line on a brass gauge and the shadow cast by the station lamp. Her tide sheets leave a blank beside any measurement that another observer could not repeat.',
      },
      {
        title: 'The missing hour',
        text: 'During the spring tide of SR 109, Iona logs a stretch of exposed mud where the station clock shows uninterrupted flood. She seals the tide sheet and sends Pell Adair inland with a siltglass plate to find an independent record.',
      },
      {
        title: 'How she checks a reading',
        text: 'At the beginning of a watch, Iona and the signal keeper write their readings on separate sheets. They bring their figures together after the last station lamp goes out. A marked difference calls for a second observer from another station. Keeping the original sheets lets a later reader distinguish a discrepancy in the clocks from a correction made during the watch.',
      },
      {
        title: 'The return to Brinecross',
        text: 'Iona takes the North Sill packet to Brinecross after the inland messenger route reopens. At the harbour hearing, she identifies the original tide sheet by the two gauges printed on the reverse. When the delegates ask her to repeat the watch, she proposes paired observations at North Sill and the old harbour instead. The paired station records become the basis of the public account.',
      },
      {
        title: 'Work with the Coast Survey',
        text: 'The Coast Survey places Iona on the winter training rota after the hearings. She gives apprentices copies of the same uncorrected reading and has them compare the results in pairs. The exercise uses the training gauges from the old coast road and the signal log supplied by Pell. An annotated version of the exercise later appears in the Salt Ledger.',
      },
    ],
  },
  {
    id: 'pell-adair',
    group: 'coast-survey',
    kind: 'Character',
    title: 'Pell Adair',
    indexName: 'Adair, Pell',
    firstAppearance: 'the-hour-below',
    summary: 'A signal keeper who carries the disputed tide record to Brinecross.',
    facts: [{ label: 'Role', value: 'Signal keeper' }],
    sections: [
      {
        title: 'Station work',
        text: 'Pell trains new crews to read lamps across the channels. He keeps a second log with the names of the ferry hands who saw each signal, a habit that becomes the inquiry’s strongest check on the station records.',
      },
    ],
  },
  {
    id: 'sera-orr',
    group: 'tidemark-assembly',
    kind: 'Character',
    title: 'Sera Orr',
    indexName: 'Orr, Sera',
    firstAppearance: 'a-chart-for-the-drift',
    summary: 'The Brinecross delegate who opens the harbour clocks to public comparison.',
    facts: [{ label: 'Role', value: 'Harbour delegate' }],
    sections: [
      {
        title: 'The winter hearing',
        text: 'Sera represents the pilots whose wages depend on the posted sailing windows. She calls the hearing in a disused net loft with room for every crew whose log the Assembly plans to examine.',
      },
    ],
  },
  {
    id: 'nella-voss',
    group: 'coast-survey',
    kind: 'Character',
    title: 'Nella Voss',
    indexName: 'Voss, Nella',
    firstAppearance: 'the-last-true-sounding',
    summary: 'An instrument restorer who checks the old benchmark during the public survey.',
    facts: [
      { label: 'Role', value: 'Instrument restorer' },
      { label: 'Station', entry: 'north-sill' },
    ],
    sections: [
      {
        title: 'The benchmark',
        text: 'Nella carries spare brass pins for the flooded survey marks. At the old coast road she finds the stone has shifted but its original pin hole still lines up with the tide gauge at North Sill.',
      },
    ],
  },
  {
    id: 'dain-aster',
    group: 'tidemark-assembly',
    kind: 'Character',
    title: 'Dain Aster',
    indexName: 'Aster, Dain',
    firstAppearance: 'a-chart-for-the-drift',
    summary: 'The Assembly clerk who compares the harbour logs at the winter hearing.',
    facts: [
      { label: 'Role', value: 'Assembly clerk' },
      { label: 'Harbour', entry: 'brinecross' },
    ],
    sections: [
      {
        title: 'The witness logs',
        text: 'Dain ties each log to the quay where its watch was set. While comparing three ferry trips, he finds that two crews copied the same time from a notice on the outer quay and asks them for their original sheets.',
      },
    ],
  },
  {
    id: 'north-sill',
    group: 'places',
    kind: 'Place',
    title: 'North Sill',
    summary: 'A stone signal station raised over a tidal cut at the northern end of the survey line.',
    facts: [{ label: 'Station crew', entry: 'coast-survey-faction' }],
    sections: [
      {
        title: 'The station',
        text: 'A narrow wooden gantry carries the lamp and a chain of survey stakes points to the deepest part of the cut. The crew reaches the station by foot for less than an hour on an ordinary tide.',
      },
    ],
  },
  {
    id: 'brinecross',
    group: 'places',
    kind: 'Place',
    title: 'Brinecross',
    summary: 'A twin-quay harbour where the delegate ships meet each winter.',
    facts: [{ label: 'Assembly seat', entry: 'tidemark-assembly-faction' }],
    sections: [
      {
        title: 'The two quays',
        text: 'Ferries load on the outer quay while the inner quay keeps its own clock for the shallow salt barges. Anyone bringing evidence to a winter hearing has to name the quay where their watch was set.',
      },
    ],
  },
  {
    id: 'old-coast-road',
    group: 'places',
    kind: 'Place',
    title: 'Old Coast Road',
    summary: 'A flooded causeway that carries the original benchmark for the southern survey stations.',
    sections: [
      {
        title: 'The benchmark',
        text: 'The benchmark is a round hole cut into the last standing milestone. Crews cannot reach it from the shore at ordinary low tide and have to take a boat along the line of the road.',
      },
    ],
  },
  {
    id: 'coast-survey-faction',
    group: 'factions',
    kind: 'Organization',
    title: 'Coast Survey',
    summary: 'A rotating body of observers charged with measuring tides and maintaining the station line.',
    facts: [{ label: 'Surveyor', entry: 'iona-venn' }],
    sections: [
      {
        title: 'Independent readings',
        text: 'At each station, two people keep separate tide sheets until the end of the watch. The Survey sends both sheets to the next harbour, including disagreements and gaps.',
      },
    ],
  },
  {
    id: 'tidemark-assembly-faction',
    group: 'factions',
    kind: 'Organization',
    title: 'Tidemark Assembly',
    summary: 'Harbour delegates who set common sailing windows and settle disputed tide records.',
    facts: [{ label: 'Delegate', entry: 'sera-orr' }],
    sections: [
      {
        title: 'The accord',
        text: 'The Assembly can ask stations to reopen a tide sheet, and each harbour may submit a witness log. The harbour clocks are brought into agreement only after their old readings have been copied.',
      },
    ],
  },
  {
    id: 'siltglass',
    group: 'lore',
    kind: 'Lore',
    title: 'Siltglass',
    summary: 'A smoky plate that preserves the last shadow cast on it while cooling beside a tide gauge.',
    facts: [{ label: 'Field use', entry: 'north-sill' }],
    sections: [
      {
        title: 'Reading a plate',
        text: 'Surveyors hold the plate against an etched lantern screen to compare the trace with a marked hour. Reheating the plate erases the trace, so they copy each measurement into a tide sheet.',
      },
    ],
  },
  {
    id: 'the-unmarked-hour',
    group: 'lore',
    kind: 'Lore',
    title: 'The Unmarked Hour',
    summary: 'The disputed stretch of exposed coast during the spring tide of SR 109.',
    facts: [
      { label: 'First account', entry: 'the-hour-below' },
      { label: 'Recorded event', entry: 'north-sill-unmarked-hour' },
    ],
    sections: [
      {
        title: 'The evidence',
        text: 'Boat crews marked a low tide in their logs while the coastal clocks kept uninterrupted flood time. The gap is named for the blank line left in the first reconciled tide sheet.',
      },
    ],
  },
];

export type TimelineEvent = {
  id: string;
  year: number;
  title: string;
  summary: string;
  account: string;
  place: string;
  participants?: readonly string[];
  organizations: readonly { id: string; role: string }[];
  reference?: { id: string; label: string };
};

export const timeline: readonly TimelineEvent[] = [
  {
    id: 'first-coast-survey',
    year: 62,
    title: 'The first coast survey',
    summary: 'The survey line reaches North Sill and its first public gauge is installed.',
    account:
      'Before the installation, crews measured water from stakes that moved each winter. The Survey fixed a brass plate to the stone pier and marked the level at which a loaded ferry could cross the cut.',
    place: 'north-sill',
    organizations: [
      { id: 'coast-survey-faction', role: 'Installed the gauge and posted the readings for ferry crews.' },
    ],
  },
  {
    id: 'brinecross-accord',
    year: 84,
    title: 'The Brinecross Accord',
    summary: 'Harbour delegates agree to share tide sheets and hear disputes at a winter assembly.',
    account:
      'The delegates met between the two quays. They agreed that each harbour would keep its original readings and send a copy to Brinecross before any common sailing window was revised.',
    place: 'brinecross',
    organizations: [
      {
        id: 'tidemark-assembly-faction',
        role: 'Agreed to hear disputes at Brinecross and keep copies of witness logs.',
      },
      { id: 'coast-survey-faction', role: 'Supplied the station tide sheets for comparison with harbour logs.' },
    ],
  },
  {
    id: 'north-sill-unmarked-hour',
    year: 109,
    title: 'The Unmarked Hour at North Sill',
    summary: 'Iona Venn records a stretch of exposed coast during an officially uninterrupted flood tide.',
    account:
      'Iona checked the wet line on the brass gauge against the station clock, then marked the last stake she could reach on foot. Pell took the siltglass inland to compare it with a second record of the tide. The two readings became the basis of the winter hearing.',
    place: 'north-sill',
    participants: ['iona-venn', 'pell-adair'],
    organizations: [
      {
        id: 'coast-survey-faction',
        role: 'Recorded the gauge reading and sent a sealed copy of the tide sheet inland.',
      },
      {
        id: 'tidemark-assembly-faction',
        role: 'Later requested independent crew logs before changing the harbour schedule.',
      },
    ],
    reference: { id: 'the-unmarked-hour', label: 'Related term' },
  },
  {
    id: 'winter-hearing',
    year: 109,
    title: 'The winter hearing',
    summary: 'Two ferry logs that appeared to corroborate the harbour clock turn out to share a single source.',
    account:
      'At Brinecross, Dain Aster traced both readings to the same posted notice. Sera Orr asked the crews for their original sheets. Iona proposed a public watch with an independent observer at each station.',
    place: 'brinecross',
    participants: ['dain-aster', 'sera-orr', 'iona-venn'],
    organizations: [
      { id: 'tidemark-assembly-faction', role: 'Called the hearing and compared the original ferry logs.' },
      { id: 'coast-survey-faction', role: 'Supplied the sealed North Sill record and proposed a joint watch.' },
    ],
    reference: { id: 'north-sill-unmarked-hour', label: 'Disputed reading' },
  },
  {
    id: 'open-sounding',
    year: 110,
    title: 'The open sounding',
    summary: 'A public crew follows the original survey datum beneath the flooded coast road.',
    account:
      'Ferry crews were invited to bring their own measuring lines. They took readings from the last milestone at the same time as the station keepers and copied them onto a single tide sheet.',
    place: 'old-coast-road',
    participants: ['nella-voss', 'iona-venn'],
    organizations: [
      { id: 'coast-survey-faction', role: 'Located the benchmark and compared the crews’ independent readings.' },
    ],
    reference: { id: 'the-last-true-sounding', label: 'Story account' },
  },
];

export const records = [...entries, ...timeline];
export const archiveIndex = [...new Map(records.map((record) => [record.id, record])).values()].sort((a, b) =>
  a.title.localeCompare(b.title, 'en'),
);
export const indexHeading = { id: 'all-entries', title: 'All entries' };

export function archiveRecord(id: string) {
  const record = records.find((item) => item.id === id);
  if (!record) throw new Error(`Unknown archive entry ${id}`);
  return record;
}

export const timelineYears = Array.from(new Set(timeline.map(({ year }) => year)), (year) => ({
  year,
  events: timeline.filter((event) => event.year === year),
}));

export const volumes = entries.filter((entry) => entry.group === 'main-trilogy');
export const companions = entries.filter((entry) => entry.group === 'companions');

export const readingOrder = [...volumes, ...companions];
export const sources = readingOrder.flatMap(
  (book) => book.publication?.passages.map((passage) => ({ ...passage, book })) ?? [],
);

const characters = entries.filter((entry) => entry.kind === 'Character');
export const orderedCharacters = characters.toSorted((left, right) =>
  left.indexName.localeCompare(right.indexName, 'en'),
);

export const featuredCharacters = characters.filter((entry) => entry.id === 'iona-venn' || entry.id === 'sera-orr');
export const characterDebuts = volumes.map((volume) => ({
  volume,
  characters: orderedCharacters.filter((entry) => entry.firstAppearance === volume.id),
}));
export function groupCharactersBySurname(characters: readonly CharacterEntry[]) {
  const initials = new Set(characters.map((entry) => entry.indexName.charAt(0)));
  return Array.from(initials, (letter) => ({
    letter,
    characters: characters.filter((entry) => entry.indexName.startsWith(letter)),
  }));
}

export const characterIndex = groupCharactersBySurname(orderedCharacters);

export const storyArcs = [
  {
    id: 'north-sill-watch',
    title: 'The North Sill watch',
    question: 'Who saw the tide go out?',
    summary: 'Follow Iona from the station to the exposed stake and compare her reading with the mark on the glass.',
    records: ['the-hour-below', 'iona-venn', 'north-sill', 'north-sill-unmarked-hour', 'siltglass'],
  },
  {
    id: 'harbour-hearing',
    title: 'The harbour hearing',
    question: 'Why did the ferry logs agree?',
    summary: 'Trace the two readings back to the outer quay and see why the Assembly called for the original sheets.',
    records: ['a-chart-for-the-drift', 'dain-aster', 'brinecross', 'winter-hearing', 'tidemark-assembly-faction'],
  },
  {
    id: 'open-sounding',
    title: 'The open sounding',
    question: 'How did the crews check the gauge?',
    summary: 'Follow Nella to the flooded milestone and compare the crews’ depths with the Survey’s benchmark.',
    records: ['the-last-true-sounding', 'nella-voss', 'old-coast-road', 'open-sounding', 'coast-survey-faction'],
  },
];

export const editingGuide = [
  {
    id: 'evidence',
    title: 'Cite the work and edition',
    text: 'Give the title, edition and chapter for a printed account. For a log, give the station, the year and the watch. Readers should be able to find the passage in either format.',
  },
  {
    id: 'aliases',
    title: 'Record names and affiliations',
    text: 'File a character under their established name. Keep aliases in the entry and link each affiliation to the organization article. Use the first published appearance for the volume index.',
  },
  {
    id: 'chronology',
    title: 'Separate the two calendars',
    text: 'Use Survey Reckoning for events and the publication year for editions. Place plot outcomes below the opening summary so a reader can identify the entry before reading them.',
  },
];

export const wikiWorkshop = [
  {
    id: 'getting-started',
    title: 'Getting started',
    text: 'Choose a work or character from the directory. Read its existing entry and check the edition or station log before adding a detail.',
  },
  {
    id: 'entry-templates',
    title: 'Entry templates',
    text: 'Start a character entry with name, affiliation and first appearance. Start an event with year, place and participants. In each case follow the short lead with sources and links to related entries.',
  },
  {
    id: 'pages-to-expand',
    title: 'Pages to expand',
    text: 'Compare the annotated field edition of The Hour Below with the paperback. Note any changes to the station diagram. Salt Ledger still needs an index of its exercises.',
  },
];

export function entriesIn(group: Group) {
  return (groups[group].category === 'characters' ? orderedCharacters : entries).filter(
    (entry) => entry.group === group,
  );
}

type Link = { href: string; label: string };
type DirectorySection = {
  id: string;
  title: string;
  summary: string;
  href?: string;
  links: (Link & { summary: string })[];
};

export const directorySections: DirectorySection[] = [
  ...categoryIds.map((id) => ({
    id,
    ...categories[id],
    href: categoryPath(id),
    links: groupsIn(id).map((group) => ({
      href: groupPath(group),
      label: groups[group].title,
      summary: groups[group].summary,
    })),
  })),
  {
    id: 'guides',
    title: 'Reading and chronology',
    summary: 'The order of the books and the order of events in the story.',
    links: [
      { href: readingPath, label: 'Reading order', summary: 'Start with the trilogy and continue to the companion.' },
      { href: timelinePath, label: 'Timeline', summary: 'Look up events by year in the coastal calendar.' },
    ],
  },
];

type View =
  | { kind: 'overview' | 'catalogue' | 'reading-order' | 'timeline' | 'editing-guide' | 'wiki-workshop' }
  | { kind: 'category'; category: Category }
  | { kind: 'group'; group: Group };

function heading(id: string, text: string, level: 2 | 3): CompositionNode {
  return { type: 'Heading', props: { id, level, text } };
}

function linkGrid(id: string, links: Link[]): CompositionNode {
  return { type: 'LinkGrid', props: { id, links: links.map(({ label, href }) => ({ label, href })) } };
}

function recordLink(entry: ArchiveEntry | TimelineEvent): Link {
  return { href: entryPath(entry.id), label: entry.title };
}

function groupLink(id: Group): Link {
  return { href: groupPath(id), label: groups[id].title };
}

function configuredPage(href: string, title: string, summary: string, body: CompositionNode[], view: View) {
  const document: CompositionDocument = {
    root: { props: {} },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: title } },
      { type: 'Text', props: { id: 'summary', text: summary } },
      ...body,
    ],
  };
  return { route: href.slice(archivePath.length + 1), document, view };
}

const characterDocument: CompositionNode[] = [
  heading('featured', 'Featured characters', 2),
  linkGrid('featured-entries', featuredCharacters.map(recordLink)),
  heading('affiliations', 'Character subcategories', 2),
  linkGrid('affiliation-directories', groupsIn('characters').map(groupLink)),
  heading('first-appearances', 'First appearances by volume', 2),
  ...characterDebuts.flatMap(({ volume, characters }) => [
    heading(volume.id, `${volume.kind} · ${volume.title}`, 3),
    linkGrid(`${volume.id}-first-appearances`, [recordLink(volume), ...characters.map(recordLink)]),
  ]),
  heading('character-index', 'All character entries by surname', 2),
  ...characterIndex.flatMap(({ letter, characters }) => [
    heading(`surname-${letter.toLowerCase()}`, letter, 3),
    linkGrid(`surname-${letter.toLowerCase()}-entries`, characters.map(recordLink)),
  ]),
];

const categoryDocuments = {
  works: [
    heading('edition-formats', 'Edition formats by work', 2),
    linkGrid('published-works', readingOrder.map(recordLink)),
    heading('work-categories', 'Work categories', 2),
    linkGrid('work-directories', groupsIn('works').map(groupLink)),
  ],
  characters: characterDocument,
  world: [
    linkGrid('world-directories', groupsIn('world').map(groupLink)),
    ...storyArcs.flatMap(({ id, title, records }) => [
      heading(id, title, 2),
      linkGrid(
        `${id}-entries`,
        records.map((record) => recordLink(archiveRecord(record))),
      ),
    ]),
  ],
};

const configuredPages = [
  configuredPage(
    archivePath,
    seriesTitle,
    seriesSummary,
    [
      linkGrid('destinations', [
        { href: cataloguePath, label: directoryTitle },
        { href: readingPath, label: 'Reading order' },
        { href: timelinePath, label: 'Timeline' },
        { href: seriesPath, label: 'Series record' },
      ]),
      heading('investigation', 'Follow the missing hour', 2),
      linkGrid(
        'story-arcs',
        storyArcs.map(({ id, question }) => ({
          href: `${categoryPath('world')}#${id}`,
          label: question,
        })),
      ),
    ],
    { kind: 'overview' },
  ),
  configuredPage(
    cataloguePath,
    directoryTitle,
    directorySummary,
    [
      heading(indexHeading.id, indexHeading.title, 2),
      ...Array.from({ length: Math.ceil(archiveIndex.length / 12) }, (_, i) =>
        linkGrid(`entries-${i}`, archiveIndex.slice(i * 12, i * 12 + 12).map(recordLink)),
      ),
      ...directorySections.flatMap(({ id, title, summary, href, links }) => [
        heading(id, title, 2),
        { type: 'Text', props: { id: `${id}-summary`, text: summary } },
        linkGrid(`${id}-links`, href ? [{ href, label: `Browse ${title.toLowerCase()}` }, ...links] : links),
      ]),
    ],
    { kind: 'catalogue' },
  ),
  configuredPage(
    readingPath,
    'Reading order',
    'Follow the trilogy by volume, then read the companion records.',
    [linkGrid('reading-sequence', readingOrder.map(recordLink))],
    { kind: 'reading-order' },
  ),
  configuredPage(
    timelinePath,
    'Timeline',
    'Dates use Survey Reckoning (SR), the calendar of the coastal stations.',
    timelineYears.flatMap(({ year, events }) => [
      heading(`year-${year}`, `SR ${year}`, 2),
      ...events.flatMap((event): CompositionNode[] => [
        { type: 'Text', props: { id: `${event.id}-summary`, text: event.summary } },
        linkGrid(`${event.id}-entry`, [recordLink(event)]),
      ]),
    ]),
    { kind: 'timeline' },
  ),
  configuredPage(
    editingPath,
    'Editing guide',
    'How the archive records names, editions and in-world dates.',
    editingGuide.flatMap(({ id, title, text }) => [
      heading(id, title, 2),
      { type: 'Text', props: { id: `${id}-entry`, text } },
    ]),
    { kind: 'editing-guide' },
  ),
  configuredPage(
    workshopPath,
    'Wiki workshop',
    'Resources and open work for contributors to the archive.',
    wikiWorkshop.flatMap(({ id, title, text }) => [
      heading(id, title, 2),
      { type: 'Text', props: { id: `${id}-entry`, text } },
    ]),
    { kind: 'wiki-workshop' },
  ),
  ...categoryIds.map((category) =>
    configuredPage(
      categoryPath(category),
      categories[category].title,
      category === 'characters' ? characterSummary : categories[category].summary,
      categoryDocuments[category],
      { kind: 'category', category },
    ),
  ),
  ...groupIds.map((group) => {
    const directory = groups[group];
    const body = [linkGrid('entries', entriesIn(group).map(recordLink))];
    if ('faction' in directory) {
      body.push(
        linkGrid('faction-article', [{ href: entryPath(directory.faction), label: 'View organization article' }]),
      );
    }
    return configuredPage(groupPath(group), directory.title, directory.summary, body, { kind: 'group', group });
  }),
];

export const zoneConfiguration = {
  labels: { en: archiveName },
  primaryLanguage: 'en',
  headerMode: 'replace',
  pages: configuredPages
    .map(({ route, document }, index) => ({
      id: 'd908a340-8676-4310-9e32-0000000000' + String(index).padStart(2, '0'),
      route,
      document,
    }))
    .sort(({ route: left }, { route: right }) => (left < right ? -1 : left > right ? 1 : 0)),
  scope: [],
} satisfies ZoneConfiguration;

export const configuredViews = new Map(configuredPages.map(({ route, view }) => [route, view]));

export const archiveZone = {
  id: archivePath.split('/').at(-1)!,
  revision: '1',
  labels: zoneConfiguration.labels,
  primaryLanguage: zoneConfiguration.primaryLanguage,
  visibility: 'public',
  appearance: {},
  navigation: zoneConfiguration.pages.map(({ route }) => ({ route })),
} satisfies ZonePageResponse['zone'];

export function readSiltglassPage(route: string): ZonePageResponse | undefined {
  const page = zoneConfiguration.pages.find((candidate) => candidate.route === route);
  if (!page) return;
  return {
    zone: { ...archiveZone, headerMode: zoneConfiguration.headerMode },
    document: page.document,
    template: { scope: 'route', key: route },
    profile: 'storybook:siltglass-archive',
    reads: {},
  };
}
