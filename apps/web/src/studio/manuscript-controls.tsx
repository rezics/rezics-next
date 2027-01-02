import { documentParagraphs, type DocumentSnapshot } from '@rezics/document';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { Ellipsis, Play, X } from 'lucide-react';
import {
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { useTrialMenu } from './narrata-trial-entry';
import { writingControlsCopy } from './writing-controls-copy';
import { writingWordCount } from './writing-word-count';

export type WritingDialog = {
  open: boolean;
  close: () => void;
  target: () => HTMLElement | false;
  restore: () => void;
};

export function ManuscriptMenus({
  file,
  review,
  phone,
  locale,
}: {
  file: MenuEntry[];
  review: MenuEntry[];
  phone?: MenuEntry[];
  locale: Locale;
}) {
  const labels = writingControlsCopy(locale);
  const trial = useTrialMenu();
  const checks = [...review];
  if (trial) {
    if (trial.disabled)
      checks.push({ type: 'item', label: trial.label, icon: <Play />, disabled: true, onSelect: () => {} });
    else checks.push({ type: 'submenu', label: trial.label, entries: trial.entries });
  }
  if (phone) {
    const entries = [...phone];
    if (file.length) entries.push({ type: 'submenu', label: labels.file, entries: file });
    if (checks.length) entries.push({ type: 'submenu', label: labels.review, entries: checks });
    return (
      <Menu
        title={labels.menu}
        entries={entries}
        backLabel={labels.menu}
        trigger={
          <Button type="button" variant="ghost" size="icon" className="ui-touch-target" aria-label={labels.menu}>
            <Ellipsis />
          </Button>
        }
      />
    );
  }
  return (
    <div className="studio-writing-menus">
      {file.length > 0 && (
        <Menu title={labels.file} entries={file} trigger={<ToolbarButton label={labels.file} disclosure />} />
      )}
      {checks.length > 0 && (
        <Menu title={labels.review} entries={checks} trigger={<ToolbarButton label={labels.review} disclosure />} />
      )}
    </div>
  );
}

/** Wide desks keep the manuscript editable. A narrow desk gives the active panel the whole available width. */
export function WritingInspector({
  host,
  id,
  title,
  closeLabel,
  close,
  target,
  children,
  ownHeading = false,
}: {
  host: RefObject<HTMLElement | null>;
  id: string;
  title: string;
  closeLabel: string;
  close: () => void;
  target: () => HTMLElement | false;
  children: ReactNode;
  ownHeading?: boolean;
}) {
  const [narrow, setNarrow] = useState(() => (host.current?.clientWidth ?? 0) < 800);
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setNarrow(element.clientWidth < 800));
    observer.observe(element);
    return () => observer.disconnect();
  }, [host]);
  useLayoutEffect(() => {
    if (narrow || !panel.current || panel.current.contains(document.activeElement)) return;
    panel.current.focus({ preventScroll: true });
  }, [id, narrow]);
  function dismiss(event: KeyboardEvent<HTMLElement>) {
    if (
      narrow ||
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      !event.currentTarget.contains(event.target as Node)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }
  return (
    <ResponsiveDialog
      id={id}
      title={title}
      closeLabel={closeLabel}
      description={null}
      open={!closing}
      onOpenChange={(open) => setClosing(!open)}
      onOpenChangeComplete={(open) => {
        if (!open) close();
      }}
      finalFocus={target}
      inline={
        narrow || closing
          ? undefined
          : (mount) => (
              <aside
                id={id}
                ref={panel}
                tabIndex={-1}
                className="studio-writing-inspector"
                aria-label={title}
                onKeyDown={dismiss}
              >
                {!ownHeading && (
                  <div className="studio-inspector-heading">
                    <h2>{title}</h2>
                    <Button type="button" variant="ghost" size="icon" aria-label={closeLabel} onClick={close}>
                      <X />
                    </Button>
                  </div>
                )}
                <div ref={mount} className="studio-inspector-mount" />
              </aside>
            )
      }
    >
      <div className="studio-workspace studio-inspector-content" data-private-writing onKeyDown={dismiss}>
        {children}
      </div>
    </ResponsiveDialog>
  );
}

/** Count only published editor snapshots. Selection changes and ordinary input never walk the document. */
export function WritingCounts({ body, locale }: { body: DocumentSnapshot; locale: Locale }) {
  const snapshot = useDeferredValue(body);
  const { words, paragraphs } = useMemo(() => {
    const parts = documentParagraphs(snapshot);
    const text = parts.map((part) => part.text).join('\n');
    return {
      words: writingWordCount(text, locale),
      paragraphs: parts.filter((part) => part.text.trim()).length,
    };
  }, [snapshot, locale]);
  return (
    <span className="studio-writing-counts">
      {m.editor_workbench_word_count({ count: words.toLocaleString(locale) }, { locale })}
      <span>{writingControlsCopy(locale).paragraphs(paragraphs)}</span>
    </span>
  );
}
