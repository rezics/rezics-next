import type { SelectedContext } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';

const recoveryLinkClass = 'inline-flex min-h-10 min-w-0 items-center font-medium underline underline-offset-4';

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
  href,
  locale,
}: {
  context?: SelectedContext | undefined;
  realm?: string | undefined;
  href: string;
  locale: string;
}) {
  if (!realm && context?.population.kind !== 'realm') return null;
  const o = { locale: locale as never };
  const selected = context?.population.kind === 'realm' ? context.population : undefined;
  const selection = realm ?? selected?.id;
  return (
    <nav
      data-slot="page-context"
      aria-label={m.subject_context_navigation({}, o)}
      className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm wrap-anywhere"
    >
      {selected ? (
        <a
          className={recoveryLinkClass}
          href={`/${locale}/realms/${selected.id}`}
          title={m.subject_context_return({ title: selected.title }, o)}
        >
          {m.subject_context_selected({ title: selected.title }, o)}
        </a>
      ) : (
        <p className="text-muted-foreground">
          <strong className="font-medium text-foreground">{m.subject_context_global({}, o)}</strong>
          {' · '}
          <span>{m.subject_context_fallback({}, o)}</span>
        </p>
      )}
      <div className="flex min-w-0 flex-wrap gap-x-4">
        <a className={recoveryLinkClass} href={contextHref(href, undefined, { resetSelection: true })}>
          {m.subject_context_switch_global({}, o)}
        </a>
        {!selected && selection && (
          <a className={recoveryLinkClass} href={contextHref(href, selection, { resetSelection: true })}>
            {m.subject_context_retry({}, o)}
          </a>
        )}
      </div>
    </nav>
  );
}
