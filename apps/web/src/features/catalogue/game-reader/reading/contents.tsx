import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Input } from '@rezics/ui/shadcn/input';
import { ScrollArea } from '@rezics/ui/shadcn/scroll-area';
import { ResourcePreview } from '@rezics/ui/resource-preview';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { coverSrc } from '../../../../media/cover-src';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import { spoilerLevel } from '../../../pages/shared';
import { useSubjectCommunityReading } from '../../../pages/subject-community-lifetime';
import { OverviewHeading, OverviewSection, OverviewSectionCount } from '../../../pages/overview-section';
import { gameExternalReading } from '../external';
import { GameExternalLinks } from './external';
import { readGameRequirementEditions } from '../../game-requirements/read';
import type { GameReaderReady } from '../model';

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
  compact,
}: {
  item: Item;
  locale: string;
  realm?: string | undefined;
  compact?: boolean;
}) {
  const { cover } = item;
  const visual =
    cover && !cover.withheld ? (
      <Cover
        inline
        subject={{ id: item.id, title: item.label, types: [] }}
        cover={cover}
        size="md"
        maxBlockSize={compact ? 40 : 48}
        src={coverSrc}
        ratio={cover.width / cover.height > 2 ? '15:7' : cover.width < cover.height ? '5:7' : '16:9'}
        decorative
      />
    ) : null;
  const link = (
    <a
      className={linkClass + ' flex min-h-11 max-w-full items-center gap-2 text-start'}
      href={contextHref(subjectHref(item, locale).href, realm)}
      lang={item.language}
    >
      {visual}
      <span className="wrap-anywhere">{item.label}</span>
    </a>
  );
  if (!compact) return link;
  return (
    <ResourcePreview title={item.label} lang={item.language} description={item.description} visual={visual}>
      {link}
    </ResourcePreview>
  );
}

type Props = {
  page: GameReaderReady;
  locale: string;
  realm?: string | undefined;
  spoiler: number;
};

const extrasId = 'game-additional-content';
const previewLimit = 10;

function useExtrasAnchor(available: boolean) {
  const router = useRouter({ warn: false });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!available || router?.state.location.hash !== extrasId) return;
    const frame = requestAnimationFrame(() => {
      const title = heading.current;
      if (!title) return;
      (title.querySelector('a') ?? title).focus({ preventScroll: true });
      title.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [available, router]);
  return heading;
}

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
  const [query, setQuery] = useState('');
  const anchor = useExtrasAnchor(extras.length > 0);
  const links = preview && href ? gameExternalReading(subject, page.destinationFields ?? []).links : [];
  if (!options.length && !extras.length && !links.length) return null;
  const searchable = !preview && extras.length > previewLimit;
  const term = searchable ? query.trim().toLocaleLowerCase(locale) : '';
  const visible = term
    ? extras.filter((item) => item.label.toLocaleLowerCase(locale).includes(term))
    : extras.slice(0, preview && href ? previewLimit : undefined);
  const extraList = (
    <ul aria-label={extrasLabel} className="min-w-0 divide-y divide-border/70 px-1 text-sm">
      {visible.map((item) => {
        const offers = options.filter(({ included }) => included.includes(item));
        return (
          <li key={item.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 py-1">
            <ItemLink item={item} locale={locale} realm={realm} />
            {offers.length > 0 && (
              <span className="min-w-0 text-muted-foreground wrap-anywhere">
                {offers.map(({ title }) => title.text).join(' · ')}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
  const play = links.find(({ property }) => property === 'rezics:gamePlayUrl');
  const download = links.find(({ property }) => property === 'schema:downloadUrl');
  const access = [play && m.game_reader_external_play({}, o), download && m.game_reader_external_download({}, o)]
    .filter(Boolean)
    .join(' · ');
  return (
    <div data-slot="game-content" className="min-w-0 space-y-5">
      {preview && (
        <OverviewHeading
          headingId="game-contents"
          title={m.subject_contents({}, o)}
          href={href}
          count={access && <span className="text-sm text-muted-foreground">{access}</span>}
        />
      )}
      {options.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-lg font-semibold">{m.game_overview_editions({}, o)}</h3>
          <ul className="divide-y divide-border" data-slot="game-edition-preview">
            {options
              .slice(0, preview && href ? 3 : undefined)
              .map(({ option, release, included, title, description }) => (
                <li key={option.id} data-content-kind={option.kind} className="min-w-0 space-y-1 py-3 wrap-anywhere">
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
                            linkClass +
                            ' inline-flex min-h-10 min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-muted-foreground'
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
                  <ul className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-1">
                    {included.map((item) => (
                      <li key={item.id} className="min-w-0 text-sm">
                        <ItemLink item={item} locale={locale} realm={realm} compact />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
          </ul>
        </div>
      )}
      {extras.length > 0 && (
        <OverviewSection
          id={extrasId}
          className="max-w-3xl scroll-mt-32"
          headingProps={{ ref: anchor, tabIndex: -1 }}
          headingClassName="scroll-mt-32"
          headingId="game-additional-title"
          title={extrasLabel}
          href={preview && href ? href + '#' + extrasId : undefined}
          count={<OverviewSectionCount count={{ value: extras.length, relation: 'exact' }} locale={locale} />}
          action={
            !preview && (
              <a
                className={linkClass + ' inline-flex min-h-11 items-center gap-1 text-sm'}
                href={
                  contextHref(
                    subjectHref({ id: subject.id, label: pickText(subject.labels, locale).text }, locale).href,
                    realm,
                  ) +
                  '#' +
                  extrasId
                }
              >
                <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
                {m.subject_overview({}, o)}
              </a>
            )
          }
        >
          {searchable && (
            <Input
              type="search"
              aria-label={extrasLabel}
              placeholder={m.search_placeholder({}, o)}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              className="min-h-11 max-w-sm"
            />
          )}
          {!visible.length ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.search_no_results({}, o)}
            </p>
          ) : preview && extras.length > 4 ? (
            <ScrollArea className="h-64 min-w-0 pe-3">{extraList}</ScrollArea>
          ) : (
            extraList
          )}
        </OverviewSection>
      )}
    </div>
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
