import type { EditorView } from '@codemirror/view';
import { fromMarkdown } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, ChevronRight, FolderOpen } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { fileLinks, type FileLink } from './file-links.ts';
import { useManuscriptList } from './manuscript-list.ts';
import type { PreviewPosition } from './manuscript-navigation.ts';
import { excerpt } from './preview-excerpt.ts';
import { PassageNavigation } from './passage-navigation.tsx';
import { ReferenceText } from './reference-text.tsx';

function collect(
  editor: EditorView,
  preview: PreviewPosition | null,
  links: FileLink[] | 'all',
): { items: FileLink[]; scope: string; failed?: boolean } {
  const { doc, selection } = editor.state;
  // Live Preview may still be painting an older, longer draft after a cut.
  const at = preview && preview.at <= doc.length ? preview.at : doc.lineAt(selection.main.head).from;
  const { from, to } = excerpt(doc, at, preview?.at === at && preview.previous);
  const scope =
    from || to < doc.length ? 'Excerpt · lines ' + doc.lineAt(from).number + '–' + doc.lineAt(to - 1).number : '';
  if (links !== 'all') return { items: links, scope };
  try {
    const { items } = fileLinks(fromMarkdown(doc.sliceString(from, to).replace(/^\uFEFF/u, '')).doc);
    return { items, scope };
  } catch {
    return { items: [], scope, failed: true };
  }
}

function Location({ link }: { link: FileLink }) {
  return (
    <bdi dir="ltr" className="font-mono text-sm wrap-anywhere whitespace-pre-wrap">
      {link.path}
      {link.fragment && <strong>#{link.fragment}</strong>}
    </bdi>
  );
}

function Review({ link, choose }: { link: FileLink; choose: RefObject<HTMLButtonElement | null> }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [source, setSource] = useState<string>();
  const [revision, setRevision] = useState(0);
  useLayoutEffect(() => {
    if (!reading) choose.current?.focus();
  }, [choose, reading]);

  async function read(file: File) {
    setSource(undefined);
    setError('');
    if (file.name !== link.name) {
      const chosen = file.name.replace(/[\p{Cc}\p{Cf}]/gu, '�');
      setError('You chose “' + chosen + '”. Choose “' + link.name + '” instead.');
      return;
    }
    if (file.size > 1_048_576) {
      setError('This file is over 1 MiB. Choose a smaller Markdown file.');
      return;
    }
    setReading(true);
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (text.includes('\0')) throw new Error();
      setRevision((n) => n + 1);
      setSource(text.replace(/\r\n?/g, '\n'));
    } catch {
      setError('Could not read this file. Choose a UTF-8 Markdown file.');
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <div className="flex max-h-[30dvh] shrink-0 flex-wrap items-center justify-between gap-2 overflow-auto border-y py-2">
        <div className="min-w-0 flex-[1_1_13rem] wrap-anywhere">
          <p className="font-semibold">
            <span className="font-normal text-muted-foreground">Requested · </span>
            <bdi>{link.label}</bdi>
          </p>
          <Location link={link} />
        </div>
        <input
          ref={input}
          type="file"
          disabled={reading}
          accept=".md,.markdown"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void read(file);
          }}
        />
        <Button
          className="ui-control"
          ref={choose}
          disabled={reading}
          variant={source === undefined ? 'default' : 'outline'}
          onClick={() => input.current?.click()}
        >
          <FolderOpen aria-hidden />
          {source === undefined ? 'Choose file…' : 'Choose again…'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="wrap-anywhere text-destructive">
          {error}
        </p>
      )}
      {source === undefined ? (
        <p role="status" className="text-muted-foreground">
          {reading
            ? 'Reading file…'
            : 'Check the folder in the file picker. The editor can only check the filename. Choose one UTF-8 Markdown file up to 1 MiB to read without changing your draft.'}
        </p>
      ) : (
        <>
          <p role="status" className="wrap-anywhere">
            <span className="text-muted-foreground">Chosen · </span>
            <bdi>{link.name}</bdi> · <strong>Folder unverified</strong>
          </p>
          <ReferenceText key={revision} source={source} fragment={link.fragment} />
        </>
      )}
    </>
  );
}

