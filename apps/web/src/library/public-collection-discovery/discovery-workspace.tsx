import { CatalogueName } from '../library-identity-fields';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode, Ref } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { PageHeading } from '../../shell/page-heading';
import { collectionPresentationChoices } from '../../shell/collection-presentation';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { PublicCollectionDirectorySelection } from '../../search/contracts/collection-directory';

export function PublicCollectionDiscoveryWorkspace({
  locale,
  selection,
  curator,
  headingRef,
  start,
  results,
  refinement,
  filterPanel,
  resultRegion,
  onSelect,
}: {
  locale: string;
  selection: PublicCollectionDirectorySelection;
  curator: ReactNode;
  start?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
  results: ReactNode;
  refinement: ReactNode;
  filterPanel: Ref<HTMLDetailsElement>;
  resultRegion: Ref<HTMLElement>;
  onSelect: (next: PublicCollectionDirectorySelection) => void;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const order = selection.order ?? 'recent';
  const kind = collectionPresentationChoices(locale).find(({ value }) => value === selection.presentationKind)?.label;
  const applied = (
    [
      [m.collection_discovery_kind_label({}, options), kind ?? selection.presentationKind],
      [m.collection_discovery_curator_label({}, options), curator],
      [
        m.collection_discovery_subject_label({}, options),
        selection.subject && <CatalogueName id={selection.subject} />,
      ],
    ] as const
  ).filter(([, value]) => value);
  return (
    <article className="mx-auto w-full min-w-0 max-w-6xl [overflow-wrap:anywhere]">
      <div className="mb-4">
        {start ?? (
          <PageHeading ref={headingRef} tabIndex={-1}>
            {m.collection_discovery_heading({}, options)}
          </PageHeading>
        )}
      </div>
      <ListToolbar
        label={m.collection_discovery_heading({}, options)}
        className="peer grid grid-cols-2 items-start gap-x-2 border-y border-border"
        filters={
          <details
            ref={filterPanel}
            className="group/filters col-span-full row-start-1 min-w-0"
            data-slot="public-collection-discovery-refine-region"
          >
            <NativeDisclosureSummary className="ui-control flex w-fit max-w-1/2 cursor-pointer items-center gap-2 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
              <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              {m.collection_filters({}, options)}
              <ChevronDown
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground group-open/filters:rotate-180"
              />
            </NativeDisclosureSummary>
            <div className="col-span-full min-w-0 border-t border-border/60 py-4">
              <div className="max-w-3xl">{refinement}</div>
            </div>
          </details>
        }
        sort={
          <div className="col-start-2 row-start-1 flex min-w-0 justify-end">
            <SortMenu
              label={m.collection_discovery_order_label({}, options)}
              value={order}
              options={[
                { value: 'recent', label: m.collection_discovery_order_recent({}, options) },
                { value: 'popular', label: m.collection_discovery_order_popular({}, options) },
              ]}
              onValueChange={(order) => onSelect({ ...selection, order })}
              closeOnNavigation
            />
          </div>
        }
      />
      {applied.length ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-b py-2 text-sm peer-has-[>details[open]]:hidden">
          <dl
            data-slot="public-collection-discovery-applied-context"
            className="flex min-w-0 flex-wrap gap-x-4 gap-y-2"
          >
            {applied.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ui-touch-target ms-auto"
            onClick={() => onSelect({ order })}
          >
            {m.collection_filter_clear({}, options)}
          </Button>
        </div>
      ) : null}
      <section
        ref={resultRegion}
        tabIndex={-1}
        aria-label={m.collection_discovery_heading({}, options)}
        data-slot="public-collection-discovery-result-region"
        className="min-w-0 space-y-5"
      >
        {results}
      </section>
    </article>
  );
}
