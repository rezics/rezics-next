import { createContext, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { subjectHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import type { RequirementEdition } from '../../game-requirements/read';

type BundleItem = { id: string; label: string };
type DemoPrice = { original: number; current: number };
type Bundle = { title: string; edition: string; items: readonly BundleItem[]; price: DemoPrice };
export type GameDemoBundles = { work: string; basePrice: DemoPrice; bundles: readonly Bundle[] };

/** Supplies synthetic bundle and pricing data only in Storybook. */
export const GameDemoBundlesContext = createContext<GameDemoBundles | null>(null);
const colors = ['#397a69', '#476e91', '#8d6548', '#795c88', '#a17a3b', '#56725b', '#67628c'];

export function GameDemoEditionPanels({
  data,
  editions,
  locale,
  realm,
  href,
}: {
  data: GameDemoBundles;
  editions: RequirementEdition[];
  locale: string;
  realm?: string | undefined;
  href?: string | undefined;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const amount = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const base = editions[0]!;
  const releaseHref = (edition: RequirementEdition) => contextHref(subjectHref(edition, locale).href, realm);
  const actions = (edition: RequirementEdition, title: string, price: DemoPrice) => {
    const added = selected.has(edition.id);
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <a className={buttonVariants({ className: 'ui-control-sm', variant: 'outline', size: 'sm' })} href={releaseHref(edition)}>
          Release details
        </a>
        <div className="flex items-center gap-2 rounded-sm bg-background/65 px-2.5 py-1 text-sm tabular-nums">
          <span className="font-semibold text-primary">{percent.format(price.current / price.original - 1)}</span>
          <del className="text-xs text-muted-foreground">{amount.format(price.original)}</del>
          <span className="font-semibold">{amount.format(price.current)}</span>
        </div>
        <Button
          className="ui-control-sm"
          type="button"
          size="sm"
          aria-label={'Add to demo library: ' + title}
          aria-pressed={added}
          onClick={() =>
            setSelected((current) => {
              const next = new Set(current);
              if (next.has(edition.id)) next.delete(edition.id);
              else next.add(edition.id);
              return next;
            })
          }
        >
          {added ? 'Added to demo library' : 'Add to demo library'}
        </Button>
      </div>
    );
  };
  return (
    <div className="min-w-0">
      <ul data-slot="game-demo-bundles" className="min-w-0 space-y-3">
        <li className="min-w-0 rounded-lg bg-muted/60 p-4">
          <h3 className="text-base font-semibold" lang={base.language}>
            {base.label}
          </h3>
          <div className="mt-2">{actions(base, base.label, data.basePrice)}</div>
        </li>
        {data.bundles.map((bundle) => {
          const edition = editions.find(({ id }) => id === bundle.edition);
          if (!edition) return null;
          return (
            <li key={bundle.edition} className="min-w-0 space-y-2 rounded-lg bg-muted/60 p-3 sm:p-4">
              <div>
                <h3 className="text-base font-semibold">{bundle.title}</h3>
                <p className="text-sm text-muted-foreground">
                  Browse the {bundle.items.length} releases and add-ons in this selection.
                </p>
              </div>
              <ul
                data-slot="game-bundle-track"
                aria-label={bundle.title}
                className="flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain rounded-md bg-background/65 p-1"
              >
                {bundle.items.map((item, index) => (
                  <li key={item.id} className="min-w-0 shrink-0 basis-[5.1rem] md:basis-[calc((100%_-_2rem)/9)]">
                    <a
                      href={contextHref(subjectHref(item, locale).href, realm)}
                      aria-label={item.label}
                      title={item.label}
                      className="block h-11 w-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ backgroundColor: colors[index % colors.length] }}
                    />
                  </li>
                ))}
              </ul>
              {actions(edition, bundle.title, bundle.price)}
            </li>
          );
        })}
      </ul>
      {href ? (
        <div className="text-end">
          <a className={buttonVariants({ className: 'ui-control-sm', variant: 'link', size: 'sm' })} href={href}>
            All editions
          </a>
        </div>
      ) : null}
    </div>
  );
}
