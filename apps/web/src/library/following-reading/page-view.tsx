import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRef } from 'react';
import { PageOrderSelect } from '../../features/page-order-select';
import { m } from '../../paraglide/messages.js';
import { originalPageView, type FollowingPageView } from './presentation';

export function FollowingPageTools({
  view,
  change,
  shown,
  total,
  disabled,
}: {
  view: FollowingPageView;
  change: (next: FollowingPageView) => void;
  shown: number;
  total: number;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          ref={input}
          type="search"
          dir="auto"
          autoComplete="off"
          spellCheck={false}
          maxLength={128}
          className="ui-touch-target min-w-0 flex-[1_1_10rem]"
          aria-label={m.following_search_page()}
          placeholder={m.following_search_page()}
          disabled={disabled}
          value={view.query}
          onChange={(event) => change({ ...view, query: event.currentTarget.value })}
        />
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
      </div>
      {view.query || view.order !== 'original' ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
          <p role="status" className="text-muted-foreground">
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
