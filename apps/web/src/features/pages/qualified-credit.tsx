import type { CoverProps } from '@rezics/ui/cover';
import { CoverCard } from '@rezics/ui/cover-card';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { relationTargetHref } from './edition-work';
import type { RowValue } from './overview';
import type { QualifiedNote } from '../../subject/qualified-relations';
import { LanguageTag } from './values';
import type { LinkProps } from './shared';

/** Keep order available to the reader model and to source inspection only. */
function visibleNote(note: QualifiedNote, creditedSubject?: string, role?: string) {
  const field = note.property;
  if (field === 'schema:position' || field === 'wdt:P1545') return false;
  if (!note.value) return true;
  const text = note.value.normalize().trim();
  if (field === 'wdt:P1932') return text !== creditedSubject?.normalize().trim();
  // A linked qualifier is an independent destination unless its link moved to the heading.
  if (field === 'wdt:P3831' && role && !note.subject)
    return text.toLowerCase() !== role.normalize().trim().toLowerCase();
  return true;
}

/** Give screen readers the full qualifier name while keeping the visible credit compact. */
function noteLabel(note: QualifiedNote) {
  const { property, value, text } = note;
  if (
    !value ||
    !['wdt:P3831', 'wdt:P453', 'schema:character', 'wdt:P518', 'schema:inLanguage'].includes(property ?? '')
  )
    return text;
  return (
    <>
      <span className="sr-only">{text.slice(0, -value.length)}</span>
      {value}
    </>
  );
}

function ExactEditionLink({ href, lang, className, children }: LinkProps) {
  return (
    <a href={href} lang={lang} className={className} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** A wrapping current credit beside its subject cover; shadcn has no qualified-credit presentation. */
export function QualifiedCredit({
  title,
  titleLang,
  href,
  cover,
  notes,
  qualified,
  creditedSubject,
  creditRole,
  value,
  openInNewTab = false,
  inspection,
}: {
  title: string;
  titleLang?: string | undefined;
  href: string;
  cover: Omit<CoverProps, 'size'>;
  notes: readonly ReactNode[];
  qualified: readonly QualifiedNote[];
  creditedSubject?: string | undefined;
  creditRole?: string | undefined;
  value: RowValue;
  openInNewTab?: boolean;
  inspection?: ReactNode;
}) {
  const visible = qualified.filter((note) => visibleNote(note, creditedSubject, creditRole));
  const types = cover.subject.types;
  const avatar = types.includes('schema:Organization')
    ? 'organization'
    : types.includes('schema:Person') || types.includes('wd:Q95074')
      ? 'person'
      : undefined;
  return (
    <div className="min-w-0 [&_h3_a]:inline-block [&_h3_a]:max-w-full [&_h3_a]:whitespace-pre-wrap">
      <CoverCard
        density="small"
        creditAvatar={avatar}
        title={title}
        {...(titleLang ? { titleLang } : {})}
        href={href}
        link={openInNewTab ? ExactEditionLink : value.link}
        cover={{ ...cover, ...(value.ratio ? { ratio: value.ratio } : {}) }}
        essentialCredit={
          <>
            {(notes.length > 0 || visible.length > 0) && (
              <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm leading-6 whitespace-pre-wrap text-muted-foreground wrap-anywhere [&>li]:min-w-0 [&>li]:max-w-full">
                {notes.map((note, index) => (
                  <li key={`note-${index}`}>{note}</li>
                ))}
                {visible.map((note, index) => {
                  const quantity = note.quantity?.presentation;
                  const unit = quantity
                    ? (quantity.unitLabel ?? m.quantity_unit_unavailable({}, { locale: value.locale as never }))
                    : '';
                  return (
                    <li
                      key={`qualified-${index}`}
                      data-property={note.property}
                      className={
                        note.property === 'wdt:P3831' ||
                        note.property === 'wdt:P453' ||
                        note.property === 'schema:character'
                          ? 'font-medium'
                          : undefined
                      }
                    >
                      {quantity ? (
                        <span>
                          {note.text} {quantity.numbers}
                          {unit ? ` ${unit}` : ''}
                        </span>
                      ) : note.subject ? (
                        <value.link
                          href={relationTargetHref(note.subject, value.locale, value.context)}
                          lang={note.language}
                          className="inline-block max-w-full text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {noteLabel(note)}
                        </value.link>
                      ) : (
                        <span lang={note.language}>{noteLabel(note)}</span>
                      )}
                      {note.language && (
                        <>
                          {' '}
                          <LanguageTag lang={note.language} locale={value.locale} />
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {inspection}
          </>
        }
      />
    </div>
  );
}
