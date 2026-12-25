import type { DocumentNode } from '@rezics/document';
import type { NativeContentAdapter } from '@rezics/narrata/content/native';
import type { ReaderController } from '@rezics/narrata/reader';
import { Reader, ReaderSaveStatus, useReader, type ContentSlotProps } from '@rezics/narrata/react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { cn } from '@rezics/ui/utils';
import { ChevronDown, Map, Route } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { renderBookAtlas } from '../books/reader/atlas';
import { bookDisplayAttributes, BookDisplaySettings, useBookDisplay } from '../books/reader/display-settings';
import { dismissReadingDisclosure } from '../books/reader/reader-workspace';
import { DocumentBody } from '../document-body';
import type { Locale } from '../paraglide/runtime';
import '../threads/post-reading.css';
import { StoryAtlasDisclosure, type ConfirmedChoices } from './atlas-choices';
import type { NarrataLanguage } from './book';
import { ReadingHistory } from './reading-history';
import type { NarrataReaderCopy } from './reader-copy';

const readerButton = cn(buttonVariants({ variant: 'outline' }), 'ui-control min-w-0');
const readerClasses = {
  reader: 'grid min-w-0 grid-cols-1 gap-6 wrap-anywhere sm:gap-8',
  heading:
    'grid min-w-0 gap-2 font-work-title text-[1.75rem] leading-tight font-semibold text-balance tracking-tight sm:text-4xl [&_h1]:scroll-mt-[calc(var(--shell-header-height,0px)+1rem)] [&_h1]:focus-visible:outline-ring',
  productTitle: 'font-sans text-sm font-medium tracking-normal text-muted-foreground',
  prose: 'grid min-w-0 grid-cols-1 gap-5 text-lg leading-relaxed empty:hidden',
  subtitle: 'font-work-title text-xl font-semibold',
  choices:
    'grid min-w-0 grid-cols-1 gap-2 [&_legend]:mb-3 [&_legend]:text-sm [&_legend]:font-medium [&_legend]:text-muted-foreground',
  choiceItem: 'grid min-w-0 grid-cols-1 gap-1',
  choice: cn(
    readerButton,
    'w-full justify-start rounded-lg bg-background px-4 py-3 text-start leading-relaxed hover:bg-muted has-checked:border-foreground has-checked:bg-muted',
  ),
  choiceCheck: 'flex items-start gap-3 [&>input]:mt-1 [&>input]:shrink-0',
  reason: 'px-4 pb-1 text-sm leading-relaxed text-muted-foreground',
  submit: cn(buttonVariants(), 'ui-control w-fit'),
  error: 'text-sm text-destructive [&_button]:min-h-11 [&_button]:underline',
};

