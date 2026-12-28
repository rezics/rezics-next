import { siteLink } from '../../paths/site-link';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { workbenchSearch, type WorkbenchQueueKind, type WorkbenchSearch } from './scope';

// Realm reports and publication reports have distinct permissions. Only trust an explicit publication address.
function publicationAddress(input: string) {
  const value = input.trim();
  const valid = (key: string | undefined): key is string => !!key && key.length <= 128 && /^[a-z0-9_-]+$/i.test(key);
  if (valid(value)) return { place: value };
  if (!value || typeof window === 'undefined') return;
  const link = siteLink(value, window.location.origin);
  if (!link || link.parts[0] !== 'moderation' || link.search.has('scope') || link.search.has('container')) return;
  const { parts, search } = link;
  const key =
    parts[1] === 'workbench' && parts.length === 2
      ? 'place'
      : parts[1] === 'cases' && parts.length === 3
        ? 'boardId'
        : undefined;
  const place =
    key && search.getAll(key).length === 1
      ? (search.get(key) ?? undefined)
      : parts[1] === 'publication-signals' && parts.length === 3
        ? parts[2]
        : undefined;
  if (valid(place))
    return { place, ...(search.get('publicationKind') === 'review' ? { publicationKind: 'review' } : {}) };
}

/** A known scope is navigation input. Its exact native queue read supplies authority. */
export function ManualModerationScope({
  search,
  onSearch,
  isCurrent,
}: {
  search: WorkbenchSearch;
  onSearch: (search: WorkbenchSearch) => void;
  isCurrent?: () => boolean;
}) {
  const id = useId();
  const [place, setPlace] = useState('');
  const [queue, setQueue] = useState<WorkbenchQueueKind>('reports');
  const current = () => !isCurrent || isCurrent();
  const discovery = {
    directory: true,
    directoryCursor: search.directoryCursor,
    directoryRealm: search.realm,
  };
  const control = 'ui-control w-full';
  const address = publicationAddress(place);
  return (
    <details className="min-w-0 max-w-xl">
      <NativeDisclosureSummary className="ui-control w-fit content-center text-sm font-medium">
        {m.moderation_manual_heading()}
      </NativeDisclosureSummary>
      <div className="space-y-4 pt-2">
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (current() && address) onSearch(workbenchSearch({ ...discovery, ...address, queue }));
          }}
        >
          <div className="min-w-0 space-y-1">
            <label htmlFor={`${id}-place`} className="block text-sm">
              {m.moderation_manual_board()}
            </label>
            <Input
              id={`${id}-place`}
              name="place"
              required
              maxLength={8192}
              aria-invalid={Boolean(place.trim() && !address)}
              value={place}
              onChange={(event) => setPlace(event.target.value)}
              className="min-w-0 w-full max-w-full"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <Field className="min-w-0 space-y-1">
            <FieldLabel htmlFor={`${id}-queue`} className="block text-sm">
              {m.moderation_tabs_label()}
            </FieldLabel>
            <Select
              items={[
                { value: 'reports', label: m.moderation_workbench_queue_reports() },
                { value: 'appeals', label: m.moderation_workbench_queue_appeals() },
                { value: 'resolved', label: m.moderation_workbench_queue_resolved() },
              ]}
              name="queue"
              value={queue}
              onValueChange={(value) => {
                if (value === 'reports' || value === 'appeals' || value === 'resolved') setQueue(value);
              }}
            >
              <SelectTrigger id={`${id}-queue`} className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="reports">{m.moderation_workbench_queue_reports()}</SelectItem>
                  <SelectItem value="appeals">{m.moderation_workbench_queue_appeals()}</SelectItem>
                  <SelectItem value="resolved">{m.moderation_workbench_queue_resolved()}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Button type="submit" className={control} disabled={!address}>
            {m.moderation_manual_open()}
          </Button>
        </form>
        <div className="border-t pt-3">
          <Button
            type="button"
            variant="outline"
            className={control}
            onClick={() => {
              if (current()) onSearch(workbenchSearch({ ...discovery, scope: 'catalogue', queue: 'reports' }));
            }}
          >
            {m.moderation_manual_catalogue()}
          </Button>
        </div>
      </div>
    </details>
  );
}
