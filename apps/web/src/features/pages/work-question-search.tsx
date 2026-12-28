import { useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';

export function WorkQuestionSearch({ value, submit }: { value: string; submit(value: string): void }) {
  return <DirectorySearchField label={m.rating_personal_prefix()} value={value} submit={submit} prefix />;
}

export function DirectorySearchField({
  label,
  value,
  submit,
  prefix = false,
}: {
  label: string;
  value: string;
  submit: (value: string) => void;
  prefix?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const error = useId();
  function search() {
    if (prefix && ([...draft].length > 64 || [...draft.normalize('NFKC')].length > 64)) {
      setInvalid(true);
      field.current?.focus();
      return;
    }
    submit(prefix ? draft : draft.trim());
  }
  // Editors can already own an outer form. A search never submits the draft.
  return (
    <div role="search" aria-label={label} className="max-w-2xl shrink-0">
      <div className="flex min-w-0 gap-2">
        <div className="relative min-w-0 flex-1">
          <Input
            ref={field}
            type="text"
            aria-label={label}
            placeholder={label}
            value={draft}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? error : undefined}
            className={draft || value ? 'h-11 w-full pe-11' : 'h-11 w-full'}
            autoComplete="off"
            maxLength={prefix ? 128 : 256}
            enterKeyHint="search"
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.stopPropagation();
              search();
            }}
            onChange={({ currentTarget }) => {
              const text = currentTarget.value;
              setDraft(text);
              setInvalid(false);
              if (!text) submit('');
            }}
          />
          {(draft || value) && (
            <Button
              type="button"
              aria-label={m.header_search_clear()}
              variant="ghost"
              className="absolute inset-y-0 end-0 size-11"
              onClick={() => {
                setDraft('');
                setInvalid(false);
                submit('');
                field.current?.focus();
              }}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
        <Button
          type="button"
          onClick={search}
          variant="outline"
          className="min-h-11 px-3"
          aria-label={m.search_submit()}
        >
          <Search aria-hidden />
          <span className="max-sm:sr-only">{m.search_submit()}</span>
        </Button>
      </div>
      {invalid && (
        <p role="alert" id={error} className="mt-1 text-sm text-destructive">
          {m.rating_personal_prefix_limit()}
        </p>
      )}
    </div>
  );
}
