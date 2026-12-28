import { GitBranch, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { readChoice } from '@rezics/narrata';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { hostedBookNative, hostedOutlineWindowNative } from '../studio/hosted-actions';
import type { HostedOwnerBinding } from '../studio/hosted-contract';
import { authorCopy } from '../studio/narrata-author-copy';
import { OptionPicker, PageActions, TitleRow, useTitlePages, type PickedOption } from '../studio/narrata-book-picker';
import { createDraftSource, type DraftSource } from '../studio/narrata-draft';
import { useAtlasSession } from './reader-session';
import { currentAtlasSession } from './session-snapshot';

type Book = { id: string; title: string; source: DraftSource };

function library(locale: Locale, identity: string) {
  const current = () => currentAtlasSession().identity === identity;
  let binding: HostedOwnerBinding | undefined;
  return async (cursor: string | null, signal: AbortSignal) => {
    const { reader } = currentAtlasSession();
    if (!reader || !current()) throw new Error('Atlas visit ended');
    const result = await hostedBookNative.listOwn(reader, cursor, signal, binding);
    if (!current() || !result.ok || result.value.viewer.accountId !== reader)
      throw new Error('Book inventory unavailable');
    const { items, nextCursor, viewer, scope } = result.value;
    binding = { scope, viewer };
    return {
      nextCursor,
      items: items.map((item) => ({
        id: item.catalogueId,
        title:
          item.title?.trim() ||
          m.studio_books_open({ id: new Date(item.createdAt).toLocaleString(locale) }, { locale }),
        source: createDraftSource({
          locale,
          viewer,
          current,
          outline: { catalogueId: item.catalogueId, revision: item.headRevisionId, native: hostedOutlineWindowNative },
        }),
      })),
    };
  };
}

/** Atlas stores only the stable reference. Recover private wording after the author selects its Book. */
function CurrentChoice({
  book,
  value,
  choose,
  locale,
}: {
  book: Book;
  value: string;
  choose: (item: PickedOption) => void;
  locale: Locale;
}) {
  const [label, setLabel] = useState<string>();
  useEffect(() => {
    if (!value.startsWith('picked:')) return;
    const [id, optionId] = value.slice('picked:'.length).split('/');
    if (!id || !optionId) return;
    const request = new AbortController();
    const { signal } = request;
    async function read() {
      const chapter = await book.source.chapter(id!, null, signal);
      const { body } = await book.source.read(chapter, signal, true);
      const option = body.doc.content
        ?.flatMap((node) => readChoice(node)?.options ?? [])
        .find((option) => option.id === optionId);
      if (option && !signal.aborted) setLabel(chapter.title + ' · ' + option.label);
    }
    void read().catch(() => {});
    return () => request.abort();
  }, [book, value]);
  if (!label) return null;
  return <TitleRow label={label} detail={authorCopy[locale].linked} onClick={() => choose({ key: value, label })} />;
}

function BookPicker({
  locale,
  identity,
  choose,
  value,
}: {
  locale: Locale;
  identity: string;
  choose: (option: PickedOption) => void;
  value: string | undefined;
}) {
  const read = useMemo(() => library(locale, identity), [identity, locale]);
  const pages = useTitlePages(read);
  const [book, open] = useState<Book>();
  const words = authorCopy[locale];
  const select = (item: PickedOption) => {
    if (book && currentAtlasSession().identity === identity)
      choose({ ...item, label: book.title + ' · ' + item.label });
  };
  return (
    <div data-private-writing className="grid min-w-0 gap-2 text-sm">
      {book ? (
        <>
          <Button
            type="button"
            variant="link"
            className="ui-control h-auto justify-self-start px-0 whitespace-normal wrap-anywhere"
            onClick={() => open(undefined)}
          >
            {book.title}
          </Button>
          {value ? <CurrentChoice book={book} value={value} locale={locale} choose={select} /> : null}
          <OptionPicker atlas source={book.source} locale={locale} choose={select} />
        </>
      ) : (
        <>
          <p>{words.books}</p>
          <div className="grid max-h-72 min-w-0 divide-y overflow-auto">
            {pages.items.map((item) => (
              <TitleRow key={item.id} label={item.title} onClick={() => open(item)} />
            ))}
          </div>
          {!pages.items.length && !pages.pending && !pages.more && !pages.error ? <p>{words.noBooks}</p> : null}
          <PageActions locale={locale} pages={pages} more={words.moreBooks} />
        </>
      )}
    </div>
  );
}

function ChoiceDialog({
  value,
  choose,
  close,
  focus,
}: {
  value: string | undefined;
  choose: (choice: PickedOption) => void;
  close: () => void;
  focus: () => HTMLElement | false;
}) {
  const session = useAtlasSession();
  const [identity] = useState(session.identity);
  const locale = getLocale();
  const words = authorCopy[locale];
  return (
    <ResponsiveDialog
      open
      title={words.select}
      description={words.atlasHelp}
      closeLabel={m.editor_cancel()}
      finalFocus={focus}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      {identity === session.identity ? (
        <BookPicker locale={locale} identity={identity} value={value} choose={choose} />
      ) : (
        <p role="alert">{words.unavailable}</p>
      )}
    </ResponsiveDialog>
  );
}

export function AtlasChoiceField({
  value,
  change,
}: {
  value: string | undefined;
  change: (key: string | undefined) => void;
}) {
  const [selected, remember] = useState<PickedOption>();
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const words = authorCopy[getLocale()];
  const close = () => {
    show(false);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) trigger.current?.focus();
    });
  };
  return (
    <div className="grid min-w-0 content-start gap-1 text-sm">
      <span>{m.atlas_reader_choice()}</span>
      <div className="flex min-w-0 items-start gap-1">
        <Button
          type="button"
          ref={trigger}
          variant="outline"
          aria-haspopup="dialog"
          onClick={() => show(true)}
          className="ui-control h-auto min-w-0 flex-1 justify-start py-2 text-start whitespace-normal wrap-anywhere"
        >
          <GitBranch aria-hidden />
          <span className="min-w-0">
            {value ? (selected?.key === value ? selected.label : words.linked) : words.select}
          </span>
        </Button>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            aria-label={words.removeLink}
            onClick={() => {
              remember(undefined);
              change(undefined);
              trigger.current?.focus();
            }}
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
      {value ? (
        <p className="text-xs text-muted-foreground">{value.startsWith('picked:') ? words.exact : words.any}</p>
      ) : null}
      {open ? (
        <ChoiceDialog
          value={value}
          focus={() => trigger.current ?? false}
          close={close}
          choose={(item) => {
            remember(item);
            change(item.key);
            close();
          }}
        />
      ) : null}
    </div>
  );
}
