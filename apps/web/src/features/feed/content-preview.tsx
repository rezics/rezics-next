import { overflowMark, useTextPreview } from '@rezics/ui/hooks/use-text-preview';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronUp } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ExactRevisionIdentity } from '../../threads/exact-revision';
import { PostProseText } from '../../threads/post-prose-text';

const ExactPostProse = lazy(() =>
  import('../../threads/exact-post-prose').then(({ ExactPostProse }) => ({ default: ExactPostProse })),
);

type TextContentPreviewProps = {
  text: string;
  locale: string;
  language?: string | undefined;
  subjectId?: string | undefined;
  revision?: ExactRevisionIdentity | undefined;
  mentions?: ComponentProps<typeof PostProseText>['mentions'];
  /** A Subject review can already own the complete, formatted document. */
  rich?: { body: ReactNode; complete: boolean } | undefined;
};

/** Keep the same native summary before hydration, while reading and on keyboard return. */
export function TextContentPreview({
  text,
  locale,
  language,
  subjectId,
  revision,
  mentions,
  rich,
}: TextContentPreviewProps) {
  const options = { locale: locale as Locale };
  const more = m.home_card_expand({}, options);
  const host = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const returnTop = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const continued = Boolean(revision) || rich?.complete === false;

  const end = useTextPreview(host, { text, language, more, labelClass: 'feed-expand-label', lines: 5, continued });

  useLayoutEffect(() => {
    if (details.current?.open) setOpen(true);
  }, []);

  useLayoutEffect(() => {
    const panel = details.current;
    const control = panel?.querySelector('summary');
    if (!panel || !control) return;
    if (!open) {
      if (returnTop.current === null) return;
      const offset = control.getBoundingClientRect().top - returnTop.current;
      returnTop.current = null;
      control.focus({ preventScroll: true });
      window.scrollBy({ top: offset, behavior: 'instant' });
      return;
    }
    // If Expand was near the navigation, reveal one new line above the floating control.
    if (returnTop.current !== null && getComputedStyle(control).position === 'sticky') {
      const line = parseFloat(getComputedStyle(panel).lineHeight);
      const firstUnread = returnTop.current + (control.offsetHeight + line) / 2;
      const overlap = firstUnread + line - control.getBoundingClientRect().top;
      if (overlap > 0) window.scrollBy({ top: overlap, behavior: 'instant' });
    }
    // CSS pins the control inside its own prose. Decoration follows its resting position.
    const place = () => {
      const bounds = control.getBoundingClientRect();
      const body = panel.getBoundingClientRect();
      const floating = bounds.bottom < body.bottom - 1;
      control.toggleAttribute('data-floating', floating);
      control.toggleAttribute('data-clipped', floating && bounds.top <= body.top + 1);
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(panel);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
      control.removeAttribute('data-floating');
      control.removeAttribute('data-clipped');
    };
  }, [open]);

  const expandable = open || continued || end !== text.length;
  const prefix = text.slice(0, end).trimEnd();
  const prose = (value: string) => <PostProseText text={value} locale={locale} mentions={mentions} />;
  const paragraph = (value: ReactNode) => (
    <p lang={language} dir="auto">
      {value}
    </p>
  );
  const pending = (
    <>
      {text && paragraph(prose(text))}
      <span role="status" className="text-sm text-muted-foreground">
        {m.exact_revision_loading({}, options)}
      </span>
    </>
  );
  return (
    <div
      ref={host}
      className="feed-passage relative min-w-0 text-base leading-[1.55] whitespace-pre-line [overflow-wrap:anywhere]"
      data-slot="content-preview-disclosure"
      data-measured={end !== undefined || undefined}
    >
      {text && (
        <span data-disclosure-preview data-feed-card-preview lang={language}>
          <bdi>
            {prose(prefix)}
            {expandable && end !== undefined && overflowMark(prefix)}
          </bdi>
        </span>
      )}
      {expandable && (
        <details ref={details} onToggle={(event) => setOpen(event.currentTarget.open)}>
          <NativeDisclosureSummary
            onClick={(event) => {
              if (!details.current?.open) returnTop.current = event.currentTarget.getBoundingClientRect().top;
            }}
          >
            <span data-disclosure-state="closed" className="feed-expand-label">
              {more}
            </span>
            <span data-disclosure-state="open" className="inline-flex items-center gap-1.5">
              <ChevronUp className="size-4" aria-hidden />
              {m.disclosure_show_less({}, options)}
            </span>
          </NativeDisclosureSummary>
          {revision && open ? (
            <Suspense fallback={pending}>
              <ExactPostProse
                identity={revision}
                locale={locale}
                {...(subjectId && language ? { subjectId, language } : {})}
                pending={pending}
              >
                {paragraph}
              </ExactPostProse>
            </Suspense>
          ) : (
            (rich?.body ?? paragraph(prose(text)))
          )}
        </details>
      )}
    </div>
  );
}
