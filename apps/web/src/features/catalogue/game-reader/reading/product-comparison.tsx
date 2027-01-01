import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { useQueries } from '@tanstack/react-query';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, X } from 'lucide-react';
import { createContext, useContext, useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../../../search/visited-pages';
import { readSparseWindows, resolvedCursorPages } from '../../../../search/read-sparse-windows';
import { VisitedPageNavigation } from '../../../../search/visited-page-navigation';
import { subjectHref, subjectViewHref } from '../../../../subject/subject-href';
import { candidateContext } from '../../candidate-context';
import type { GameSlot } from '../../game-content-visit';
import { loadGameProduct } from '../actions';
import { useCalendarDay } from '../calendar';
import type { GameDefinitions, Membership } from '../contents';
import type { GameProduct } from '../product';
import { stageLabel } from './stage';
import { gameVisit, jumpWithinGame } from './navigation';
import { ProductPrices } from './product-prices';

type Picked = GameSlot & { group: Membership };
type Selection = { item: Picked; pages: CursorPage[]; release?: string };
const ProductContext = createContext<{
  locale: string;
  selected: Selection[];
  toggle: (item: Picked) => void;
} | null>(null);
const anchor = 'game-compare';
const link = 'ui-touch-target inline-flex min-w-0 items-center text-sm font-medium text-destination hover:underline';
const maximum = 4;

export function CompareItem({ item, title }: { item: Picked; title: string }) {
  const state = useContext(ProductContext);
  if (!state) return null;
  const { locale, selected, toggle } = state;
  const o = { locale: locale as never };
  const pressed = selected.some(({ item: row }) => row.holder === item.holder);
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <Button
        type="button"
        size="sm"
        variant={pressed ? 'secondary' : 'outline'}
        className="ui-touch-target text-sm"
        aria-label={m.game_product_pick({}, o) + ' · ' + title}
        aria-pressed={pressed}
        disabled={!pressed && selected.length === maximum}
        onClick={() => toggle(item)}
      >
        {pressed && <Check aria-hidden className="size-4" />}
        {m.game_product_pick({}, o)}
      </Button>
      {pressed && (
        <a className={link} href={'#' + anchor} onClick={jumpWithinGame}>
          {m.game_product_show({ count: selected.length }, o)}
        </a>
      )}
    </div>
  );
}

type Props = {
  id: string;
  context: string;
  locale: string;
  digest: string;
  definitions: GameDefinitions;
  realm: string | undefined;
  origin: string;
  children: ReactNode;
};

