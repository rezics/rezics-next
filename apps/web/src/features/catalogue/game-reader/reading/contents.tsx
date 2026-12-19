import { createContext, useContext } from 'react';
import { ResourcePreview } from '@rezics/ui/resource-preview';
import { ChevronRight } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { coverSrc } from '../../../../media/cover-src';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import { spoilerLevel } from '../../../pages/shared';
import { useSubjectCommunityReading } from '../../../pages/subject-community-lifetime';
import { SubjectListPreview } from '../../../pages/subject-list-preview';
import { gameExternalReading } from '../external';
import { GameExternalLinks } from './external';
import { readGameRequirementEditions } from '../../game-requirements/read';
import type { GameReaderReady } from '../model';
import { GameDestination } from './presentation';

/** Package contents must be declared explicitly. A related add-on alone never establishes inclusion. */
export type GameContentOption = {
  id: string;
  kind: 'edition' | 'bundle';
  title: Record<string, string>;
  description: Record<string, string>;
  /** Optional exact catalogue destination. Multiple offers can use the same release. */
  release?: string;
  items: readonly string[];
  price?: { currency: string; amount: number; original?: number };
};
type Selection = { work: string; context: string; packages: readonly GameContentOption[] };
const GamePackages = createContext<Selection | undefined>(undefined);
export const GamePackagesProvider = GamePackages.Provider;

type Item = {
  id: string;
  description?: string;
  label: string;
  language: string | undefined;
  cover?: CoverSummary | null | undefined;
};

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
      description: pickText(subject.descriptions, locale).text,
    });
  const expansions = page.groups
    .find(({ id }) => id === 'relations')
    ?.fields.find(({ property }) => property === 'rezics:expansionCounterpart');
  for (const row of expansions?.statements ?? []) {
    if (row.value.type !== 'value' || typeof row.value.content !== 'string' || spoilerLevel(row) > spoiler) continue;
    const id = row.value.content;
    const target = Object.hasOwn(related, id) ? related[id] : undefined;
    if (!target || target.redirect || target.type !== 'wd:Q209163') continue;
    const label = pickText(target.labels, locale);
    if (label.text) items.set(id, { id, label: label.text, language: label.lang ?? undefined, cover: target.cover });
  }
  return items;
}

