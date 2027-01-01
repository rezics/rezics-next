import { pickText } from '@rezics/composition';
import { EDITION_CARD_PROPERTIES } from '@rezics/filter';
import { metaText } from '@rezics/ui/meta-line';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { editionCues } from '../features/pages/catalogue-list-context/editions';
import { catalogueText } from '../features/pages/catalogue-list-context/model';
import { m } from '../paraglide/messages.js';
import { assetIdentity } from './asset-result';
import { releaseDateText } from './release-search-date';
import type { ResultHit, ResultPresentation } from './results';
import { gameIdentity, resultPreview } from './work-context/facts';

export function isDistributionResult(type: string) {
  return type === 'wd:Q20631656' || type === 'rezics:SoftwareRelease';
}

export function resultDescription(hit: ResultHit, locale: string) {
  const selected = hit.summary?.id === hit.id && hit.summary.type === hit.type ? hit.summary.description : undefined;
  if (selected) return { text: selected.value, lang: selected.language };
  const description = pickText(hit.descriptions ?? {}, locale);
  return { text: description.text, lang: description.lang ?? undefined };
}

/** Compare the same disclosed hints in ranked rows, shelf actions and expanded analysis links. */
export function resultTitles(
  hits: readonly ResultHit[],
  presentation: Pick<ResultPresentation, 'locale' | 'yearProperties' | 'factDefinitions' | 'listPresentationFor'>,
) {
  const { locale } = presentation;
  const options = { locale: locale as never };
  const seen = new Set<string>();
  const repeated = new Set<string>();
  const assets = [];
  const distributions = [];
  const editions = [];
  const books = [];
  for (const hit of hits) {
    const label = pickText(hit.labels, locale);
    const title = label.text || m.subject_value_unlabelled({}, options);
    if (seen.has(title)) repeated.add(title);
    seen.add(title);
    const asset = assetIdentity(hit);
    if (asset) assets.push({ ...asset, title });
    if (isDistributionResult(hit.type) || gameIdentity(hit.type)) {
      const { dateFact, facts } = resultPreview(hit, title, presentation);
      distributions.push({
        id: hit.id,
        title,
        type: hit.type,
        cue: metaText([
          dateFact && releaseDateText(dateFact.date, locale),
          ...facts
            .filter((fact) => fact.property === 'wdt:P178' || fact.property === 'schema:gamePlatform')
            .map((fact) => fact.text),
        ]),
      });
      continue;
    }
    if (hit.type !== 'bf:Instance' && hit.type !== 'schema:Book') continue;
    const preview = resultPreview(hit, title, presentation);
    const date = preview.dateFact && releaseDateText(preview.dateFact.date, locale);
    const description = resultDescription(hit, locale);
    const authors = preview.facts.filter((fact) => fact.property === 'schema:author' && fact.id);
    const author = metaText(authors.map((fact) => fact.text));
    if (hit.type === 'schema:Book') {
      const credit = metaText([author, date]);
      const note = description.text.trim();
      books.push({
        id: hit.id,
        title,
        author,
        credit,
        preview,
        note: note && note !== title ? catalogueText(note) : '',
      });
    } else {
      const imprint = metaText(
        EDITION_CARD_PROPERTIES.flatMap((property) =>
          preview.facts.filter((fact) => fact.property === property).map((fact) => fact.text),
        ),
      );
      editions.push({
        id: hit.id,
        title,
        date,
        author,
        imprint,
        preview,
        description: (description.lang ?? locale) === (label.lang ?? locale) ? description.text : undefined,
      });
    }
  }
  const workTitles = new Set(books.map(({ title }) => title));
  const sharedTitles = new Set(editions.filter(({ title }) => workTitles.has(title)).map(({ title }) => title));
  const peers = identityPeers(
    books,
    (book) => book.id,
    (book) => [book.title, book.credit],
  );
  const tied = identityPeers(
    books,
    (book) => book.id,
    (book) => [book.title, book.credit, book.note, ...book.preview.lengths],
  );
  const works = new Map(
    books.map(({ id, title, author, credit, preview, note }) => {
      const target = sharedTitles.has(title) ? m.discovery_work_context_kind_work({}, options) : undefined;
      const matches = tied.get(id);
      const short = matches ? shortenIdentifier(id, matches) : undefined;
      const extra = !matches && (!credit || peers.has(id));
      const cue = metaText([credit, extra && note, extra && metaText(preview.lengths), short]);
      return [id, { author, preview, cue, short, target }] as const;
    }),
  );
  const cues = editionCues(editions);
  const printings = new Map(
    editions.map(({ id, title, author, date, preview, imprint }) => {
      const target = sharedTitles.has(title) ? m.content_edition_heading({}, options) : undefined;
      const { cue: description, short } = cues.get(id)!;
      return [
        id,
        { preview, description, cue: metaText([date, description, imprint, author, short]), short, target },
      ] as const;
    }),
  );
  const assetPeers = identityPeers(
    assets,
    (asset) => asset.id,
    (asset) => [asset.title, asset.type, asset.version ?? ''],
  );
  const releasePeers = identityPeers(
    distributions,
    (row) => row.id,
    (row) => [row.title, row.type, row.cue],
  );
  // Independent pages cannot tell whether another page contains the same sparse game.
  for (const row of distributions)
    if (!row.cue && gameIdentity(row.type) && !releasePeers.has(row.id)) releasePeers.set(row.id, [row.id]);
  const releases = new Map(distributions.map(({ id, cue }) => [id, cue]));
  return { repeated, editions: printings, works, assetPeers, releasePeers, releases };
}
