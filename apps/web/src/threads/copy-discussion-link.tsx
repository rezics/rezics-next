import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Copy } from 'lucide-react';
import { ContentActionTrigger } from '@rezics/ui/content-actions';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { m } from '../paraglide/messages.js';
import { isExactRevisionCitation } from './exact-revision-href';

type CopyFocusIntent = {
  attempt: number;
  trigger: HTMLButtonElement | null;
  triggerRestoreAvailable: boolean;
  handingOff: boolean;
  active: boolean;
  cancelFrame: () => void;
};
let keyboardActivation = false;
let activeFocusIntent: CopyFocusIntent | null = null;
let mountedCallers = 0;

function cancelFocusIntent(intent: CopyFocusIntent) {
  intent.active = false;
  if (activeFocusIntent === intent) activeFocusIntent = null;
  intent.cancelFrame();
}

function cancelActiveFocusIntent() {
  if (activeFocusIntent) cancelFocusIntent(activeFocusIntent);
}

function trackCopyKeydown(event: KeyboardEvent) {
  cancelActiveFocusIntent();
  const target = event.target;
  keyboardActivation =
    (event.key === 'Enter' || event.key === ' ') &&
    target instanceof Element &&
    target.closest('button, [role="menuitem"]') !== null;
  queueMicrotask(() => {
    keyboardActivation = false;
  });
}

function trackCopyPointerdown() {
  keyboardActivation = false;
  cancelActiveFocusIntent();
}

function trackCopyFocusin(event: FocusEvent) {
  keyboardActivation = false;
  const intent = activeFocusIntent;
  if (!intent || intent.handingOff) return;
  if (intent.triggerRestoreAvailable && event.target === intent.trigger) {
    intent.triggerRestoreAvailable = false;
    return;
  }
  cancelFocusIntent(intent);
}

function trackCopyInteraction() {
  if (mountedCallers++ === 0) {
    document.addEventListener('keydown', trackCopyKeydown, true);
    document.addEventListener('pointerdown', trackCopyPointerdown, true);
    document.addEventListener('focusin', trackCopyFocusin, true);
  }
  return () => {
    if (--mountedCallers !== 0) return;
    cancelActiveFocusIntent();
    keyboardActivation = false;
    document.removeEventListener('keydown', trackCopyKeydown, true);
    document.removeEventListener('pointerdown', trackCopyPointerdown, true);
    document.removeEventListener('focusin', trackCopyFocusin, true);
  };
}

type CopyLinkProps = {
  href: string;
  copyOnly?: boolean;
  renderMenu?: (entries: MenuEntry[]) => ReactNode;
  extraEntries?: readonly MenuEntry[];
  triggerRef?: RefObject<HTMLButtonElement | null>;
};

/** A changed admitted destination retires the previous row's copy interaction. */
export function CopyDiscussionLink(props: CopyLinkProps) {
  return <CopyLink key={props.href} {...props} />;
}

