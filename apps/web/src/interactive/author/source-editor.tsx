import { MAX_INTERACTIVE_FILES } from '@rezics/interactive-web';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { FileUp, FolderOpen } from 'lucide-react';
import { useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { sourceChoices, sourceLimit, sourceText, writeSource, type Workspace } from './source';

export function Choice({
  label,
  items,
  value,
  disabled,
  onChange,
}: {
  label: string;
  items: { value: string; label: string }[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <Select<string, false>
        items={items}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
      >
        <SelectTrigger id={id} className="ui-control min-w-0 max-w-full grow data-[size=default]:h-auto">
          <SelectValue className="min-w-0 whitespace-normal wrap-anywhere" />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                <span className="whitespace-normal wrap-anywhere">{item.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

export function SourceEditor({
  source,
  disabled,
  onChange,
  onImport,
}: {
  source: Workspace;
  disabled: boolean;
  onChange: (source: Workspace) => void;
  onImport: (files: File[], folder: boolean) => void;
}) {
  const [fileName, setFileName] = useState('index.html');
  const single = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const choices = sourceChoices(source);
  const selected = choices.find((item) => item.value === fileName) ?? choices[0]!;
  const code = useMemo(() => sourceText(source, selected.value), [source, selected.value]);
  function read(event: ChangeEvent<HTMLInputElement>) {
    const list = event.currentTarget.files;
    if (!list?.length) return;
    // One over the limit is enough for the importer to reject an oversized folder.
    const files = Array.prototype.slice.call(list, 0, MAX_INTERACTIVE_FILES + 1) as File[];
    event.currentTarget.value = '';
    onImport(files, event.currentTarget === folder.current);
  }
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-muted-foreground">{m.interactive_author_offline()}</p>
      <div className="flex flex-wrap gap-2">
        <input hidden type="file" accept=".html,.htm,.zip" ref={single} onChange={read} />
        <input hidden type="file" multiple {...{ webkitdirectory: '' }} ref={folder} onChange={read} />
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={disabled}
          onClick={() => single.current?.click()}
        >
          <FileUp aria-hidden="true" /> {m.interactive_author_import()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={disabled}
          onClick={() => folder.current?.click()}
        >
          <FolderOpen aria-hidden="true" /> {m.interactive_author_folder()}
        </Button>
      </div>
      {'files' in source ? (
        <Choice
          label={m.interactive_author_files()}
          items={choices}
          value={selected.value}
          disabled={disabled}
          onChange={setFileName}
        />
      ) : (
        <div role="group" aria-label={m.interactive_author_files()} className="flex gap-1" dir="ltr">
          {choices.map(({ value, label }) => (
            <Button
              key={value}
              type="button"
              variant={value === selected.value ? 'secondary' : 'ghost'}
              aria-pressed={value === selected.value}
              className="ui-control"
              onClick={() => setFileName(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      <Textarea
        key={selected.value}
        dir="ltr"
        value={code}
        aria-label={selected.label}
        disabled={disabled}
        maxLength={sourceLimit(source, selected.value)}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        className="field-sizing-fixed h-48 min-w-0 resize-y overflow-auto bg-muted/30 font-mono leading-relaxed md:h-64"
        onChange={(event) => onChange(writeSource(source, selected.value, event.currentTarget.value))}
      />
    </div>
  );
}