export function NarrataReaderView({
  controller,
  choices,
  native,
  language,
  onLanguage,
  locale,
  copy,
  disabled = false,
}: {
  controller: ReaderController;
  choices?: ConfirmedChoices | undefined;
  native: NativeContentAdapter<DocumentNode>;
  language: NarrataLanguage;
  onLanguage: (language: NarrataLanguage) => void;
  locale: Locale;
  copy: NarrataReaderCopy;
  disabled?: boolean;
}) {
  const display = useBookDisplay();
  const { screen, phase, save } = useReader(controller);
  const busy = disabled || phase !== 'ready' || (save.status !== 'memory' && save.status !== 'saved');
  const recovery = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase === 'error' && recovery.current?.querySelector('[role=alert]')) {
      recovery.current.querySelector('button')?.focus();
    }
  }, [phase]);
  const headingId = useId();
  useEffect(() => {
    if (!busy && screen?.context.languages?.[0] !== language) void controller.setContext({ languages: [language] });
  }, [busy, controller, language, screen]);
  const slots = useMemo(() => {
    function text({ resolution, context }: ContentSlotProps) {
      return resolution.status === 'ok' && 'text' in resolution.payload ? (
        <bdi lang={context.languages?.[0]}>{resolution.payload.text}</bdi>
      ) : (
        copy.messages.unavailable
      );
    }
    return {
      body(props: ContentSlotProps) {
        const body = native.lookup(props.item, props.context, props.resolution);
        if (!body) return text(props);
        const served = props.context.languages?.[0] === 'zh-Hans' ? 'zh-Hans' : 'en';
        return (
          <div className="post-reading-body min-w-0" lang={served}>
            <DocumentBody
              className="post-reading-document"
              locale={served}
              renderExtension={(occurrence) => {
                const atlas = renderBookAtlas(occurrence);
                if (!atlas) return null;
                // A page can retain presentations from older artifacts after an edition change.
                const source = choices?.artifact === props.context.realization ? choices : undefined;
                return <StoryAtlasDisclosure source={source}>{atlas}</StoryAtlasDisclosure>;
              }}
              visitKey={JSON.stringify([served, body.revision, props.presentation])}
              document={{
                version: 'rezics-document-v1',
                profile: 'blocks',
                doc: { type: 'doc', content: body.blocks.map(({ value }) => value) },
              }}
            />
          </div>
        );
      },
      option: text,
      reference: text,
    };
  }, [copy, native, choices]);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-6 sm:gap-9">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2" onKeyDown={dismissReadingDisclosure}>
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium wrap-anywhere">
          {copy.language}
          <NativeSelect
            className="max-w-full"
            disabled={busy}
            value={language}
            onChange={(event) => onLanguage(event.target.value === 'zh-Hans' ? 'zh-Hans' : 'en')}
          >
            <NativeSelectOption value="en" lang="en">
              English
            </NativeSelectOption>
            <NativeSelectOption value="zh-Hans" lang="zh-Hans">
              简体中文
            </NativeSelectOption>
          </NativeSelect>
        </label>
        <BookDisplaySettings {...display} locale={locale} />
      </div>
      <div
        className="book-reading-display min-w-0"
        {...bookDisplayAttributes(display.display)}
        onFocus={(event) => {
          // Narrata focuses the new passage without scrolling after checkout or a choice.
          if (event.target.id === headingId) event.target.scrollIntoView({ block: 'start', behavior: 'instant' });
        }}
      >
        <Reader
          headingId={headingId}
          controller={controller}
          slots={slots}
          messages={copy.messages}
          classes={readerClasses}
          showNavigation={false}
          showPath={false}
          showState={false}
          disabled={disabled}
        />
      </div>
      {screen ? (
        <footer className="grid min-w-0 grid-cols-1 gap-3 border-t pt-4">
          {screen.book.view.interaction.kind === 'finished' ? (
            <div className="grid gap-1 text-sm">
              <strong>{copy.ending}</strong>
              {screen.book.view.history.length > 1 ? <p>{copy.tryAnother}</p> : null}
            </div>
          ) : null}
          <ReadingHistory controller={controller} screen={screen} copy={copy} disabled={busy} />
          <div ref={recovery}>
            <ReaderSaveStatus
              controller={controller}
              messages={copy.messages}
              disabled={disabled}
              className="text-sm text-muted-foreground [&_button]:min-h-11 [&_button]:font-medium [&_button]:text-foreground [&_button]:underline [&_[role=alert]]:text-destructive"
            />
          </div>
        </footer>
      ) : null}
    </div>
  );
}

/** Map contents mount only while expanded and permitted by the current save and edition. */
export function ReadingMaps({ copy, route, full }: { copy: NarrataReaderCopy; route: ReactNode; full: ReactNode }) {
  const [selected, setSelected] = useState<'route' | 'full'>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();
  const disclosure = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = disclosure.current;
    if (!element || !selected) return;
    // The graph can arrive after the disclosure has expanded beneath the passage.
    const observer = new ResizeObserver(() => {
      if (!element.querySelector('section')) return;
      observer.disconnect();
      const bounds = element.getBoundingClientRect();
      if (bounds.top < window.innerHeight && bounds.bottom > window.innerHeight) {
        element.scrollIntoView({ block: 'start' });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [selected]);
  if (!route && !full) return null;
  const current = selected === 'route' ? route : selected === 'full' ? full : null;
  const toggle = (kind: 'route' | 'full') => {
    const Icon = kind === 'route' ? Route : Map;
    return (
      <Button
        type="button"
        variant="ghost"
        className="ui-control gap-2 text-start"
        aria-expanded={selected === kind && !!current}
        aria-controls={panelId}
        onClick={(event) => {
          opener.current = event.currentTarget;
          setSelected(selected === kind ? undefined : kind);
        }}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {copy[kind]}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-aria-expanded/button:rotate-180" />
      </Button>
    );
  };
  return (
    <div
      ref={disclosure}
      className="grid min-w-0 grid-cols-1 gap-3 scroll-mt-4"
      onKeyDown={(event) => {
        if (
          !current ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.key !== 'Escape' ||
          !(event.target instanceof Element) ||
          !event.currentTarget.contains(event.target) ||
          event.target.closest('input, [role="combobox"], [role="dialog"]')
        )
          return;
        event.preventDefault();
        setSelected(undefined);
        opener.current?.focus();
      }}
    >
      <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-wrap gap-x-2">
        {route ? toggle('route') : null}
        {full ? toggle('full') : null}
      </div>
      <div id={panelId} hidden={!current} className="min-w-0">
        {current}
      </div>
    </div>
  );
}
