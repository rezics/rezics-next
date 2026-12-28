import { useId, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';

const step = 8;
type Tab = chrome.tabs.Tab;

export function ReaderPage({
  pages,
  current,
  index,
  disabled,
  onSelect,
}: {
  pages: Tab[];
  current: (Tab | undefined)[];
  index: number;
  disabled: boolean;
  onSelect: (page?: Tab) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  const [query, search] = useState('');
  const [offset, move] = useState(0);
  const tab = current[index];
  const label = 'Open page ' + (index + 1);
  const taken = (page: Tab) => page !== tab && current.includes(page);
  const placeholder = pages.length ? 'Choose an HTTPS tab' : 'No available tabs';
  if (!open && pages.length <= step) {
    return (
      <ChoiceField
        label={label}
        value={String(tab?.id ?? '')}
        disabled={disabled || !pages.length}
        items={[
          { value: '', label: placeholder },
          ...pages.map((page) => ({ value: String(page.id), label: page.url, disabled: taken(page) })),
        ]}
        onValueChange={(id) => onSelect(pages.find((page) => String(page.id) === id))}
      />
    );
  }

  const term = query.trim().toLowerCase();
  const matches =
    open && term ? pages.filter((page) => ((page.title ?? '') + ' ' + page.url).toLowerCase().includes(term)) : pages;
  const start = Math.min(offset, Math.floor(Math.max(0, matches.length - 1) / step) * step);
  function select(page?: Tab) {
    if (disabled || (page && taken(page))) return;
    show(false);
    onSelect(page);
  }

  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Button
        ref={trigger}
        id={id}
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        disabled={disabled}
        className="ui-control min-w-0 justify-between font-normal"
        onClick={() => {
          search('');
          move(tab ? Math.floor(pages.indexOf(tab) / step) * step : 0);
          show(true);
        }}
      >
        <bdi className="truncate">{tab?.title || tab?.url || placeholder}</bdi>
        <ChevronDown aria-hidden />
      </Button>
      <ResponsiveDialog
        title={label}
        description={null}
        closeLabel="Close"
        open={open}
        onOpenChange={show}
        finalFocus={() => trigger.current ?? false}
      >
        {open && (
          <div className="workspace-form">
            <Input
              type="search"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              aria-label="Search open pages"
              placeholder="Tab title or address"
              value={query}
              onChange={(event) => {
                search(event.target.value);
                move(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
              }}
            />
            <div className="actions justify-between">
              <small role="status">
                {matches.length
                  ? start + 1 + '–' + Math.min(start + step, matches.length) + ' of ' + matches.length
                  : 'No matching pages.'}
              </small>
              {matches.length > step && (
                <div className="actions">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    className="ui-touch-target"
                    aria-label="Previous pages"
                    disabled={!start}
                    focusableWhenDisabled
                    onClick={() => move(start - step)}
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    className="ui-touch-target"
                    aria-label="Next pages"
                    disabled={start + step >= matches.length}
                    focusableWhenDisabled
                    onClick={() => move(start + step)}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              )}
            </div>
            <div className="source-links grid min-w-0 grid-cols-1 gap-1 px-1" key={start + ':' + query}>
              {matches.slice(start, start + step).map((page) => (
                <Button
                  key={page.id + ':' + page.url}
                  type="button"
                  variant="ghost"
                  aria-pressed={page === tab}
                  className="h-auto min-w-0 justify-start rounded-lg px-3 py-2 text-start whitespace-normal aria-pressed:bg-accent"
                  disabled={disabled || taken(page)}
                  onClick={() => select(page)}
                >
                  <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
                    <strong className="line-clamp-2">
                      #{page.index + 1} · <bdi>{page.title || 'Untitled tab'}</bdi>
                    </strong>
                    <bdi className="font-normal text-muted-foreground">{page.url}</bdi>
                    {taken(page) && <span>Selected as page {current.indexOf(page) + 1}</span>}
                  </span>
                  {page === tab && <Check aria-hidden />}
                </Button>
              ))}
            </div>
            {tab && (
              <Button type="button" className="ui-control" variant="outline" onClick={() => select()}>
                Clear page
              </Button>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </Field>
  );
}
