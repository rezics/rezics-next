import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Printer } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { Locale } from '../paraglide/runtime.js';
import { useShellStyleNonce } from '../shell/csp-rendering/style-nonce';
import { languageName } from '../subject/language';
import { manuscriptCopy } from './manuscript-editor-copy';
import { exportCopy } from './manuscript-export-copy';
import type { ManuscriptPreview } from './manuscript-export-job';
import { sectionName, type ExportRow, type ExportSection, type ManuscriptFormat } from './manuscript-export-text';
import { proofCopy } from './manuscript-proof-copy';

// Print lays out the entire selection at once. Even a small file can contain many forced lines.
export function fitsProof(file: ManuscriptPreview, rows: ExportRow[]) {
  if (rows.length > 512 || file.blob.size > 2 * 1024 * 1024) return false;
  let breaks = 0;
  for (const chunk of file.pages)
    for (const char of chunk) if ((char === '\n' || char === '\r') && ++breaks > 24000) return false;
  return true;
}

type Section = { parts: string[]; body?: ExportSection; label: string };

// A part travels with its first selected chapter. Keep even trailing part titles in a full outline.
function proofSections(rows: ExportRow[], format: ManuscriptFormat) {
  const sections: Section[] = [];
  let parts: string[] = [];
  for (const row of rows) {
    const label = sectionName(row, format);
    if ('part' in row) parts.push(label);
    else {
      sections.push({ parts, body: row, label });
      parts = [];
    }
  }
  if (parts.length) sections.push({ parts, label: parts[0]! });
  sections.push({ parts: [], label: format.credits });
  return sections;
}

const stylesheet = `
.studio-proof {
  font: 12pt/1.55 Georgia, "Noto Serif", serif;
  overflow-wrap: anywhere;
  text-align: start;
}
.studio-proof[data-large] { font-size: 14pt; }
.studio-proof header {
  text-align: center;
  padding: 1.6em 0 1.1em;
  break-after: avoid;
}
.studio-proof h2 { margin: .35em 0; font: 600 1.55em/1.25 Georgia, "Noto Serif", serif; }
.studio-proof small { display: block; font-size: .8em; line-height: 1.5; }
.studio-proof header::after {
  content: "";
  display: block;
  width: 2.5em;
  margin: 1.25em auto .4em;
  border-bottom: 1px solid currentColor;
}
.studio-proof p { margin: 0; white-space: break-spaces; min-height: 1lh; unicode-bidi: plaintext; orphans: 3; widows: 3; }
.studio-proof p + p { text-indent: 1.25em; }
@media screen and (max-width: 640px) {
  .studio-proof header { padding: .75em 0 .45em; }
  .studio-proof header::after { margin-top: .65em; }
}
.studio-proof aside { margin: 1em 0; font-size: 10pt; break-inside: avoid; }
[data-studio-print] { display: none; }
@media print {
  @page {
    size: A5 portrait;
    margin: 20mm;
    @bottom-center { content: counter(page); font: 10pt Georgia, serif; color: black; }
  }
  @page spacer { @bottom-center { content: none; } }
  html, body {
    display: block !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: visible !important;
    background: white !important;
    color-scheme: only light !important;
    /* Do not capture an intermediate dark background during the print media switch. */
    transition-property: none !important;
  }
  body > :not([data-studio-print]) { display: none !important; }
  [data-studio-print] { display: block; color: black; }
  [data-studio-print] > * + * { break-before: page; }
  [data-studio-print] > div { page: spacer; height: 1mm; }
}
`;

type Props = {
  locale: Locale;
  format: ManuscriptFormat;
  title: string;
  byline: string;
  scope: string;
  outline: string;
  rows: ExportRow[];
  busy: boolean;
  onEdit: () => void;
  onPrint: (print: () => void) => void;
  children: ReactNode;
};

