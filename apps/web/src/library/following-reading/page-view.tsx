import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useMemo, useRef } from 'react';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { PageOrderSelect } from '../../features/page-order-select';
import { m } from '../../paraglide/messages.js';
import { originalPageView, type FollowingPageView } from './presentation';

export function FollowingPageTools({
  view,
  current,
  change,
  shown,
  total,
  disabled,
}: {
  view: FollowingPageView;
  current: () => boolean;
  change: (next: FollowingPageView) => void;
  shown: number;
  total: number;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const callbacks = useRef({ isCurrent: current, change, view });
  callbacks.current = { isCurrent: current, change, view };
  const label = m.following_search_page();
  const scopeLabel = m.library_nav_following();
  const preset = useMemo(
    () =>
      disabled
        ? null
        : {
            isCurrent: () => callbacks.current.isCurrent(),
            list: {
              label,
              scopeLabel,
              placeholder: label,
              maxLength: 128,
              query: view.query,
              onSubmit(query: string) {
                const latest = callbacks.current;
                if (latest.isCurrent()) latest.change({ ...latest.view, query });
              },
            },
          },
    [disabled, label, scopeLabel, view.query],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const sortable = total > 1;
  if (inHeader && !sortable && !view.query && view.order === 'original') return null;
  return (
    <div className={inHeader ? 'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1' : 'min-w-0 space-y-2'}>
      <div className={inHeader ? 'order-last ms-auto min-w-0' : 'flex min-w-0 flex-wrap items-center gap-2'}>
        {!inHeader && (
          <Input
            ref={input}
            type="search"
            dir="auto"
            autoComplete="off"
            spellCheck={false}
            maxLength={128}
            className="ui-touch-target min-w-0 flex-[1_1_10rem]"
            aria-label={label}
            placeholder={m.rw_collections_find()}
            disabled={disabled}
            value={view.query}
            onChange={(event) => change({ ...view, query: event.currentTarget.value })}
          />
        )}
        {sortable && (
          <PageOrderSelect
            compact
            label={m.rw_collections_page_order()}
            value={view.order}
            orders={[
              { value: 'original', label: m.rw_collections_original() },
              { value: 'title', label: m.subject_credit_name_asc() },
              { value: 'title-desc', label: m.subject_credit_name_desc() },
            ]}
            onChange={(order) => change({ ...view, order })}
          />
        )}
      </div>
      {view.query || view.order !== 'original' ? (
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 text-sm">
          <p role="status" className="min-w-0 wrap-anywhere text-muted-foreground">
            {inHeader && view.query && <bdi className="me-2 wrap-anywhere font-medium">{view.query}</bdi>}
            {shown ? m.favorites_filter_count({ shown, total }) : m.thread_saved_discussions_no_matches()}
          </p>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ui-control-sm"
            disabled={disabled}
            onClick={() => {
              input.current?.focus();
              change(originalPageView);
            }}
          >
            {m.favorites_filter_clear()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
