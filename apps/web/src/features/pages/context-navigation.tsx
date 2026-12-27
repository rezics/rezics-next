import type { SelectedContext } from '@rezics/composition';
import { ArrowLeft } from 'lucide-react';
import { realmReference } from '../../community/realm-place';
import { realmReadingSelection } from '../../community/realm-reading-return';
import { m } from '../../paraglide/messages.js';
import { withSubjectVisitReturn } from './subject-visit-navigation';

const recoveryLinkClass = 'inline-flex min-h-10 min-w-0 items-center font-medium underline underline-offset-4';

export function selectionLabel(selection: 'inherit' | 'replace', locale: string) {
  const options = { locale: locale as never };
  if (selection === 'inherit') return m.rwreading_inherited({}, options);
  if (selection === 'replace') return m.rwreading_selected({}, options);
}

/** Keep subject navigation in its population and reset continuation when changing selection. */
export function contextHref(href: string, realm?: string, options: { resetSelection?: boolean } = {}): string {
  if ((!realm && !options.resetSelection) || !/^\/[^/]+\/subjects\//.test(href)) return href;
  const url = new URL(href, 'https://rezics.invalid');
  if (options.resetSelection) {
    for (const key of ['realm', 'context', 'node', 'cursor']) url.searchParams.delete(key);
  }
  if (realm) url.searchParams.set('realm', realm);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Population labels come only from the current page response, including an explicitly labelled Global fallback. */
export function ContextNavigation({
  context,
  realm,
  shelf,
  href,
  locale,
}: {
  context?: SelectedContext | undefined;
  realm?: string | undefined;
  shelf?: string | undefined;
  href: string;
  locale: string;
}) {
  if (!realm && !shelf && context?.population.kind !== 'realm') return null;
  const o = { locale: locale as never };
  const selected = context?.population.kind === 'realm' ? context.population : undefined;
  const selection = realm ?? selected?.id;
  const destination = shelf ? withSubjectVisitReturn(href, shelf, locale) : href;
  const { node, compare } = realmReadingSelection(shelf);
  const book = /^\/[^/]+\/subjects\/[^/]+\/[^/?#]+/.exec(href)?.[0];
  return (
    <nav
      data-slot="page-context"
      aria-label={m.subject_context_navigation({}, o)}
      className="flex min-w-0 flex-wrap items-center gap-x-4 text-sm wrap-anywhere"
    >
      {shelf && (
        <a className="ui-touch-target inline-flex min-h-10 items-center gap-1 font-medium hover:underline" href={shelf}>
          <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          {node === 'works' ? m.rwreading_works({}, o) : m.realm_publication_back({}, o)}
        </a>
      )}
      {selected ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 max-sm:order-last max-sm:basis-full">
          <a
            className={recoveryLinkClass}
            href={`/${locale}/realms/${selected.id}`}
            title={m.subject_context_return({ title: selected.title }, o)}
          >
            {m.subject_context_selected({ title: selected.title }, o)}
          </a>
          {selected.address && (
            <bdi className="text-muted-foreground">{realmReference(selected.id, selected.address)}</bdi>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">
          <strong className="font-medium text-foreground">{m.subject_context_global({}, o)}</strong>
          {selection && (
            <>
              <span aria-hidden="true"> · </span>
              <span>{m.subject_context_fallback({}, o)}</span>
            </>
          )}
        </p>
      )}
      {compare && (
        <a className={recoveryLinkClass} href={compare}>
          {m.rwreading_previous({}, o)}
        </a>
      )}
      {!selection && shelf && book && node === 'works' && !compare && (
        <a
          className={`${recoveryLinkClass} sm:ms-auto`}
          href={withSubjectVisitReturn(`${book}/discussion#subject-community-realms`, shelf, locale)}
        >
          {m.rwreading_compare({}, o)}
        </a>
      )}
      {selection && (
        <div className="ms-auto flex min-w-0 flex-wrap gap-x-4">
          <a className={recoveryLinkClass} href={contextHref(destination, undefined, { resetSelection: true })}>
            {m.subject_context_switch_global({}, o)}
          </a>
          {!selected && (
            <a className={recoveryLinkClass} href={contextHref(destination, selection, { resetSelection: true })}>
              {m.subject_context_retry({}, o)}
            </a>
          )}
        </div>
      )}
    </nav>
  );
}