function CopyLink({ href, copyOnly = false, renderMenu, extraEntries = [], triggerRef }: CopyLinkProps) {
  const fieldId = useId();
  const linkLabelId = useId();
  const statusId = useId();
  const localTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? localTrigger;
  const field = useRef<HTMLInputElement>(null);
  const attempt = useRef(0);
  const focusIntent = useRef<CopyFocusIntent | null>(null);
  const focusFrame = useRef<number | null>(null);
  const [result, setResult] = useState<
    { kind: 'pending' | 'copied' } | { kind: 'manual'; url: string; failed: boolean } | null
  >(null);
  // The readers pass a root-relative exact path, independent of the current tab's return receipt.
  const revisionMenu = copyOnly && isExactRevisionCitation(href, '');

  function cancelCurrentFocusIntent() {
    if (focusIntent.current) cancelFocusIntent(focusIntent.current);
    focusIntent.current = null;
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = null;
  }

  useEffect(() => trackCopyInteraction(), []);
  useLayoutEffect(
    () => () => {
      attempt.current++;
      cancelCurrentFocusIntent();
    },
    [],
  );
  useEffect(() => {
    if (result?.kind !== 'manual') return;
    const intent = focusIntent.current;
    if (!intent?.active || intent.attempt !== attempt.current) return;
    const frame = requestAnimationFrame(() => {
      if (!intent.active || focusIntent.current !== intent || attempt.current !== intent.attempt) return;
      focusFrame.current = null;
      const input = field.current;
      if (!input) {
        cancelCurrentFocusIntent();
        return;
      }
      intent.handingOff = true;
      input.focus();
      input.select();
      intent.active = false;
      if (activeFocusIntent === intent) activeFocusIntent = null;
      focusIntent.current = null;
    });
    focusFrame.current = frame;
    return () => {
      cancelAnimationFrame(frame);
      if (focusFrame.current === frame) focusFrame.current = null;
    };
  }, [result]);

  async function copyLink(selectOnly = false) {
    cancelCurrentFocusIntent();
    cancelActiveFocusIntent();
    const explicitKeyboard = keyboardActivation;
    keyboardActivation = false;
    const current = ++attempt.current;
    if (selectOnly || explicitKeyboard) {
      const intent: CopyFocusIntent = {
        attempt: current,
        trigger: trigger.current,
        triggerRestoreAvailable: true,
        handingOff: false,
        active: true,
        cancelFrame: () => {
          if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
          focusFrame.current = null;
        },
      };
      focusIntent.current = activeFocusIntent = intent;
    }
    const url = new URL(href, window.location.origin).href;
    if (selectOnly) {
      setResult({ kind: 'manual', url, failed: false });
      return;
    }
    setResult(revisionMenu ? { kind: 'pending' } : null);
    try {
      await navigator.clipboard.writeText(url);
      if (attempt.current === current) {
        cancelCurrentFocusIntent();
        setResult({ kind: 'copied' });
      }
    } catch {
      if (attempt.current === current) setResult({ kind: 'manual', url, failed: true });
    }
  }

  function close() {
    attempt.current++;
    cancelCurrentFocusIntent();
    setResult(null);
    trigger.current?.focus();
  }

  const entries: MenuEntry[] = [
    ...(!copyOnly ? [{ type: 'link' as const, label: m.board_feed_open_thread(), href }] : []),
    {
      type: 'item',
      label: m.thread_content_copy_link(),
      disabled: result?.kind === 'pending',
      onSelect: () => void copyLink(),
    },
    ...(revisionMenu
      ? [{ type: 'item' as const, label: m.post_references_select(), onSelect: () => void copyLink(true) }]
      : []),
    ...(extraEntries.length ? [{ type: 'separator' as const }, ...extraEntries] : []),
  ];
  const title = revisionMenu ? m.post_references_revision_link() : m.thread_content_more_actions();
  return (
    <>
      {revisionMenu ? (
        <Button
          id={linkLabelId}
          type="button"
          className="ui-control text-start"
          variant="outline"
          disabled={result?.kind === 'pending'}
          onClick={() => void copyLink()}
        >
          <Copy aria-hidden="true" className="size-4" />
          {m.post_references_copy()}
          <span className="sr-only">{title}</span>
        </Button>
      ) : null}
      {renderMenu ? (
        renderMenu(entries)
      ) : (
        <Menu
          title={title}
          closeOnNavigation
          trigger={
            <ContentActionTrigger
              ref={trigger}
              size="icon"
              aria-label={m.thread_content_more_actions()}
              aria-describedby={revisionMenu ? linkLabelId : undefined}
            />
          }
          entries={entries}
        />
      )}
      {result ? (
        <div className="min-w-0 max-w-full space-y-2 text-sm">
          {result.kind === 'manual' && !result.failed ? null : (
            <p id={statusId} role="status">
              {result.kind === 'pending'
                ? m.post_references_copy_pending()
                : result.kind === 'copied'
                  ? m.board_feed_link_copied()
                  : revisionMenu
                    ? m.post_references_copy_unavailable()
                    : m.board_feed_copy_failed()}
            </p>
          )}
          {result.kind === 'manual' ? (
            <>
              <label htmlFor={fieldId} className="block">
                {revisionMenu ? title : m.board_feed_copy_url()}
              </label>
              <Input
                ref={field}
                id={fieldId}
                aria-describedby={result.failed ? statusId : undefined}
                type="text"
                dir="ltr"
                readOnly
                spellCheck={false}
                value={result.url}
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return;
                  event.preventDefault();
                  close();
                }}
                className="w-full min-w-0"
              />
              <Button className="ui-control" type="button" variant="outline" onClick={close}>
                {m.board_feed_copy_close()}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
