import { IdentifierDetail } from '../../../../resource-identifier';
import { useId, useLayoutEffect, useRef } from 'react';
import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';
import type { GameReaderReady } from '../model';
import { subjectHref, subjectUrlForView } from '../../../../subject/load-subject';
import type { WorkReadingLink } from '../../work-reading-port';
import { action, linkClass } from './controls';
import { GameEvidence } from './evidence';

export type EditionSelection = {
  page: GameReaderReady;
  row: GameReaderReady['editions'][number];
  opener: HTMLButtonElement;
  keyboard: boolean;
};

/** A selection belongs to this exact admitted row object, never a release label or target ID. */
export function EditionInspection({
  panelId,
  row,
  selection,
  page,
  locale,
  current,
  link: Link,
  close,
}: {
  panelId: string;
  row: EditionSelection['row'];
  selection: EditionSelection | undefined;
  page: GameReaderReady;
  locale: string;
  current: () => boolean;
  link: WorkReadingLink;
  close: () => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const o = { locale: locale as never };
  useLayoutEffect(() => {
    if (selection?.keyboard && current() && document.activeElement === selection.opener) heading.current?.focus();
  }, [selection]);
  if (selection && (!current() || selection.page !== page || selection.row !== row || !page.editions.includes(row)))
    return null;
  const statement = row.assertion;
  const releasedType = row.summary?.type ?? row.type;
  const related = Object.fromEntries(
    Object.entries(row.related ?? {}).map(([key, item]) => [
      key,
      {
        type: item.type,
        labels: item.label ? { [item.label.language]: item.label.value } : {},
      },
    ]),
  );
  return (
    <section
      ref={panel}
      id={selection ? panelId : undefined}
      aria-labelledby={selection ? id : undefined}
      data-slot={selection ? 'game-edition-inspection' : undefined}
      className={cn('min-w-0', selection && 'space-y-4 border-s-2 border-primary ps-4 wrap-anywhere sm:ps-5')}
    >
      {selection && (
        <>
          <h4
            ref={heading}
            tabIndex={-1}
            id={id}
            className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.game_reader_inspection({}, o)}
          </h4>
          <p className="max-w-prose text-sm text-muted-foreground">
            {statement ? m.game_reader_association_meaning({}, o) : m.game_reader_assertion_unavailable({}, o)}
          </p>
          {row.summary?.label?.value ? (
            <p lang={row.summary.label.language} className="break-words text-lg font-semibold">
              {row.summary.label.value}
            </p>
          ) : (
            <p>{m.work_parts_unresolved({}, o)}</p>
          )}
          {statement &&
          row.summary?.label?.value &&
          row.summary.id === row.subject &&
          page.editionTypes.includes(row.summary.type) ? (
            <nav className="flex min-w-0 flex-wrap gap-x-4 gap-y-2" aria-label={m.game_reader_open({}, o)}>
              <Link
                className={linkClass}
                href={subjectHref({ id: row.summary.id, label: row.summary.label.value }, locale).href}
              >
                {m.game_reader_open({}, o)}
              </Link>
              <Link
                className={linkClass}
                href={subjectUrlForView(
                  subjectHref({ id: row.summary.id, label: row.summary.label.value }, locale),
                  'release',
                )}
              >
                {m.game_reader_release_detail({}, o)}
              </Link>
            </nav>
          ) : null}
          <dl className="grid min-w-0 gap-x-5 gap-y-3 border-y border-border py-3 text-sm sm:grid-cols-2">
            <IdentifierDetail label={m.game_reader_holder({}, o)} value={row.subject} locale={locale} />
            <IdentifierDetail label={m.game_reader_statement({}, o)} value={row.statement} locale={locale} />
            <IdentifierDetail label={m.statement_consent_relationship({}, o)} value={row.property} locale={locale} />
            {statement?.value.type === 'value' && typeof statement.value.content === 'string' ? (
              <IdentifierDetail label={m.relation_target({}, o)} value={statement.value.content} locale={locale} />
            ) : (
              <div>
                <dt className="font-medium">{m.relation_target({}, o)}</dt>
                <dd>{m.game_reader_assertion_unavailable({}, o)}</dd>
              </div>
            )}
            {releasedType && (
              <IdentifierDetail label={m.game_reader_released_type({}, o)} value={releasedType} locale={locale} />
            )}
            {statement && (
              <IdentifierDetail
                label={m.value_proposal_release({}, o)}
                value={statement.rezics.release}
                locale={locale}
              />
            )}
          </dl>
          {statement && (
            <>
              <p className="border-t border-border pt-3">
                {m.candidate_rank({}, o)}: <code>{statement.rank}</code>
              </p>
              <h5 className="font-semibold">{m.subject_qualifiers({}, o)}</h5>
              {!statement.qualifiers.length ? <p>{m.game_reader_no_qualifiers({}, o)}</p> : null}
            </>
          )}
        </>
      )}
      {/* The same native disclosure keeps the reader's place while the surrounding inspection changes. */}
      {statement ? (
        <GameEvidence
          showRecord={!selection}
          statement={statement}
          page={page}
          related={related}
          locale={locale}
          link={Link}
        />
      ) : (
        <p role={selection ? 'status' : undefined}>{m.game_reader_assertion_unavailable({}, o)}</p>
      )}
      {selection && statement && !statement.references.length ? <p>{m.game_reader_no_references({}, o)}</p> : null}
      {selection && (
        <button
          type="button"
          className={cn(buttonVariants({ variant: 'outline' }), action)}
          onClick={(event) => {
            if (!current()) return;
            const { opener, keyboard } = selection;
            const restore =
              event.detail === 0 && keyboard && opener.isConnected && !!panel.current?.contains(document.activeElement);
            close();
            if (restore) opener.focus();
          }}
        >
          {m.game_reader_close_inspection({}, o)}
        </button>
      )}
    </section>
  );
}