export function ManuscriptProof({
  locale,
  format,
  title,
  byline,
  scope,
  outline,
  rows,
  busy,
  onEdit,
  onPrint,
  children,
}: Props) {
  const nonce = useShellStyleNonce();
  const copy = proofCopy[locale];
  const sections = useMemo(() => proofSections(rows, format), [rows, format]);
  const [index, setIndex] = useState(0);
  const [large, setLarge] = useState(false);
  const [blanks, setBlanks] = useState(new Set<number>());
  const [printing, setPrinting] = useState(false);
  const current = sections[index]!;

  useEffect(() => {
    function clear() {
      setPrinting(false);
    }
    window.addEventListener('afterprint', clear);
    return () => window.removeEventListener('afterprint', clear);
  }, []);

  function print() {
    // Only the authorized invocation mounts the full private copy, outside the scrollable dialog.
    flushSync(() => setPrinting(true));
    try {
      window.print();
    } catch (error) {
      setPrinting(false);
      throw error;
    }
  }

  function section({ parts, body, label }: Section) {
    return (
      <article>
        <header>
          {parts.map((part, i) => (
            <small key={i}>
              <bdi>{part}</bdi>
            </small>
          ))}
          {body?.number === 0 && (
            <>
              <h2 dir="auto">{title}</h2>
              {byline && <div dir="auto">{byline}</div>}
              <small>{scope}</small>
            </>
          )}
          {body && (
            <>
              {body.number === 0 ? (
                <small>{label}</small>
              ) : (
                <h2 lang={body.language ?? ''} dir="auto">
                  {label}
                </h2>
              )}
              {body.language && <small>{languageName(body.language, locale) ?? body.language}</small>}
            </>
          )}
          {!body && !parts.length && <h2>{label}</h2>}
        </header>
        {body
          ? body.text.split(/\r\n?|\n/u).map((line, index) => (
              <p key={index} lang={body.language ?? ''} dir="auto">
                {line}
              </p>
            ))
          : !parts.length && (
              <>
                <small>
                  {format.structure} · <bdi>{outline}</bdi>
                </small>
                {rows.map((row) =>
                  'part' in row ? null : (
                    <aside key={row.number}>
                      <bdi>{sectionName(row, format)}</bdi> · {row.language ?? format.unknownLanguage}
                      {' · '}
                      <bdi>{row.licence}</bdi>
                      <br />
                      <bdi>{row.revision}</bdi>
                    </aside>
                  ),
                )}
              </>
            )}
      </article>
    );
  }

  return (
    <>
      <style nonce={nonce}>{stylesheet}</style>
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="ui-control" aria-disabled={busy} onClick={() => !busy && onPrint(print)}>
            <Printer aria-hidden />
            {busy ? manuscriptCopy[locale].confirming : copy.print}
          </Button>
          <Button type="button" className="ui-control" variant="outline" disabled={busy} onClick={onEdit}>
            {exportCopy[locale].edit}
          </Button>
        </div>
        {children}
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="tabular-nums">A5 · 20 mm · {large ? 14 : 12} pt</span>
          <label className="ui-touch-target flex items-center gap-2">
            <Checkbox disabled={busy} checked={large} onCheckedChange={setLarge} />
            {copy.large}
          </label>
        </div>
        <ChoiceField
          wrap
          aria-label={copy.proof}
          disabled={busy}
          items={sections.map(({ label }, i) => ({
            value: String(i),
            label: (blanks.has(i) ? copy.blank + ' · ' : '') + label,
          }))}
          value={String(index)}
          onValueChange={(value) => setIndex(Number(value))}
        />
        {!!current.body?.number && (
          <label className="ui-touch-target flex w-fit items-center gap-2">
            <Checkbox
              disabled={busy}
              checked={blanks.has(index)}
              onCheckedChange={(checked) => {
                const next = new Set(blanks);
                if (checked) next.add(index);
                else next.delete(index);
                setBlanks(next);
              }}
            />
            {copy.blank}
          </label>
        )}
        <div
          key={index}
          tabIndex={0}
          className="studio-proof max-h-[42dvh] overflow-auto border-y px-4 pb-8 sm:px-10"
          data-large={large || undefined}
        >
          {section(current)}
        </div>
        <p className="text-sm text-muted-foreground">{copy.driver}</p>
      </div>
      {printing &&
        createPortal(
          <main data-studio-print="" className="studio-proof" data-large={large || undefined}>
            {sections.map((entry, i) => (
              <Fragment key={i}>
                {blanks.has(i) && <div />}
                {section(entry)}
              </Fragment>
            ))}
          </main>,
          document.body,
        )}
    </>
  );
}
