import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ResourceDetailsDialog } from '../../resource-details';
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Check, Info, MapPin, BookMarked, CircleAlert } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

export type CheckpointDestination = {
  kind: 'heading' | 'relative' | 'publication' | 'body';
  cue: string;
};

export type HostedBookCheckpointControlsProps = {
  locale: Locale;
  chapter: boolean;
  controlsRef?: Ref<HTMLElement>;
  message: string | null;
  passageSaved?: boolean;
  saved: boolean;
  withheld: boolean;
  replacement?: { next: ReactNode; chapterOnly: boolean; resolve: (accept: boolean) => void };
  resume: {
    href: string;
    title: string;
    description?: string;
    contentsCue?: string;
    details?: ReactNode;
    reveal?: (keyboard: boolean) => boolean;
    destination: CheckpointDestination | null;
  } | null;
  navigate?: ((href: string, keyboard: boolean) => void) | undefined;
  publicContentsHref?: string | undefined;
  busy: boolean;
  waiting?: boolean;
  blocked: boolean;
  isCurrent: () => boolean;
  originalAction?: string | null;
  observed?: string | null;
  positionReview?: ReactNode;
  save?: () => void;
  clear?: () => void;
  /** Retry only the failed body-free checkpoint observation. */
  retry?: () => void;
  replay?: { kind: 'save' | 'clear'; run: () => void };
  recoverCurrent?: () => void;
};

const control = 'ui-control-sm text-start';

