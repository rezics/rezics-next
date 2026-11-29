import { localizeHref } from '../../paraglide/runtime.js';
import type { SecondaryDestination, SecondaryLink, SecondaryMenu } from '../../shell/secondary-navigation';
import {
  archiveName,
  archivePath,
  cataloguePath,
  categoryPath,
  characterDebuts,
  characterIndex,
  companions,
  editingPath,
  entriesIn,
  entryPath,
  groupPath,
  groups,
  groupsIn,
  readingPath,
  seriesPath,
  storyArcs,
  timeline,
  timelinePath,
  volumes,
  wikiWorkshop,
  workshopPath,
} from './siltglass-fixture';

const characters = categoryPath('characters');
const world = categoryPath('world');
const works = categoryPath('works');
const link = (label: string, href: string) => ({ label, href });
const recordLink = ({ id, title }: { id: string; title: string }) => link(title, entryPath(id));

function group(id: Parameters<typeof groupPath>[0], label: string = groups[id].title) {
  return {
    label,
    landing: link(`${label} overview`, groupPath(id)),
    children: entriesIn(id).map(recordLink),
  };
}

const editionFormats = [
  { id: 'print', label: 'Print editions' },
  { id: 'digital', label: 'Electronic editions' },
];

const destinations: SecondaryDestination[] = [
  {
    label: 'World',
    landing: link('World overview', world),
    children: [
      {
        label: 'Characters',
        landing: link('Characters overview', characters),
        children: [
          {
            label: 'By name',
            landing: link('Search the character index', `${characters}#character-index`),
            children: characterIndex.map(({ letter, characters }) => ({
              label: letter,
              children: characters.map(recordLink),
            })),
          },
          {
            label: 'By affiliation',
            landing: link('Character subcategories', `${characters}#affiliations`),
            children: groupsIn('characters').map((id) => group(id)),
          },
          {
            label: 'By first appearance',
            landing: link('First appearances by volume', `${characters}#first-appearances`),
            children: characterDebuts.map(({ volume, characters }) => ({
              label: volume.kind,
              landing: recordLink(volume),
              children: characters.map(recordLink),
            })),
          },
        ],
      },
      group('lore', 'Terms'),
      group('factions', 'Organizations'),
      group('places'),
      {
        label: 'Story arcs',
        landing: link('Arc summaries', `${world}#story-arcs`),
        children: storyArcs.map(({ id, title }) => link(title, `${world}#${id}`)),
      },
      {
        label: 'Timeline',
        landing: link('Timeline by year', timelinePath),
        children: timeline.map(({ year, ...event }) => ({ label: `SR ${year}`, children: [recordLink(event)] })),
      },
      link('Wiki directory', cataloguePath),
    ],
  },
  {
    label: 'Series',
    landing: link('Series record', seriesPath),
    children: [group('main-trilogy'), group('companions')],
  },
  {
    label: 'Formats',
    landing: link('Compare editions', `${works}#edition-formats`),
    children: editionFormats.map(({ id, label }) => ({
      label,
      children: [...volumes, ...companions]
        .filter((entry) => entry.publication?.editions.some((edition) => edition.format === id))
        .map(recordLink),
    })),
  },
  link('Editing guide', editingPath),
  {
    label: 'Wiki workshop',
    landing: link('Workshop overview', workshopPath),
    children: wikiWorkshop.map(({ id, title }) => link(title, `${workshopPath}#${id}`)),
  },
  link('Reading order', readingPath),
];

export function siltglassMenu(path: string): SecondaryMenu {
  const markLink = (item: SecondaryLink): SecondaryLink => ({
    ...item,
    href: localizeHref(item.href),
    current: item.href === path,
  });
  const markCurrent = (destination: SecondaryDestination): SecondaryDestination =>
    'children' in destination
      ? {
          ...destination,
          ...(destination.landing ? { landing: markLink(destination.landing) } : {}),
          children: destination.children.map(markCurrent),
        }
      : markLink(destination);
  return {
    home: markLink(link(archiveName, archivePath)),
    label: 'Browse archive',
    searchLabel: 'Search the archive',
    destinations: destinations.map(markCurrent),
  };
}
