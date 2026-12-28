import { ResourceDetailsDialog } from '../resource-details';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import {
  action,
  DeleteRun,
  fieldLabel,
  PrivateNote,
  RunEditor,
  runLabel,
  summary,
  type RunProps,
} from './progress-fields';
import { fields, markTarget, saveRun, selectRun } from './progress-model';

export const pageSize = 8;

export function usePage(count: number, initialRow = 0) {
  const [page, setPage] = useState(() => Math.floor(Math.max(0, initialRow) / pageSize));
  const last = Math.max(0, Math.ceil(count / pageSize) - 1);
  const current = Math.min(page, last);
  return {
    start: current * pageSize,
    controls:
      last > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={action}
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            {m.library_my_logs_previous()}
          </Button>
          <span role="status" className="text-sm tabular-nums">
            {current + 1} / {last + 1}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={action}
            disabled={current === last}
            onClick={() => setPage(current + 1)}
          >
            {m.library_my_logs_next()}
          </Button>
        </div>
      ) : null,
  };
}

function Marks({ run, session }: RunProps) {
  const id = useId();
  const { start, controls } = usePage(run.targets.length);
  return (
    <>
      <ol start={start + 1} className="divide-y">
        {run.targets.slice(start, start + pageSize).map((mark, index) => (
          <li key={mark.target} className="min-w-0 space-y-2 py-3">
            <Field orientation="horizontal">
              <Checkbox
                id={id + index}
                checked={mark.visited}
                onCheckedChange={() =>
                  session.store.edit(session.book, saveRun(session.book, markTarget(run, mark.target, 'toggle')))
                }
              />
              <FieldLabel htmlFor={id + index}>
                {m.atlas_progress_target({ number: start + index + 1 })} · {m.subject_map_visited()}
              </FieldLabel>
            </Field>
            <PrivateNote run={run} target={mark.target} session={session} />
          </li>
        ))}
      </ol>
      {controls}
    </>
  );
}

export function RunRow({ run, session, href }: RunProps & { href: string | null }) {
  const [inspected, inspect] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { store, book } = session;
  return (
    <li className="min-w-0 space-y-1 py-3 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <strong className="me-auto min-w-0 wrap-anywhere">
          <bdi>{runLabel(run, book.local.runs)}</bdi>
        </strong>
        {href ? (
          <a
            href={href}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: action })}
            onClick={(event) => {
              if (!store.edit(book, selectRun(book, run))) event.preventDefault();
            }}
          >
            {m.atlas_progress_resume()}
          </a>
        ) : null}
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        {fields.map((field) =>
          field !== 'label' && run[field] ? (
            <div key={field} className="flex min-w-0 flex-wrap gap-x-1">
              <dt>{fieldLabel(field)}</dt>
              <dd className="font-medium text-foreground wrap-anywhere">
                <bdi>{run[field]}</bdi>
              </dd>
            </div>
          ) : null,
        )}
      </dl>
      <div className="flex flex-wrap items-center gap-x-3">
        {run.targets.length ? (
          <>
            <Button
              ref={trigger}
              type="button"
              variant="ghost"
              className="ui-control-sm h-auto max-w-full whitespace-normal"
              aria-haspopup="dialog"
              aria-expanded={inspected}
              onClick={() => inspect(true)}
            >
              {summary(run)}
            </Button>
            <ResourceDetailsDialog
              label={runLabel(run, book.local.runs)}
              open={inspected}
              onOpenChange={inspect}
              triggerRef={trigger}
            >
              <Marks run={run} session={session} />
            </ResourceDetailsDialog>
          </>
        ) : (
          <p className="text-muted-foreground">{summary(run)}</p>
        )}
        <div className="ms-auto flex flex-wrap gap-1">
          <RunEditor run={run} session={session} />
          <DeleteRun run={run} session={session} />
        </div>
      </div>
    </li>
  );
}