function EditionPrice({ price, locale }: { price: NonNullable<GameContentOption['price']>; locale: string }) {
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

const linkClass = 'rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

function ItemLink({
  item,
  locale,
  realm,
  coverOnly,
}: {
  item: Item;
  locale: string;
  realm?: string | undefined;
  coverOnly?: boolean;
}) {
  const { cover } = item;
  const visual =
    cover && !cover.withheld ? (
      <Cover
        inline
        subject={{ id: item.id, title: item.label, types: [] }}
        cover={cover}
        size="md"
        maxBlockSize={56}
        src={coverSrc}
        ratio={cover.width / cover.height > 2 ? '15:7' : cover.width < cover.height ? '5:7' : '16:9'}
        decorative
      />
    ) : null;
  return (
    <ResourcePreview title={item.label} lang={item.language} description={item.description} visual={visual}>
      <a
        className={linkClass + ' flex min-h-10 max-w-full items-center'}
        href={contextHref(subjectHref(item, locale).href, realm)}
        lang={item.language}
      >
        {coverOnly && visual}
        <span className={coverOnly && visual ? 'sr-only' : 'wrap-anywhere'}>{item.label}</span>
      </a>
    </ResourcePreview>
  );
}

type Props = {
  page: GameReaderReady;
  locale: string;
  realm?: string | undefined;
  spoiler: number;
};

export function GameContent({
  page,
  locale,
  realm,
  spoiler,
  preview,
  href,
}: Props & {
  preview?: boolean;
  href?: string | undefined;
}) {
  const source = useContext(GamePackages);
  const o = { locale: locale as never };
  const { subject } = page.public;
  const packages = source?.work === subject.id && source.context === subject.context ? source.packages : [];
  const items = packageItems(page, locale, spoiler);
  const extras = Array.from(items.values()).filter(({ id }) => id !== subject.id);
  const extrasLabel = m.game_additional_content({}, o);
  const releases = readGameRequirementEditions(page);
  const options = packages.flatMap((option) => {
    const release = releases.find(({ id }) => id === option.release);
    if (option.release && !release) return [];
    const included = option.items.flatMap((id) => items.get(id) ?? []);
    const title = pickText(option.title, locale);
    const description = pickText(option.description, locale);
    if (!title.text || !included.length || included.length !== option.items.length) return [];
    return [{ option, release, included, title, description }];
  });
  if (!options.length && !extras.length && !href) return null;
  const links = preview && href ? gameExternalReading(subject, page.destinationFields ?? []).links : [];
  const play = links.find(({ property }) => property === 'rezics:gamePlayUrl');
  const download = links.find(({ property }) => property === 'schema:downloadUrl');
  const access = [play && m.game_reader_external_play({}, o), download && m.game_reader_external_download({}, o)]
    .filter(Boolean)
    .join(' · ');
  return (
    <section data-slot="game-content" className="min-w-0 space-y-4">
      {preview && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
          {(!!options.length || !!extras.length) && (
            <h2 className="text-2xl font-semibold">{m.subject_contents({}, o)}</h2>
          )}
          {href && (
            <GameDestination
              href={href}
              aria-description={access || undefined}
              className="flex-wrap gap-x-3 gap-y-1 font-medium"
            >
              <span>{m.subject_view_all({ label: m.subject_contents({}, o) }, o)}</span>
              {access && (
                <span aria-hidden="true" className="text-xs text-muted-foreground">
                  {access}
                </span>
              )}
            </GameDestination>
          )}
        </div>
      )}
      {options.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-lg font-semibold">{m.game_overview_editions({}, o)}</h3>
          <ul className="divide-y divide-border" data-slot="game-edition-preview">
            {options
              .slice(0, preview && href ? 3 : undefined)
              .map(({ option, release, included, title, description }) => (
                <li key={option.id} data-content-kind={option.kind} className="min-w-0 space-y-2.5 py-4 wrap-anywhere">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                    <h4 className="min-w-0 text-base font-semibold" lang={title.lang ?? undefined}>
                      {title.text}
                    </h4>
                    {release && (
                      <ResourcePreview
                        title={release.label}
                        lang={release.language}
                        subtitle={m.subject_releases({}, o)}
                      >
                        <a
                          href={contextHref(subjectHref(release, locale).href, realm)}
                          className={
                            linkClass + ' inline-flex min-h-10 min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-muted-foreground'
                          }
                        >
                          {release.platforms.length ? (
                            <>
                              {release.platforms.map(({ id, language, label }) => (
                                <span key={id} lang={language ?? undefined}>
                                  {label}
                                </span>
                              ))}
                              <span className="sr-only" lang={release.language}>
                                {' '}
                                {release.label}
                              </span>
                            </>
                          ) : (
                            <span lang={release.language}>{release.label}</span>
                          )}
                          <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
                        </a>
                      </ResourcePreview>
                    )}
                    {option.price && <EditionPrice price={option.price} locale={locale} />}
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {description.text && (
                      <>
                        <span lang={description.lang ?? undefined}>{description.text}</span>
                        {' · '}
                      </>
                    )}
                    <span className="inline-block">
                      {included.length === 1
                        ? m.game_overview_includes_one({}, o)
                        : m.game_overview_includes({ count: new Intl.NumberFormat(locale).format(included.length) }, o)}
                    </span>
                  </p>
                  <ul className="flex min-w-0 flex-wrap items-end gap-2">
                    {included.map((item) => (
                      <li key={item.id} className="min-w-0 text-sm">
                        <ItemLink item={item} locale={locale} realm={realm} coverOnly />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
          </ul>
        </div>
      )}
      {extras.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-lg font-semibold">{extrasLabel}</h3>
          <SubjectListPreview
            locale={locale}
            label={extrasLabel}
            count={extras.length}
            limit={5}
            initiallyExpanded={!preview}
            fullHref={undefined}
          >
            {(visible) => (
              <ul aria-label={extrasLabel} className="min-w-0 divide-y divide-border/70 text-sm">
                {extras.slice(0, visible).map((item) => (
                  <li key={item.id}>
                    <ItemLink item={item} locale={locale} realm={realm} />
                  </li>
                ))}
              </ul>
            )}
          </SubjectListPreview>
        </div>
      )}
    </section>
  );
}

/** Local tab and direct Contents visits share the same work, release links and reader lifetime. */
export function GameContents({ source, reader, ...props }: Props & { source: object; reader: string | null }) {
  const { page, locale, realm, spoiler } = props;
  const { subject, related } = page.public;
  const reading = useSubjectCommunityReading({
    source,
    reader,
    spoiler,
    descriptor: JSON.stringify([
      subject.id,
      subject.context,
      subject.release,
      subject.revision,
      page.digest,
      realm,
      locale,
    ]),
  });
  if (!reading.available || !page.admitted || page.public.account) return null;
  return (
    <div key={reading.key} className="min-w-0 space-y-6">
      <GameExternalLinks
        subject={subject}
        locale={locale}
        fields={page.destinationFields ?? []}
        current={reading.isCurrent}
        contents={{ spoiler, related }}
      />
      <GameContent {...props} />
    </div>
  );
}
