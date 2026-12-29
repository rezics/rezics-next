import { ASSET_QUERY_LIMIT, ASSET_SELECTION_LIMIT, type AssetBucket, type AssetSelection } from '@rezics/composition';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { useRouter } from '@tanstack/react-router';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useCriteriaQuery } from '../../search/header-search/criteria-query';
import { ZoneDrawer } from '../../shell/zone-panels';
import { assetFilter, assetPath, bucketLabel, currentTool, pickBucket, type AssetScope } from './model';

export function AssetQuery({ scope }: { scope: AssetScope }) {
  const router = useRouter();
  const query = scope.selection.query ?? '';
  const [draft, setDraft] = useState(query);
  const label = m.zone_asset_search();
  const phone = useIsMobile();
  const { form, inHeader } = useCriteriaQuery({
    query,
    label,
    compactPlaceholder: phone ? m.search_submit() : label,
    scopeLabel: scope.name,
    maxLength: ASSET_QUERY_LIMIT,
    onChange: setDraft,
  });
  return (
    <form
      ref={form}
      role="search"
      aria-label={label}
      hidden={inHeader}
      className="mb-3 flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const next = assetFilter(
          scope.selection,
          'query',
          draft
            .trim()
            .replace(/[\u0000-\u001f\u007f]/gu, ' ')
            .slice(0, ASSET_QUERY_LIMIT),
        );
        void router.navigate({ href: scope.href(next) });
      }}
    >
      {!inHeader && (
        <>
          <Input
            value={draft}
            name="q"
            aria-label={label}
            placeholder={label}
            maxLength={ASSET_QUERY_LIMIT}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit" size="icon" aria-label={m.search_submit()}>
            <Search aria-hidden />
          </Button>
        </>
      )}
    </form>
  );
}

type CheckGroup = 'formats' | 'licenses';
function options(active: string[], values: AssetBucket[]) {
  const missing = active.filter((id) => !pickBucket(values, id)).map((id) => ({ id, label: id }));
  return [...missing, ...values] as AssetBucket[];
}
function Checks({
  title,
  items,
  selected = [],
  change,
}: {
  title: string;
  items: AssetBucket[];
  selected?: string[] | undefined;
  change: (values: string[]) => void;
}) {
  const rows = options(selected, items);
  if (!rows.length) return null;
  const limited = selected.length >= ASSET_SELECTION_LIMIT;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      <div className={rows.every((x) => x.label.length <= 7) ? 'grid grid-cols-2 gap-x-4' : 'grid'}>
        {rows.map(({ label, id, count }) => {
          const on = selected.includes(id);
          return (
            <label
              key={id}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-accent has-disabled:opacity-50"
            >
              <Checkbox
                checked={on}
                disabled={!on && limited}
                aria-label={label}
                onCheckedChange={(checked) =>
                  change(checked ? [...selected, id] : selected.filter((value) => value !== id))
                }
              />
              <span className="wrap-anywhere">{label}</span>
              {count !== undefined && (
                <span className="ms-auto text-xs text-muted-foreground tabular-nums">{count}</span>
              )}
            </label>
          );
        })}
      </div>
      {limited && (
        <p role="status" className="text-xs text-muted-foreground">
          {m.zone_asset_filter_limit({ count: ASSET_SELECTION_LIMIT })}
        </p>
      )}
    </fieldset>
  );
}
function choice(item: AssetBucket) {
  return item.count === undefined ? bucketLabel(item) : bucketLabel(item) + ' · ' + item.count;
}
const identity = (item: NonNullable<AssetSelection['compatibleWith']>) =>
  JSON.stringify([item.id, item.versionConstraint]);

