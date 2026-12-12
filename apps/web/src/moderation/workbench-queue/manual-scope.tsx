import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { workbenchSearch, type WorkbenchQueueKind, type WorkbenchSearch } from './scope';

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
  const control = 'h-auto min-h-7 w-full max-w-full whitespace-normal break-words';
  return (
    <details className="min-w-0">
      <NativeDisclosureSummary className="min-h-11 w-fit content-center text-base font-semibold">
        {m.moderation_manual_heading()}
      </NativeDisclosureSummary>
      <div className="space-y-4 pt-2">
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const placeId = place.trim();
            if (current() && placeId) onSearch(workbenchSearch({ ...discovery, place: placeId, queue }));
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
              maxLength={128}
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
          <Button type="submit" className={control} disabled={!place.trim()}>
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
