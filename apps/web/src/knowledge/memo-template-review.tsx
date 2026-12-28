import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Download } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { getLocale } from '../paraglide/runtime.js';
import { OutlineFields } from './blank-outline-fields';
import { outlineCopy } from './blank-outline-copy';
import { roundCopy } from './memo-round-copy';
import { memoDate } from './memo-list';
import { localStamp, templateHeading, type Prompt, type Template } from './memo-template';
import { knowledgeControl } from './workspace';

export type TemplateChoice = {
  fields: Prompt[];
  tasks?: Template['tasks'];
  heading: string;
  tags: string[];
  download: boolean;
};

export function TemplateReview({
  template,
  locale,
  busy,
  back,
  apply,
  notice,
}: {
  template: Template;
  locale: string;
  busy: boolean;
  back: () => void;
  apply: (choice: TemplateChoice) => void;
  notice: string | undefined;
}) {
  const [stamp, setStamp] = useState(() => localStamp());
  const [included, setIncluded] = useState(() => template.fields.map(({ blank }) => blank));
  const [tasks, setTasks] = useState(template.tasks);
  const [tags, setTags] = useState<string[]>([]);
  const start = useRef<HTMLButtonElement>(null);
  const heading = templateHeading(stamp);
  const fields = template.fields.filter((_, i) => included[i]);
  const count = tasks ? tasks.filter((task) => task.selected).length : fields.length;
  const disabled = busy || !count;
  useLayoutEffect(() => {
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Button ref={start} variant="ghost" className={knowledgeControl + ' scroll-mt-40'} onClick={back}>
          <ArrowLeft aria-hidden />
          {m.knowledge_memo_insert_back()}
        </Button>
        {template.source ? (
          <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
            {m.notes_export_saved({ date: memoDate(template.source.savedAt, locale) })}
            <ResourceIdentifier full value={template.source.memoId} label={m.notes_form_id()} />
          </div>
        ) : (
          <bdi>{template.filename}</bdi>
        )}
      </div>
      <label className="flex flex-wrap items-center gap-x-4 gap-y-1 font-medium">
        {m.notes_form_stamp()}
        <Input
          type="datetime-local"
          className="ui-touch-target w-auto min-w-0 max-w-full"
          required
          value={stamp}
          disabled={busy}
          onChange={(e) => setStamp(e.currentTarget.value)}
        />
      </label>
      <p className="text-muted-foreground">{tasks ? roundCopy().help : m.notes_form_help()}</p>
      <fieldset className="border-y border-border py-2" disabled={busy}>
        <legend className="sr-only">{tasks ? m.notes_tasks_title() : m.notes_form_fields()}</legend>
        {heading ? (
          <h3 className="mb-1 text-lg font-semibold tabular-nums" dir="ltr">
            {heading}
          </h3>
        ) : (
          <p role="alert">{m.notes_form_invalid()}</p>
        )}
        {tasks ? (
          <OutlineFields
            outline={{ rows: tasks, step: 'choose' }}
            copy={outlineCopy[getLocale()]}
            disabled={busy}
            change={(next) => setTasks(next.rows)}
          />
        ) : (
          template.fields.map(({ label }, index) => (
            <label key={index} className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox
                checked={!!included[index]}
                disabled={busy}
                onCheckedChange={(value) => setIncluded(included.map((x, i) => (i === index ? value : x)))}
              />
              <bdi className="font-semibold">{label}:</bdi>{' '}
              <span aria-hidden className="text-muted-foreground">
                ___
              </span>
            </label>
          ))
        )}
      </fieldset>
      {!!template.tags.length && (
        <fieldset className="flex flex-wrap items-center gap-2" disabled={busy}>
          <legend className="sr-only">{m.notes_workspace_tags()}</legend>
          <span className="text-muted-foreground">{m.notes_workspace_tags()}</span>
          {template.tags.map((tag) => (
            <Button
              key={tag}
              variant={tags.includes(tag) ? 'secondary' : 'outline'}
              className={knowledgeControl + ' max-w-full'}
              aria-pressed={tags.includes(tag)}
              disabled={busy}
              onClick={() => setTags(tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag])}
            >
              {tags.includes(tag) && <Check aria-hidden />}
              <bdi className="min-w-0 whitespace-normal">{tag}</bdi>
            </Button>
          ))}
        </fieldset>
      )}
      <div className="space-y-1 border-t border-border bg-popover py-2">
        {notice && <p role="status">{notice}</p>}
        <div className="flex flex-wrap items-center justify-between gap-1">
          {tasks ? (
            <span role="status" className="text-muted-foreground">
              {m.notes_tasks_title()} · {count} / {tasks.length}
            </span>
          ) : (
            <Button
              className={knowledgeControl}
              variant="ghost"
              disabled={disabled}
              onClick={() => apply({ fields, heading: '', tags: [], download: true })}
            >
              <Download aria-hidden />
              {m.notes_form_download()}
            </Button>
          )}
          <Button
            className={knowledgeControl}
            disabled={disabled || !heading}
            onClick={() => heading && apply({ fields, tasks, heading, tags, download: false })}
          >
            {m.notes_week_start()}
          </Button>
        </div>
      </div>
    </div>
  );
}