/** Shared wrapping controls; recovery announces a result without taking focus from another task. */
export function HostedBookCheckpointControls({
  locale,
  chapter,
  controlsRef,
  message,
  passageSaved,
  saved,
  withheld,
  replacement,
  resume,
  navigate,
  publicContentsHref,
  busy,
  waiting,
  blocked,
  isCurrent,
  originalAction,
  observed,
  positionReview,
  save,
  clear,
  retry,
  replay,
  recoverCurrent,
}: HostedBookCheckpointControlsProps) {
  const options = { locale };
  const destination = chapter && resume?.destination;
  const jump = destination && destination.kind !== 'body';
  const resumeLabel = jump ? m.book_reader_checkpoint_go({}, options) : m.book_reader_checkpoint_resume({}, options);
  const confirmed = chapter && passageSaved && !withheld;
  const quiet =
    chapter &&
    (message === m.book_reader_checkpoint_none({}, options) ||
      (retry && message === m.book_reader_checkpoint_unavailable({}, options)));
  const resultId = useId();
  const [inspecting, setInspecting] = useState(false);
  const saveTrigger = useRef<HTMLButtonElement>(null);
  const details = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const focus = useRef<HTMLButtonElement | null>(null);
  const follow = (href: string, reveal?: (keyboard: boolean) => boolean) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isCurrent()) return event.preventDefault();
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const keyboard = event.detail === 0;
    if (reveal?.(keyboard)) event.preventDefault();
    else if (navigate) {
      event.preventDefault();
      navigate(href, keyboard);
    }
  };
  const activate = (run: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
    if (!isCurrent()) return;
    // Pointer activation leaves focus alone. Keyboard activation owns only its original control.
    focus.current =
      event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget
        ? event.currentTarget
        : null;
    run();
  };
  useEffect(() => {
    const document = status.current!.ownerDocument;
    const cancel = (event: Event) => {
      if (focus.current && event.target !== focus.current) focus.current = null;
    };
    document.addEventListener('focusin', cancel);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    return () => {
      document.removeEventListener('focusin', cancel);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
    };
  }, []);
  useEffect(() => {
    if (busy || !focus.current) return;
    const origin = focus.current;
    focus.current = null;
    const document = origin.ownerDocument;
    // A disabled save trigger can leave focus on the body while the write is in flight.
    if (isCurrent() && (document.activeElement === origin || document.activeElement === document.body)) {
      (confirmed ? details.current : status.current)?.focus({ preventScroll: true });
    }
  }, [busy, message, originalAction, observed, confirmed]);

  return (
    <section
      ref={controlsRef}
      data-reading-pending={
        !!(busy || replacement || originalAction || inspecting || replay || recoverCurrent || positionReview)
      }
      aria-labelledby={`${resultId}-heading`}
      className={cn('flex min-w-0 max-w-full flex-wrap items-center', destination ? 'sm:gap-x-1' : 'gap-x-1')}
    >
      <h2 id={`${resultId}-heading`} className="sr-only">
        {m.book_reader_checkpoint_title({}, options)}
      </h2>
      <div className="flex min-w-0 flex-wrap items-center gap-y-1 sm:gap-x-1" aria-busy={busy}>
        {save ? (
          <Button
            ref={saveTrigger}
            size="sm"
            variant={chapter ? 'ghost' : 'outline'}
            title={m.book_reader_checkpoint_save({}, options)}
            className={cn(
              control,
              'min-w-11 gap-1 px-2',
              destination && 'max-[480px]:max-w-20 max-[480px]:px-1 max-[480px]:text-center max-[480px]:text-xs',
            )}
            disabled={blocked}
            onClick={activate(save)}
          >
            <MapPin
              aria-hidden="true"
              className={
                chapter ? 'size-[1.125rem] shrink-0 min-[360px]:hidden md:block' : 'hidden size-4 shrink-0 sm:block'
              }
            />
            <span className={chapter ? 'sr-only min-[360px]:not-sr-only' : undefined}>
              {m.book_reader_checkpoint_save({}, options)}
            </span>
          </Button>
        ) : null}
        {save && saved ? (
          <ResponsiveDialog
            open={!!replacement}
            onOpenChange={(open) => {
              if (!open) replacement?.resolve(false);
            }}
            title={m.book_reader_checkpoint_replace_title({}, options)}
            description={m.book_reader_checkpoint_replace_help({}, options)}
            closeLabel={m.action_cancel({}, options)}
            finalFocus={() =>
              saveTrigger.current && !saveTrigger.current.disabled ? saveTrigger.current : (status.current ?? false)
            }
          >
            {replacement ? (
              <div className="grid min-w-0 gap-4">
                <dl className="grid min-w-0 gap-3 text-start">
                  <div>
                    <dt className="mb-1 text-sm text-muted-foreground">
                      {m.book_reader_checkpoint_details({}, options)}
                    </dt>
                    <dd>{resume?.details ?? m.book_reader_checkpoint_withheld({}, options)}</dd>
                  </div>
                  <div className="border-t pt-3">
                    <dt className="mb-1 text-sm text-muted-foreground">{m.book_reader_checkpoint_here({}, options)}</dt>
                    <dd>{replacement.next}</dd>
                  </div>
                </dl>
                {replacement.chapterOnly ? (
                  <p className="text-sm">{m.book_reader_checkpoint_whole({}, options)}</p>
                ) : null}
                <Button
                  type="button"
                  className="ui-control justify-self-end"
                  disabled={blocked}
                  onClick={() => replacement.resolve(true)}
                >
                  {m.book_reader_checkpoint_replace({}, options)}
                </Button>
              </div>
            ) : null}
          </ResponsiveDialog>
        ) : null}
        {resume ? (
          <a
            href={resume.href}
            data-slot="checkpoint-resume"
            aria-label={resumeLabel}
            aria-description={resume.description ?? resume.title}
            title={
              chapter ? `${resumeLabel} · ${resume.description ?? resume.title}` : (resume.description ?? resume.title)
            }
            className={cn(
              buttonVariants({ size: 'sm', variant: chapter ? 'ghost' : 'outline' }),
              control,
              chapter && 'min-w-11 gap-2 px-2',
              destination && 'max-[480px]:px-0',
            )}
            onClick={follow(resume.href, resume.reveal)}
          >
            {chapter && (
              <BookMarked
                aria-hidden="true"
                className={cn('size-[1.125rem] shrink-0', destination && 'hidden md:block')}
              />
            )}
            {destination ? (
              <span className="grid min-w-0 max-w-20 text-center text-xs text-foreground min-[390px]:max-w-28 md:max-w-56 md:text-start">
                <span className="min-[390px]:hidden">
                  {jump ? m.book_reader_checkpoint_place({}, options) : resumeLabel}
                </span>
                <span className="hidden min-[390px]:inline md:text-sm">{resumeLabel}</span>
                <bdi
                  className={cn(
                    'font-normal text-muted-foreground',
                    (destination.kind === 'heading' || destination.kind === 'body') && 'truncate',
                  )}
                >
                  {destination.cue}
                </bdi>
              </span>
            ) : (
              <span className={chapter ? 'sr-only md:not-sr-only' : undefined}>{resumeLabel}</span>
            )}
          </a>
        ) : null}
        {!chapter && resume ? (
          <span className="ms-2 min-w-0 text-sm wrap-anywhere max-sm:min-w-24 max-sm:flex-1">
            <bdi>{resume.title}</bdi>
            {resume.contentsCue && (
              <span className="block text-muted-foreground sm:inline">
                <span className="hidden sm:inline"> · </span>
                {resume.contentsCue}
              </span>
            )}
          </span>
        ) : null}
        {withheld && publicContentsHref ? (
          <a
            href={publicContentsHref}
            className={buttonVariants({ size: 'sm', variant: 'outline', className: control })}
            onClick={follow(publicContentsHref)}
          >
            {m.book_reader_root({}, options)}
          </a>
        ) : null}
        {saved && (resume || clear) ? (
          <>
            <Button
              ref={details}
              type="button"
              size={confirmed ? 'sm' : 'icon-sm'}
              variant="ghost"
              aria-haspopup="dialog"
              title={m.book_reader_checkpoint_details({}, options)}
              className={confirmed ? `${control} min-w-11 gap-1 px-2` : 'ui-touch-target text-muted-foreground'}
              onClick={() => isCurrent() && setInspecting(true)}
            >
              {confirmed ? (
                <>
                  <Check aria-hidden="true" className="size-4" />
                  <span aria-hidden="true" className="hidden min-[390px]:inline">
                    {m.settings_saved({}, options)}
                  </span>
                </>
              ) : (
                <Info aria-hidden="true" className="size-4" />
              )}
              <span className="sr-only">{m.book_reader_checkpoint_details({}, options)}</span>
            </Button>
            <ResourceDetailsDialog
              triggerRef={details}
              label={m.book_reader_checkpoint_details({}, options)}
              locale={locale}
              open={inspecting}
              onOpenChange={setInspecting}
            >
              <div className="grid min-w-0 justify-items-start gap-2">
                {resume ? (resume.details ?? <bdi>{resume.title}</bdi>) : null}
                <a
                  href={`/${locale}/library`}
                  className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                  onClick={(event) => {
                    if (!isCurrent()) event.preventDefault();
                  }}
                >
                  {m.library_history_open_library({}, options)}
                </a>
                {clear ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className={`${control} text-muted-foreground`}
                      disabled={blocked}
                      onClick={activate(() => {
                        setInspecting(false);
                        clear();
                      })}
                    >
                      {m.book_reader_checkpoint_clear({}, options)}
                    </Button>
                    <p className="max-w-prose text-muted-foreground leading-relaxed">
                      {m.book_reader_checkpoint_clear_scope({}, options)}
                    </p>
                  </>
                ) : null}
              </div>
            </ResourceDetailsDialog>
          </>
        ) : null}
        {replay ? (
          <Button
            size="sm"
            variant="outline"
            className={control}
            disabled={busy || waiting}
            aria-describedby={resultId}
            onClick={activate(replay.run)}
          >
            {replay.kind === 'save'
              ? m.book_reader_checkpoint_retry_save({}, options)
              : m.book_reader_checkpoint_retry_clear({}, options)}
          </Button>
        ) : null}
        {retry ? (
          <Button
            size="sm"
            variant={chapter ? 'ghost' : 'outline'}
            className={`${control} min-w-11 gap-1 px-2`}
            title={message ?? undefined}
            aria-describedby={resultId}
            disabled={busy || waiting}
            data-slot="checkpoint-read-retry"
            onClick={activate(retry)}
          >
            {chapter && <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-destructive" />}
            {m.book_reader_checkpoint_retry_read({}, options)}
          </Button>
        ) : null}
        {recoverCurrent ? (
          <Button
            size="sm"
            variant="outline"
            className={control}
            disabled={busy || waiting}
            onClick={activate(recoverCurrent)}
          >
            {m.book_reader_checkpoint_recover_current({}, options)}
          </Button>
        ) : null}
      </div>
      <div
        ref={status}
        id={resultId}
        role="status"
        aria-atomic="true"
        tabIndex={-1}
        className="group max-w-prose rounded-md text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {message ? <p className={quiet || confirmed ? 'sr-only group-focus:not-sr-only' : 'py-1'}>{message}</p> : null}
        {originalAction ? (
          <p className="py-1">
            <bdi>{originalAction}</bdi>
          </p>
        ) : null}
        {observed ? (
          <p className="py-1">
            <bdi>{observed}</bdi>
          </p>
        ) : null}
        {withheld ? <p className="py-1">{m.book_reader_checkpoint_withheld({}, options)}</p> : null}
      </div>
      {positionReview}
    </section>
  );
}
