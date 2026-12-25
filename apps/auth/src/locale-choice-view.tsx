import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Globe } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { AuthButton } from './button';
import { localeNames } from './locale-choice';
import { applyDocumentLocale, useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import { isLocale, locales, type Locale } from './paraglide/runtime.js';

export function LocaleChoice() {
  const locale = useInterfaceLocale();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Locale>();
  const [feedback, setFeedback] = useState<'saved' | 'temporary' | 'unsupported'>();
  const trigger = useRef<HTMLButtonElement>(null);
  const status = useId();
  const label = m.auth_locale_label();
  const title = label + ' · ' + localeNames[locale];

  function changeOpen(next: boolean) {
    setDraft(undefined);
    setOpen(next);
  }

  useEffect(() => {
    const clear = () => {
      changeOpen(false);
      setFeedback(undefined);
    };
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', clear);
    return () => {
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', clear);
    };
  }, []);

  return (
    <>
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger
          render={
            <AuthButton
              ref={trigger}
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={title}
              title={title}
              aria-describedby={status}
            />
          }
        >
          <Globe aria-hidden="true" className="size-5" />
        </PopoverTrigger>
        <PopoverContent
          align="end"
          finalFocus={trigger}
          className="w-72 max-w-[calc(100vw-2rem)] max-h-[var(--available-height)] overflow-y-auto overscroll-contain gap-3"
        >
          <PopoverTitle className="flex flex-wrap items-baseline justify-between gap-2">
            {label}
            <span lang={locale} className="text-sm text-muted-foreground">
              {localeNames[locale]}
            </span>
          </PopoverTitle>
          <RadioGroup
            aria-label={label}
            value={draft ?? locale}
            onValueChange={(value) => {
              if (isLocale(value)) setDraft(value);
            }}
            className="grid-cols-2 gap-1"
          >
            {locales.map((value) => (
              <label
                key={value}
                lang={value}
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 wrap-anywhere hover:bg-muted has-[[aria-checked=true]]:bg-muted has-[[aria-checked=true]]:font-semibold"
              >
                <RadioGroupItem value={value} lang={value} />
                {localeNames[value]}
              </label>
            ))}
          </RadioGroup>
          <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
            <AuthButton variant="ghost" onClick={() => changeOpen(false)}>
              {m.auth_locale_cancel()}
            </AuthButton>
            <AuthButton
              disabled={!draft || draft === locale}
              onClick={() => {
                if (!draft || draft === locale) return;
                setFeedback(applyDocumentLocale(draft));
                changeOpen(false);
              }}
            >
              {m.auth_locale_apply()}
            </AuthButton>
          </div>
        </PopoverContent>
      </Popover>
      <p
        id={status}
        role={feedback === 'unsupported' ? 'alert' : 'status'}
        className={!feedback || feedback === 'saved' ? 'sr-only' : 'w-full text-end text-sm wrap-anywhere'}
      >
        {feedback === 'temporary'
          ? m.auth_locale_temporary()
          : feedback === 'saved'
            ? m.auth_locale_saved()
            : feedback === 'unsupported'
              ? m.auth_locale_unsupported()
              : null}
      </p>
    </>
  );
}