export function AssetFilters({ scope, close }: { scope: AssetScope; close?: () => void }) {
  const router = useRouter();
  const { selection, facets, href } = scope;
  const [draft, set] = useState(selection);
  const check = (key: CheckGroup) => (values: string[]) => set(assetFilter(draft, key, values));
  const targets = facets.compatibility;
  const target = draft.compatibleWith && identity(draft.compatibleWith);
  const any = { value: '', label: m.search_kind_navigation_all() };
  return (
    <form
      className={cn('grid min-w-0 gap-4 px-1', close && 'pt-4')}
      aria-label={m.search_filters()}
      onSubmit={(event) => {
        event.preventDefault();
        close?.();
        void router.navigate({ href: href(draft) });
      }}
    >
      <p className="text-xs leading-5 text-muted-foreground">{m.zone_asset_filter_version()}</p>
      <Checks
        title={m.asset_search_format()}
        items={facets.formats}
        selected={draft.formats}
        change={check('formats')}
      />
      <Checks
        title={m.asset_search_licence()}
        items={facets.licenses}
        selected={draft.licenses}
        change={check('licenses')}
      />
      {(targets.length > 0 || target) && (
        <ChoiceField
          label={m.zone_asset_detail_compatible()}
          wrap
          items={[
            any,
            ...targets.map((row) => ({ value: identity(row), label: choice(row) })),
            ...(target && !targets.some((row) => identity(row) === target)
              ? [{ value: target, label: m.zone_asset_detail_compatible() }]
              : []),
          ]}
          value={target ?? ''}
          onValueChange={(value) => {
            const entry = targets.find((row) => identity(row) === value);
            set(
              assetFilter(
                draft,
                'compatibleWith',
                entry
                  ? { id: entry.id, ...(entry.versionConstraint && { versionConstraint: entry.versionConstraint }) }
                  : undefined,
              ),
            );
          }}
        />
      )}
      {!scope.creator && (facets.authors.length > 0 || draft.author) && (
        <ChoiceField
          label={m.zone_asset_creators()}
          wrap
          items={[
            any,
            ...facets.authors.map((row) => ({ value: row.id, label: choice(row) })),
            ...(draft.author && !pickBucket(facets.authors, draft.author)
              ? [{ value: draft.author, label: m.zone_asset_creators() }]
              : []),
          ]}
          value={draft.author ?? ''}
          onValueChange={(id) => set(assetFilter(draft, 'author', id))}
        />
      )}
      {(facets.truncated?.length || facets.total === undefined) && (
        <p className="text-xs text-muted-foreground">{m.zone_asset_filter_partial()}</p>
      )}
      <div
        className={cn(
          'sticky z-10 flex flex-wrap items-center gap-2 bg-background py-3',
          close ? 'bottom-0 justify-end border-t' : 'order-first top-0 justify-between border-b',
        )}
      >
        <Button
          type="button"
          variant="ghost"
          className="ui-touch-target"
          onClick={() => {
            const next = { ...draft };
            delete next.formats;
            delete next.licenses;
            delete next.compatibleWith;
            if (!scope.creator) delete next.author;
            set(next);
          }}
        >
          {m.collection_filter_clear()}
        </Button>
        <Button type="submit" className="ui-touch-target">
          {m.collection_filter_apply()}
        </Button>
      </div>
    </form>
  );
}
export function AssetFilterTrigger({ scope }: { scope: AssetScope }) {
  const { formats, licenses, compatibleWith, author } = scope.selection;
  const n =
    (formats?.length ?? 0) + (licenses?.length ?? 0) + Number(!!compatibleWith) + Number(!!author && !scope.creator);
  return (
    <ZoneDrawer
      side="right"
      label={m.search_filters()}
      trigger={
        <Button variant="outline" className="ui-touch-target">
          <SlidersHorizontal aria-hidden />
          {m.search_filters()}
          {n > 0 && <span className="tabular-nums">{n}</span>}
        </Button>
      }
    >
      {(close) => <AssetFilters scope={scope} close={close} />}
    </ZoneDrawer>
  );
}

export function ActiveCriteria({ scope, clear }: { scope: AssetScope; clear: boolean }) {
  const { selection: s, facets, href } = scope;
  const chips: { label: string; href: string }[] = [];
  function add(label: string, next: AssetSelection) {
    chips.push({ label, href: href(next) });
  }
  if (s.query) add(s.query, assetFilter(s, 'query', undefined));
  if (s.channel) add(currentTool(scope)?.label ?? m.zone_asset_channels(), assetFilter(s, 'channel', undefined));
  if (s.category)
    add(assetPath(scope).at(-1)?.label ?? m.zone_asset_categories(), assetFilter(s, 'category', undefined));
  if (s.author && !scope.creator)
    add(pickBucket(facets.authors, s.author)?.label ?? m.zone_asset_creators(), assetFilter(s, 'author', undefined));
  for (const key of ['formats', 'licenses'] as const) {
    for (const item of s[key] ?? [])
      add(
        pickBucket(facets[key], item)?.label ?? item,
        assetFilter(
          s,
          key,
          s[key]?.filter((x) => x !== item),
        ),
      );
  }
  if (s.compatibleWith) {
    const entry = facets.compatibility.find((row) => identity(row) === identity(s.compatibleWith!));
    add(entry ? bucketLabel(entry) : m.zone_asset_detail_compatible(), assetFilter(s, 'compatibleWith', undefined));
  }
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map(({ label, href }) => (
        <a
          key={href}
          href={href}
          aria-label={m.zone_asset_filter_remove({ name: label })}
          className="ui-touch-target inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md bg-muted px-2 text-sm break-all hover:bg-accent hover:underline"
        >
          {label}
          <X aria-hidden className="size-3.5 shrink-0" />
        </a>
      ))}
      {clear && chips.length > 1 && (
        <a
          className="ui-touch-target inline-flex items-center px-1 text-sm text-muted-foreground hover:underline"
          href={href({ node: s.node })}
        >
          {m.collection_filter_clear()}
        </a>
      )}
    </div>
  );
}
