import type { SampleWork } from './sample-page';
import { artworkUrl, imageOrigin } from '../../../../../fixtures/storybook/images';
import {
  branches,
  creators,
  editions,
  families,
  tasks,
  studiosByTask,
  type AssetKind,
  type Motif,
} from './asset-fixtures/catalogue';
import { daily, featured, features, picks } from './asset-fixtures/selection';
import { assetSubject, channels, editionsFor, licenses, numberFor, type AssetVersion } from './asset-fixtures/versions';

export { channels, licenses, type AssetVersion };

export type AssetWork = SampleWork & {
  subjectId: string;
  assetKind: AssetKind;
  creatorId: string;
  categoryId: string;
  intents: string[];
  platforms: string[];
  modes: string[];
  art: string;
  published: string;
  updated: string;
  versions: AssetVersion[];
};

function date(days: number) {
  return new Date(Date.UTC(2026, 8, 30 - days)).toISOString().slice(0, 10);
}

// The same work keeps its illustration across languages, filters and version selection.
function assetArt(id: string) {
  if (id === 'starlit-trail') return artworkUrl('lanterns');
  if (id === 'paper-ferry') return artworkUrl('post');
  return `${imageOrigin}/assets/v1/${id}.svg`;
}

function catalogue(chinese: boolean) {
  const categories = branches.map(([id, parent, en, zh]) => ({
    id: String(id),
    label: chinese ? zh : en,
    ...(parent && { parent: String(parent) }),
  }));
  const studios = creators.map(([id, en, zh]) => ({
    id: String(id),
    label: chinese ? zh : en,
    subjectId: assetSubject(id, 2),
  }));
  const authors = new Map(studios.map((studio) => [studio.id, studio]));
  const menu = new Map(categories.map((category) => [category.id, category]));
  const paths = new Map<string, string[]>();
  for (const { id, parent } of categories) paths.set(id, [...(parent ? paths.get(parent)! : []), id]);

  function work(
    id: string,
    motif: Motif,
    creatorId: string,
    title: string,
    summary: string,
    versions: AssetVersion[],
  ): AssetWork {
    const [categoryId, assetKind, task] = families[motif];
    const seed = numberFor(id);
    const published = 1 + (seed % 1200);
    return {
      id,
      title,
      summary,
      subjectId: assetSubject(id),
      assetKind,
      versions,
      creatorId,
      creator: authors.get(creatorId)!.label,
      categoryId,
      category: menu.get(categoryId)!.label,
      intent: categoryId,
      intents: paths.get(categoryId)!,
      platforms: [...new Set(versions.flatMap((version) => version.channels))],
      modes: task === 'light' && assetKind === 'model' ? [task, 'build'] : [task],
      published: date(published),
      updated: date(versions.length > 1 ? (seed >>> 12) % published : published),
      // Build URLs only for the visible window.
      get art() {
        return assetArt(id);
      },
    };
  }

  const highlights = featured.map(([id, motif, maker, en, zh, summary, translated, formats, license]) =>
    work(
      id,
      motif,
      maker,
      chinese ? zh : en,
      chinese ? translated : summary,
      editionsFor(id, families[motif][1], formats, license),
    ),
  );
  const series: AssetWork[] = [];
  for (const motif of Object.keys(families) as Motif[]) {
    const [, kind, task, en, zh, summary, translated] = families[motif];
    const makers = studiosByTask[task];
    for (const [variant, name] of (chinese ? zh : en).split('|').entries()) {
      for (const [place, english, local] of editions) {
        const id = place + '-' + motif + '-' + variant;
        const title = chinese ? local + name : english + ' ' + name;
        const creator = makers[numberFor(place + '-' + motif) % makers.length]!;
        series.push(work(id, motif, creator, title, chinese ? translated : summary, editionsFor(id, kind)));
      }
    }
  }
  // A numeric sort of nearby slugs puts all three variants side by side.
  // Mix the fictional catalogue once. Both languages retain the same order and bookmarks.
  for (let i = series.length - 1; i > 0; --i) {
    const j = numberFor('shelf-' + i) % (i + 1);
    [series[i], series[j]] = [series[j]!, series[i]!];
  }
  const works = [...highlights, ...series];
  const byId = new Map(works.map((asset) => [asset.id, asset]));
  const select = (ids: readonly string[]) => ids.map((id) => byId.get(id)!);
  const selected = new Set(picks);
  const front = select(picks);
  const assets = [...front, ...works.filter(({ id }) => !selected.has(id))];
  return {
    assets,
    byId,
    categories,
    channels,
    licenses,
    creators: studios,
    tasks: tasks.map(([id, en, zh]) => ({ id: String(id), label: chinese ? zh : en })),
    formats: [...new Set(assets.flatMap((asset) => asset.versions.map((version) => version.format)))],
    sets: features.map(([id, en, zh, summary, translated, members]) => ({
      id: String(id),
      title: chinese ? zh : en,
      summary: chinese ? translated : summary,
      get art() {
        return assetArt(id);
      },
      assets: select(members),
    })),
    daily: select(daily),
    picks: front,
  };
}

const cache = new Map<boolean, ReturnType<typeof catalogue>>();

/** Fictional discovery population for the development preview and Storybook only. */
export function assetDiscovery(locale: string) {
  const chinese = locale.toLowerCase().startsWith('zh');
  if (!cache.has(chinese)) cache.set(chinese, catalogue(chinese));
  return cache.get(chinese)!;
}
