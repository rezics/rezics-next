import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { LinkIcon } from 'lucide-react';
import { ContentActionMenu } from '@rezics/ui/content-actions';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { MenuEntry } from '@rezics/ui/menu';
import { m } from '../paraglide/messages.js';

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

type CopyLinkProps = { href: string; copyOnly?: boolean; extraEntries?: readonly MenuEntry[] };
type CopyFeedback = { copied: string; unavailable: string; link: string; close: string };

/** A changed admitted destination retires the previous row's copy interaction. */
export function CopyDiscussionLink(props: CopyLinkProps) {
  return (
    <CopyLink
      key={props.href}
      {...props}
      title={m.thread_content_more_actions()}
      copyLabel={m.thread_content_copy_link()}
      feedback={{
        copied: m.board_feed_link_copied(),
        unavailable: m.board_feed_copy_failed(),
        link: m.board_feed_copy_url(),
        close: m.board_feed_copy_close(),
      }}
    />
  );
}

export function CopyPageActions({ href, extraEntries = [] }: Pick<CopyLinkProps, 'href' | 'extraEntries'>) {
  return (
    <CopyLink
      key={href}
      href={href}
      copyOnly
      title={m.report_more()}
      copyLabel={m.report_copy()}
      feedback={{
        copied: m.report_copy_success(),
        unavailable: m.report_copy_recovery_description(),
        link: m.report_copy_recovery_link_label(),
        close: m.report_copy_recovery_close(),
      }}
      extraEntries={extraEntries}
      outlined
    />
  );
}

function CopyLink({
  href,
  copyOnly = false,
  extraEntries = [],
  title,
  copyLabel,
  feedback,
  outlined = false,
}: CopyLinkProps & { title: string; copyLabel: string; feedback: CopyFeedback; outlined?: boolean }) {
  const fieldId = useId();
  const statusId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const attempt = useRef(0);
  const focusIntent = useRef<CopyFocusIntent | null>(null);
  const focusFrame = useRef<number | null>(null);
  const [result, setResult] = useState<{ kind: 'copied' } | { kind: 'manual'; url: string } | null>(null);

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

  async function copyLink() {
    cancelCurrentFocusIntent();
    cancelActiveFocusIntent();
    const explicitKeyboard = keyboardActivation;
    keyboardActivation = false;
    const current = ++attempt.current;
    if (explicitKeyboard) {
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
    setResult(null);
    try {
      await navigator.clipboard.writeText(url);
      if (attempt.current === current) {
        cancelCurrentFocusIntent();
        setResult({ kind: 'copied' });
      }
    } catch {
      if (attempt.current === current) setResult({ kind: 'manual', url });
    }
  }

  function close() {
    attempt.current++;
    cancelCurrentFocusIntent();
    setResult(null);
    trigger.current?.focus();
  }

  return (
    <>
      <ContentActionMenu
        title={title}
        closeOnNavigation
        outlinedTrigger={outlined}
        triggerRef={trigger}
        triggerSize="icon"
        entries={[
          ...(!copyOnly ? [{ type: 'link' as const, label: m.board_feed_open_thread(), href }] : []),
          { type: 'item', label: copyLabel, icon: <LinkIcon />, onSelect: () => void copyLink() },
          ...(extraEntries.length ? [{ type: 'separator' as const }, ...extraEntries] : []),
        ]}
      />
      {result ? (
        <div className="min-w-0 max-w-full space-y-2 text-sm">
          <p id={statusId} role="status">
            {result.kind === 'copied' ? feedback.copied : feedback.unavailable}
          </p>
          {result.kind === 'manual' ? (
            <>
              <label htmlFor={fieldId} className="block">
                {feedback.link}
              </label>
              <Input
                ref={field}
                id={fieldId}
                aria-describedby={statusId}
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
              <Button type="button" variant="outline" onClick={close}>
                {feedback.close}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