export function ProductComparison({ id, context, locale, digest, definitions, realm, origin, children }: Props) {
  const o = { locale: locale as never };
  const today = useCalendarDay();
  const instance = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<Selection[]>([]);
  function toggle(item: Picked) {
    setSelected((previous) =>
      previous.some((row) => row.item.holder === item.holder)
        ? previous.filter((row) => row.item.holder !== item.holder)
        : previous.length === maximum
          ? previous
          : [...previous, { item, pages: firstCursorPage() }],
    );
  }
  function change(index: number, choice: Selection) {
    setSelected((previous) => previous.map((row, i) => (index === i ? choice : row)));
  }
  const requests = useQueries({
    queries: selected.map(({ item, pages, release }) => {
      const releaseCursor = pages.at(-1)?.cursor;
      const address = {
        id,
        context,
        ...item,
        ...(releaseCursor ? { releaseCursor } : {}),
        ...(release ? { releaseStatement: release } : {}),
      };
      return {
        queryKey: ['game-product', instance, locale, digest, address],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const { value, cursor, reason } = await readSparseWindows({
            cursor: releaseCursor ?? null,
            signal,
            prior: pages.slice(0, -1).map((page) => page.cursor),
            read: (target, signal) =>
              loadGameProduct({
                data: target ? { ...address, releaseCursor: target } : address,
                signal,
              }),
            next: (row) =>
              !release && row?.digest === digest && !row.release && !row.choices.length ? row.next : null,
          });
          return value && { ...value, cursor, next: reason === 'cycle' ? null : value.next };
        },
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: 'always' as const,
      };
    }),
  });
  const visible = requests.map((query) =>
    query.isSuccess && !query.isFetching && query.data?.digest === digest ? query.data : null,
  );
  const unknown = m.game_product_unknown({}, o);
  const name = (property: string) => pickText(definitions.properties[property]?.labels ?? {}, locale).text;
  const destination = (item: { id: string; label: string }, selection: Picked) =>
    gameVisit(subjectHref(item, locale).href, origin, locale, realm, selection);
  const cell = (title: string, value: ReactNode) => (
    <div className="min-w-0 py-1.5">
      <dt className="text-xs text-muted-foreground first-letter:uppercase">{title}</dt>
      <dd>{value || unknown}</dd>
    </div>
  );
  function facts(product: GameProduct, selection: Picked) {
    const release = product.release;
    const references = (items: NonNullable<GameProduct['release']>['includes']) =>
      items.length
        ? items.map((row) => (
            <a key={row.id} className={link + ' w-full'} href={destination(row, selection)}>
              {row.label} · {row.version ?? unknown}
            </a>
          ))
        : null;
    return (
      <>
        <dl className="row-span-8 grid min-w-0 grid-rows-subgrid divide-y divide-border/70">
          {cell(name('schema:softwareVersion'), release?.version)}
          {cell(
            name('rezics:gameAccessStage'),
            release?.access ? (
              <>
                {stageLabel(release.access.stage, locale)}
                {release.access.end &&
                  ' · ' +
                    (release.access.end < today
                      ? m.game_stage_ended({ day: release.access.end }, o)
                      : m.game_stage_until({ day: release.access.end }, o))}
              </>
            ) : null,
          )}
          {cell(
            m.game_included({}, o),
            product.group === 'addon' ? (
              product.label
            ) : product.items.length ? (
              <>
                {product.items.map(({ label }) => label).join(' · ')}
                {product.incomplete && <p>{m.subject_connections_truncated({}, o)}</p>}
              </>
            ) : null,
          )}
          {cell(
            product.group === 'addon' ? m.game_product_required({}, o) : m.game_product_component({}, o),
            release && (
              <>
                {product.group === 'addon' && (references(release.requires) ?? unknown)}
                {release.includes.length > 0 ? (
                  <>
                    {product.group === 'addon' && <p>{m.game_product_component({}, o)}</p>}
                    {references(release.includes)}
                  </>
                ) : (
                  product.group !== 'addon' && unknown
                )}
              </>
            ),
          )}
          {cell(name('schema:gamePlatform'), release?.platforms.join(' · '))}
          {cell(name('rezics:gameMarket'), release?.markets.join(' · '))}
          {cell(name('rezics:softwareLicense'), release?.licenses.join(' · '))}
          {cell(name('rezics:gameSaveTransfer'), release?.access?.transfer)}
        </dl>
        <div className="flex min-w-0 flex-wrap gap-x-4">
          {release?.sources.map((source) => (
            <a key={source} href={source} className={link} rel="noopener noreferrer nofollow" target="_blank">
              {m.subject_source({}, o)} · {new URL(source).host}
            </a>
          ))}
          {context === candidateContext && !realm && (
            <a className={link} href={subjectViewHref(release ?? product, locale, 'edit')}>
              {m.facts_title({}, o)}
            </a>
          )}
        </div>
      </>
    );
  }
  return (
    <ProductContext value={{ locale, selected, toggle }}>
      <section data-slot="game-comparison" className="@container min-w-0 space-y-2">
        <h2 ref={heading} id={anchor} tabIndex={-1} className="scroll-mt-32 font-semibold">
          {m.game_product_compare({}, o)}
        </h2>
        <p className="text-sm text-muted-foreground">{m.game_product_hint({}, o)}</p>
        {selected.length > 0 && (
          <>
            <div className="grid min-w-0 gap-x-4 @xs:grid-cols-2 @lg:gap-x-6">
              {selected.map(({ item, pages: requested }, index) => {
                const request = requests[index]!;
                const row = visible[index];
                const pages = resolvedCursorPages(requested, row?.cursor);
                const title = row?.label ?? m.game_product_pick({}, o) + ' ' + (index + 1);
                return (
                  <article
                    key={item.statement}
                    className="row-span-11 grid min-w-0 grid-rows-subgrid border-t pt-2 text-sm wrap-anywhere"
                    aria-busy={request.isFetching}
                  >
                    <header className="flex min-w-0 items-center justify-between gap-2">
                      <h3 className="min-w-0 font-semibold">
                        {row ? (
                          <a href={destination(row, item)} className="hover:underline">
                            {title}
                          </a>
                        ) : (
                          title
                        )}
                      </h3>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="ui-touch-target shrink-0"
                        aria-label={m.game_product_remove({ title }, o)}
                        onClick={() => {
                          toggle(item);
                          heading.current?.focus();
                        }}
                      >
                        <X aria-hidden />
                      </Button>
                    </header>
                    {!row ? (
                      request.isFetching ? (
                        <p role="status">{m.candidate_loading({}, o)}</p>
                      ) : (
                        <div>
                          <p role="status">{m.game_release_unknown({}, o)}</p>
                          <Button variant="link" type="button" onClick={() => void request.refetch()}>
                            {m.catalogue_create_retry({}, o)}
                          </Button>
                        </div>
                      )
                    ) : (
                      <>
                        <div className="min-w-0">
                          {(row.choices.length > 1 || (row.choices.length > 0 && !row.release)) && (
                            <ChoiceField
                              wrap
                              aria-label={m.game_choose_release({}, o) + ' · ' + title}
                              items={[
                                { value: '', label: m.game_choose_release({}, o) },
                                ...row.choices.map(({ statement, label }) => ({ value: statement, label })),
                              ]}
                              value={row.release?.statement ?? ''}
                              onValueChange={(release) => change(index, { item, pages, release })}
                            />
                          )}
                          <VisitedPageNavigation
                            locale={locale}
                            section={title}
                            busy={request.isFetching}
                            {...cursorPageNavigation(pages, row.next, (pages) => change(index, { item, pages }))}
                          />
                          {row.release && (
                            <a href={destination(row.release, item)} className={link + ' max-w-full'}>
                              {row.choices.length > 1 ? m.game_reader_open({}, o) : row.release.label}
                            </a>
                          )}
                        </div>
                        {facts(row, item)}
                      </>
                    )}
                  </article>
                );
              })}
            </div>
            <h3 className="text-sm font-medium">{m.game_product_sales({}, o)}</h3>
            <p className="text-sm text-muted-foreground">{m.game_product_receipts({}, o)}</p>
            {context === PAGE_GLOBAL_CONTEXT && !realm && (
              <ProductPrices locale={locale} today={today} items={visible.flatMap((row) => (row ? [row] : []))} />
            )}
          </>
        )}
      </section>
      {children}
    </ProductContext>
  );
}
