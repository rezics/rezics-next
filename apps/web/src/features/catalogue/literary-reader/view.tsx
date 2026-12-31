import { NativeDisclosureSummary, NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { LiteraryWorkIdentity } from './model';
import type { LiteraryView } from './presentation';
import { BookShelfLink } from '../../../books/catalogue/shelf-link';
import { SubjectListSlot } from '../../pages/subject-list-heading';
import { literaryStyle as style } from './style';

function LiteraryNames({ identity, locale }: { identity: LiteraryWorkIdentity; locale: string }) {
  const o = { locale: locale as never };
  const otherTitles = identity.titles.filter(
    ({ text, language }) => text !== identity.title.text || language !== identity.title.lang,
  );
  if (!otherTitles.length && !identity.aliases.length) return null;
  return (
    <details className="min-w-0">
      <NativeDisclosureSummary className={style.disclosure}>{m.literary_reader_aliases({}, o)}</NativeDisclosureSummary>
      <div className="grid gap-4 py-2 sm:grid-cols-2">
        {[
          { title: m.literary_reader_titles({}, o), names: otherTitles },
          { title: m.literary_reader_aliases({}, o), names: identity.aliases },
        ]
          .filter(({ names }) => names.length)
          .map(({ title, names }) => (
            <div key={title} className="min-w-0 space-y-2">
              <h3 className="text-sm text-muted-foreground">{title}</h3>
              <ul className="space-y-1">
                {names.map(({ language, text }) => (
                  <li key={`${language}:${text}`} lang={language} className="[overflow-wrap:anywhere]">
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </div>
    </details>
  );
}

function LiteraryDescription({ identity, locale }: { identity: LiteraryWorkIdentity; locale: string }) {
  const o = { locale: locale as never };
  const primary = identity.descriptions.find(({ language }) => language === locale) ?? identity.descriptions[0];
  if (!primary) return null;
  const expanded = primary.text.length > 420 || identity.descriptions.length > 1;
  return (
    <div className="max-w-prose space-y-2 leading-relaxed [overflow-wrap:anywhere]">
      {expanded ? (
        <NativeTextDisclosure
          moreLabel={m.literary_reader_read_more({}, o)}
          lessLabel={m.literary_reader_show_less({}, o)}
          preview={
            <p lang={primary.language} className="whitespace-pre-line">
              {primary.text.length > 420 ? `${primary.text.slice(0, 420).trimEnd()}…` : primary.text}
            </p>
          }
        >
          <div className="space-y-4 pb-2">
            {identity.descriptions.map(({ language, text }) => (
              <p key={`${language}:${text}`} lang={language} className="whitespace-pre-line">
                {text}
              </p>
            ))}
          </div>
        </NativeTextDisclosure>
      ) : (
        <p lang={primary.language}>{primary.text}</p>
      )}
    </div>
  );
}

export function LiteraryReader({
  identity,
  locale,
  editionHref,
  factsHref,
  sourcesHref,
  shelfType,
  retired: sourceRetired = false,
  grainLabel,
  scopeText,
  recoveryHref,
  view = 'overview',
  composed = false,
  anchor = 'literary-reader',
  compactContents = false,
  pageOwnsTitle = false,
  children,
}: {
  identity: LiteraryWorkIdentity;
  locale: string;
  editionHref?: string | undefined;
  factsHref?: string | undefined;
  sourcesHref?: string | undefined;
  shelfType?: string | undefined;
  retired?: boolean;
  grainLabel?: ReactNode;
  scopeText?: string;
  recoveryHref?: string;
  view?: LiteraryView;
  composed?: boolean;
  anchor?: string;
  compactContents?: boolean;
  pageOwnsTitle?: boolean;
  children?: ReactNode;
}) {
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [departed, setDeparted] = useState(false);
  const retired = sourceRetired || departed;
  const heldFocus = typeof document !== 'undefined' && !!section.current?.contains(document.activeElement);
  useEffect(() => {
    if (retired && heldFocus) heading.current?.focus();
  }, [heldFocus, retired]);
  useEffect(() => {
    const leave = () => setDeparted(true);
    const restore = () => {
      if (document.activeElement !== document.body) return;
      const target = opener.current;
      if (target) (target.isConnected && !sourceRetired && !departed ? target : heading.current)?.focus();
    };
    const moved = (event: FocusEvent) => {
      // Choosing any other control cancels the saved opener, including a control inside this reader.
      if (event.target !== opener.current) opener.current = null;
    };
    document.addEventListener('focusin', moved);
    window.addEventListener('pagehide', leave);
    window.addEventListener('focus', restore);
    return () => {
      document.removeEventListener('focusin', moved);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('focus', restore);
    };
  }, [sourceRetired, departed]);
  const o = { locale: locale as never };
  const title = identity.title.text || m.subject_value_unlabelled({}, o);
  const viewLabel =
    view === 'contents' ? m.subject_contents({}, o) : view === 'editions' ? m.subject_editions({}, o) : undefined;
  const headingText = retired
    ? m.literary_reader_title({}, o)
    : composed && !compactContents
      ? (viewLabel ?? m.literary_reader_title({}, o))
      : title;
  return (
    <section
      id={anchor}
      ref={section}
      data-slot="literary-reader"
      aria-labelledby={anchor + '-title'}
      className={
        compactContents && !retired
          ? 'min-w-0 text-foreground'
          : composed && view === 'editions'
            ? 'min-w-0 text-foreground'
            : style.section
      }
      onClickCapture={(event) => {
        const link = (event.target as Element).closest('a[target="_blank"]');
        if (link instanceof HTMLElement) opener.current = link;
      }}
    >
      <header className="min-w-0 space-y-3" data-view={view}>
        <h2
          ref={heading}
          id={anchor + '-title'}
          tabIndex={-1}
          lang={(!composed || compactContents) && !retired ? identity.title.lang : undefined}
          className={(pageOwnsTitle || compactContents) && !retired ? 'sr-only focus:not-sr-only' : style.heading}
        >
          {headingText}
        </h2>
        {retired ? (
          <p role="status" className={`${style.muted} flex flex-wrap items-center gap-x-3 gap-y-1`}>
            {m.literary_reader_stale({}, o)}
            {recoveryHref && (
              <a className={style.link} href={recoveryHref}>
                {m.subject_relation_restart({}, o)}
              </a>
            )}
          </p>
        ) : compactContents ? null : (
          <>
            {!composed && viewLabel && (
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium [overflow-wrap:anywhere]">{viewLabel}</p>
                {grainLabel}
              </div>
            )}
            {composed && view === 'editions' ? (
              identity.descriptions.length > 0 && (
                <SubjectListSlot at="tools">
                  <details className="space-y-2">
                    <NativeDisclosureSummary className={style.disclosure}>
                      {m.subject_about({}, o)}
                    </NativeDisclosureSummary>
                    <LiteraryDescription identity={identity} locale={locale} />
                  </details>
                </SubjectListSlot>
              )
            ) : (
              <LiteraryDescription identity={identity} locale={locale} />
            )}
            {view === 'overview' && !composed && <LiteraryNames identity={identity} locale={locale} />}
            {view === 'contents' && <p className={style.muted}>{m.literary_reader_detail_hint({}, o)}</p>}
          </>
        )}
      </header>
      {!retired && (
        <>
          <div
            data-slot="literary-reader-body"
            className={
              compactContents || view === 'editions'
                ? 'min-w-0 space-y-5'
                : 'min-w-0 space-y-6 border-t border-border pt-5 sm:space-y-8 sm:pt-6'
            }
          >
            {identity.limited && (
              <p role="status" className={style.muted}>
                {m.literary_grain_terms_more({}, o)}
              </p>
            )}
            {children}
          </div>
          {!compactContents && (
            <footer className="min-w-0 space-y-4 border-t border-border pt-5 sm:pt-6">
              <nav aria-label={m.literary_reader_title({}, o)} className="flex flex-wrap items-center gap-x-6 gap-y-2">
                {shelfType && <BookShelfLink locale={locale} type={shelfType} subjectId={identity.id} />}
                {editionHref && view !== 'editions' && (
                  <a className={style.link} href={editionHref}>
                    {m.literary_reader_editions({}, o)}
                  </a>
                )}
                {factsHref && (
                  <a className={style.link} href={factsHref}>
                    {m.literary_reader_facts({}, o)}
                  </a>
                )}
                {sourcesHref && (
                  <a className={style.link} href={sourcesHref}>
                    {m.subject_sources({}, o)}
                  </a>
                )}
              </nav>
              <details className="space-y-2">
                <NativeDisclosureSummary className={style.disclosure}>
                  {m.literary_reader_about_reading({}, o)}
                </NativeDisclosureSummary>
                <div className="max-w-prose space-y-2">
                  <p className={style.muted}>{scopeText ?? m.literary_reader_scope({}, o)}</p>
                  <p className={style.muted}>{m.literary_reader_return({}, o)}</p>
                </div>
              </details>
            </footer>
          )}
        </>
      )}
    </section>
  );
}