export default function FileLinksDialog({
  editor,
  preview,
  links,
  parent,
  onClose,
}: {
  editor: EditorView;
  preview: PreviewPosition | null;
  links: FileLink[] | 'all';
  parent: string;
  onClose: () => void;
}) {
  const choose = useRef<HTMLButtonElement>(null);
  const [{ items, scope, failed }] = useState(() => collect(editor, preview, links));
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [current, setCurrent] = useState(links !== 'all' && items.length === 1 ? items[0] : undefined);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(({ label, path, fragment }) =>
      (label + ' ' + path + '#' + fragment).toLowerCase().includes(needle),
    );
  }, [items, query]);
  const pageSize = 20;
  const start = Math.floor(active / pageSize) * pageSize;
  const { list, search, navigate, move } = useManuscriptList({
    total: matches.length,
    active,
    choose: setActive,
    results: matches,
    pageSize,
    onEnter: () => setCurrent(matches[active]),
  });

  function backToLinks() {
    // The same page and filter survive review, but the list itself remounts.
    flushSync(() => setCurrent(undefined));
    move(active);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-3 overflow-auto p-4 sm:max-w-2xl [@media(height<28rem)]:gap-1 [@media(height<28rem)]:p-2"
        showCloseButton={false}
        initialFocus={current ? choose : items.length ? search : undefined}
        finalFocus={false}
        onKeyDownCapture={(event) => {
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) event.stopPropagation();
        }}
        onKeyDown={current ? undefined : navigate}
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          {current && (links === 'all' || items.length > 1) && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              aria-label="Back to file links"
              onClick={backToLinks}
            >
              <ArrowLeft aria-hidden />
            </Button>
          )}
          <DialogTitle className="min-w-0 flex-1 truncate">{current ? 'Read a reference' : 'File links'}</DialogTitle>
          <Button variant="ghost" className="ui-control" title={'Return to ' + parent + ' (Esc)'} onClick={onClose}>
            Back to draft
          </Button>
        </div>
        {scope && <p className="text-xs text-muted-foreground">{scope}</p>}
        {current ? (
          <Review link={current} choose={choose} />
        ) : !items.length ? (
          <p role="status">
            {failed
              ? 'Could not read these links. Check the Markdown in Source.'
              : 'No relative Markdown file links here. Use a link such as [Index](Notes/Index.md).'}
          </p>
        ) : (
          <>
            <Input
              ref={search}
              type="search"
              aria-label="Filter file links"
              placeholder="Filter by label, path or heading"
              className="shrink-0"
              value={query}
              maxLength={128}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
            />
            {matches.length ? (
              <ol ref={list} className="min-h-0 overflow-auto overscroll-contain">
                {matches.slice(start, start + pageSize).map((link, offset) => {
                  const index = start + offset;
                  return (
                    <li key={index}>
                      <Button
                        variant="ghost"
                        className="ui-control grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 rounded-lg px-3 py-2 text-start font-normal whitespace-normal ring-inset focus:border-ring aria-current:bg-muted"
                        aria-current={active === index || undefined}
                        tabIndex={active === index ? 0 : -1}
                        onFocus={() => setActive(index)}
                        onClick={() => {
                          setActive(index);
                          setCurrent(link);
                        }}
                      >
                        <span className="min-w-0 wrap-anywhere">
                          <bdi className="block font-semibold">{link.label}</bdi>
                          <Location link={link} />
                        </span>
                        <ChevronRight aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p role="status">No matching links. Try fewer words.</p>
            )}
            {matches.length > pageSize ? (
              <PassageNavigation
                previous="Previous file links"
                next="Next file links"
                onPrevious={start ? () => move(start - pageSize) : undefined}
                onNext={start + pageSize < matches.length ? () => move(start + pageSize) : undefined}
              >
                {start + 1}–{Math.min(start + pageSize, matches.length)} of {matches.length}
              </PassageNavigation>
            ) : (
              <p className="shrink-0 text-xs text-muted-foreground">
                Relative Markdown links only. Choose a file to read a copy.
              </p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
