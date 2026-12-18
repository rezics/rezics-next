import { createContext, useContext } from 'react';
import { ChevronRight } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { coverSrc } from '../../../../media/cover-src';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import { spoilerLevel } from '../../../pages/shared';
import { readGameRequirementEditions, type RequirementEdition } from '../../game-requirements/read';
import type { GameReaderReady } from '../model';
import { GameDestination } from './presentation';

/** Package contents must be declared explicitly. A related add-on alone never establishes inclusion. */
type EditionPackage = {
  edition: string;
  items: readonly string[];
  price?: { currency: string; amount: number; original?: number };
};
type Selection = { work: string; context: string; packages: readonly EditionPackage[] };
const GamePackages = createContext<Selection | undefined>(undefined);
export const GamePackagesProvider = GamePackages.Provider;

type Item = { id: string; label: string; language: string | undefined; cover?: CoverSummary | null | undefined };

function packageItems(page: GameReaderReady, locale: string, spoiler: number) {
  const { subject, summary, related } = page.public;
  const items = new Map<string, Item>();
  const base = pickText(subject.labels, locale);
  if (base.text)
    items.set(subject.id, {
      id: subject.id,
      label: base.text,
      language: base.lang ?? undefined,
      cover: summary?.cover,
    });
  const expansions = page.groups
    .find(({ id }) => id === 'relations')
    ?.fields.find(({ property }) => property === 'rezics:expansionCounterpart');
  for (const row of expansions?.statements ?? []) {
    if (row.value.type !== 'value' || typeof row.value.content !== 'string' || spoilerLevel(row) > spoiler) continue;
    const id = row.value.content;
    const target = Object.hasOwn(related, id) ? related[id] : undefined;
    if (!target || target.redirect) continue;
    const label = pickText(target.labels, locale);
    if (label.text) items.set(id, { id, label: label.text, language: label.lang ?? undefined, cover: target.cover });
  }
  return items;
}

function EditionPrice({ price, locale }: { price: NonNullable<EditionPackage['price']>; locale: string }) {
  const { currency, amount, original } = price;
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency });
  return (
    <span className="ms-auto flex flex-wrap items-center justify-end gap-2 tabular-nums">
      {original !== undefined && original > amount && (
        <>
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-sm font-medium text-primary">
            {new Intl.NumberFormat(locale, { style: 'percent' }).format(amount / original - 1)}
          </span>
          <s className="text-sm text-muted-foreground">{money.format(original)}</s>
        </>
      )}
      <strong className="text-lg font-semibold">{money.format(amount)}</strong>
    </span>
  );
}

function Thumbnail({ item }: { item: Item }) {
  if (!item.cover || item.cover.withheld) return null;
  return (
    <span className={item.cover.width < item.cover.height ? 'block w-10 shrink-0' : 'block w-20 shrink-0 sm:w-28'}>
      <Cover
        inline
        subject={{ id: item.id, title: item.label, types: [] }}
        cover={item.cover}
        size="fill"
        src={coverSrc}
        ratio={
          item.cover.width / item.cover.height > 2 ? '15:7' : item.cover.width < item.cover.height ? '5:7' : '16:9'
        }
        decorative
      />
    </span>
  );
}

function EditionCard({
  edition,
  items,
  price,
  locale,
  realm,
}: {
  edition: RequirementEdition & { cover?: CoverSummary | null | undefined };
  items: Item[];
  price?: EditionPackage['price'];
  locale: string;
  realm?: string | undefined;
}) {
  const o = { locale: locale as never };
  const link = 'rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';
  return (
    <li className="min-w-0 space-y-3 rounded-xl border border-border bg-muted/30 p-4 wrap-anywhere sm:px-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {!items.length && <Thumbnail item={edition} />}
        <h3 className="min-w-0 flex-1 basis-56 text-lg font-semibold leading-snug">
          <a href={contextHref(subjectHref(edition, locale).href, realm)} className={link} lang={edition.language}>
            {edition.label}
            <ChevronRight aria-hidden="true" className="ms-1 inline size-4 text-muted-foreground rtl:rotate-180" />
          </a>
        </h3>
        {edition.platforms.length > 0 && (
          <span className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
            {edition.platforms.map((platform) => (
              <span key={platform.id} lang={platform.language ?? undefined}>
                {platform.label}
              </span>
            ))}
          </span>
        )}
      </div>
      {!!items.length && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {items.length === 1
              ? m.game_overview_includes_one({}, o)
              : m.game_overview_includes({ count: new Intl.NumberFormat(locale).format(items.length) }, o)}
          </p>
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
            <ul className="flex min-w-0 flex-1 basis-80 flex-wrap gap-x-5 gap-y-3">
              {items.map((item) => (
                <li key={item.id} className="flex min-w-0 items-center gap-2 text-sm">
                  <Thumbnail item={item} />
                  <a
                    className={link + ' max-w-40'}
                    href={contextHref(subjectHref(item, locale).href, realm)}
                    lang={item.language}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
            {price && <EditionPrice price={price} locale={locale} />}
          </div>
        </div>
      )}
    </li>
  );
}

export function GameEditions({
  page,
  locale,
  realm,
  spoiler,
  href,
}: {
  page: GameReaderReady;
  locale: string;
  realm?: string | undefined;
  spoiler: number;
  href?: string | undefined;
}) {
  const source = useContext(GamePackages);
  const editions = readGameRequirementEditions(page);
  if (!editions.length) return null;
  const o = { locale: locale as never };
  const { subject } = page.public;
  const packages = source?.work === subject.id && source.context === subject.context ? source.packages : [];
  const items = packages.length ? packageItems(page, locale, spoiler) : new Map<string, Item>();
  const selected = packages.flatMap((pack) => {
    const edition = editions.find(({ id }) => id === pack.edition);
    const included = pack.items.flatMap((id) => items.get(id) ?? []);
    if (!edition || !included.length || included.length !== pack.items.length) return [];
    return [{ edition, items: included, price: pack.price }];
  });
  const cards = selected.length
    ? selected
    : editions.map((edition) => ({
        edition: { ...edition, cover: page.editions.find((row) => row.subject === edition.id)?.summary?.cover },
        items: [],
        price: undefined,
      }));
  const releases = m.subject_releases({}, o);
  return (
    <section data-slot="game-release-options" className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-xl font-semibold">{selected.length ? m.game_overview_editions({}, o) : releases}</h2>
        {href && (
          <GameDestination href={href} className="min-h-9 gap-1 font-medium">
            {m.subject_view_all({ label: releases }, o)}
          </GameDestination>
        )}
      </div>
      <ul className="min-w-0 space-y-3" data-slot="game-edition-preview">
        {cards.slice(0, 3).map((card) => (
          <EditionCard key={card.edition.id} {...card} locale={locale} realm={realm} />
        ))}
      </ul>
    </section>
  );
}
