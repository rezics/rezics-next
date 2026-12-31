import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Info } from 'lucide-react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { CoverList } from '../../pages/cover-list';
import type { Item, RowValue } from '../../pages/overview-context';
import { SpoilerBlur } from '@rezics/ui/spoiler-blur';
import { m } from '../../../paraglide/messages.js';
import {
  withSubjectVisitReturn,
  workCastVisitReturn,
  workCastVisitReturnFragment,
} from '../../pages/subject-visit-navigation';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { ValueExplanationEntry } from '../value-explanation-entry';
import type { CreditVisit } from '../credit-inspection/model';
import type { LinkProps } from '../../pages/shared';
import { castWindow } from './model';
import { CHARACTER_QUALIFIER } from '../../../subject/cast';

type Presentation = 'character' | 'credit-order';
type WorkCastReturn = NonNullable<ReturnType<typeof workCastVisitReturn>>;
type WorkCastValue = RowValue & {
  subject?: string | null | undefined;
  subjectLabel?: string | undefined;
  realm?: string | undefined;
};

export type WorkCastNavigation = {
  view?: string;
  node?: string;
  cursor?: string | null;
  hasPrevious?: boolean;
  hasNext?: boolean;
  pages?: Extract<ComponentProps<typeof VisitedPageNavigation>, { href: unknown }> | undefined;
  returnHistory?: readonly (string | null)[] | undefined;
  returnState?: WorkCastReturn | undefined;
  restartHref?: string | undefined;
};

const castLink = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start text-start', 'underline');

function optionClass(selected: boolean): string {
  return cn(buttonVariants({ variant: selected ? 'default' : 'outline' }), 'ui-control justify-start text-start');
}

function contextId(value: RowValue): string {
  return value.context?.id ?? PAGE_GLOBAL_CONTEXT;
}

function castAddressAt(baseHref: string, address: WorkCastReturn): string {
  const base = baseHref.split('#', 1)[0]!;
  const { history: _history, ...fixedAddress } = address;
  const fixedFragment = workCastVisitReturnFragment(fixedAddress);
  const historyBudget = Math.max(0, 32768 - base.length - fixedFragment.length - 16);
  return `${base}${workCastVisitReturnFragment(address, historyBudget)}`;
}

function returnAddress(
  value: WorkCastValue,
  navigation: WorkCastNavigation | undefined,
  presentation: Presentation,
  focus: { statement: string; character?: string },
): string | undefined {
  if (!value.subject || !focus.statement) return;
  const identity = { id: value.subject, label: value.subjectLabel ?? value.unlabelled };
  const href =
    navigation?.view && navigation.view !== 'overview'
      ? subjectViewHref(identity, value.locale, navigation.view)
      : subjectHref(identity, value.locale).href;
  const url = new URL(href, 'https://rezics.invalid');
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  if (realm) url.searchParams.set('realm', realm);
  if (navigation?.view && navigation.view !== 'overview' && navigation.node)
    url.searchParams.set('node', navigation.node);
  if (navigation?.view && navigation.view !== 'overview' && navigation.cursor)
    url.searchParams.set('cursor', navigation.cursor);
  const returnSelection: WorkCastReturn = {
    context: contextId(value),
    node: navigation?.node ?? 'work-cast',
    presentation,
    statement: focus.statement,
    ...(focus.character ? { character: focus.character } : {}),
    ...(navigation?.returnHistory ? { history: [...navigation.returnHistory] } : {}),
  };
  return castAddressAt(`${url.pathname}${url.search}`, returnSelection);
}

function restartAddress(value: WorkCastValue, navigation: WorkCastNavigation | undefined): string | undefined {
  if (!value.subject) return;
  const identity = { id: value.subject, label: value.subjectLabel ?? value.unlabelled };
  const href =
    navigation?.view && navigation.view !== 'overview'
      ? subjectViewHref(identity, value.locale, navigation.view)
      : subjectHref(identity, value.locale).href;
  const url = new URL(href, 'https://rezics.invalid');
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  if (realm) url.searchParams.set('realm', realm);
  if (navigation?.view && navigation.view !== 'overview' && navigation.node)
    url.searchParams.set('node', navigation.node);
  return `${url.pathname}${url.search}`;
}

function subjectIdFromHref(href: string): string | undefined {
  try {
    const segment = new URL(href, 'https://rezics.invalid').pathname.split('/')[3];
    return segment ? decodeURIComponent(segment) : undefined;
  } catch {
    return;
  }
}

type ReturnFocusIntent = {
  key: string;
  addressKey: string;
  status: 'pending' | 'cancelled' | 'consumed';
  origin: Element | null;
};

function currentHeading(root: HTMLDivElement | null): HTMLElement | null {
  const section = root?.closest<HTMLElement>('section[aria-labelledby]');
  const document = section?.ownerDocument;
  const labelledBy = section?.getAttribute('aria-labelledby')?.split(/\s+/) ?? [];
  for (const id of labelledBy) {
    const heading = document?.getElementById(id);
    if (heading && /^H[1-6]$/.test(heading.tagName)) return heading;
  }
  return null;
}

function canReceiveRestoredFocus(target: HTMLElement): boolean {
  if (
    !target.isConnected ||
    target.closest('[hidden], [inert], [aria-hidden="true"]') ||
    target.getClientRects().length === 0
  )
    return false;
  const view = target.ownerDocument.defaultView;
  if (!view) return false;
  for (let ancestor: HTMLElement | null = target; ancestor; ancestor = ancestor.parentElement) {
    const style = view.getComputedStyle(ancestor);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  }
  return true;
}

function InspectTab({ href, lang, className, children }: LinkProps) {
  return (
    <a
      href={href}
      lang={lang}
      className={cn(
        className,
        'ms-0 size-8 shrink-0 justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
      )}
      title={typeof children === 'string' ? children : undefined}
    >
      <Info className="size-4" aria-hidden="true" />
      <span className="sr-only">{children}</span>
    </a>
  );
}

function OriginalCredit({ item, value, returnTo }: { item: Item; value: WorkCastValue; returnTo: string | undefined }) {
  const options = { locale: value.locale as never };
  if (!item.credit) return null;
  return (
    <ValueExplanationEntry
      id={item.credit.holder}
      property={item.credit.statement.property.id}
      statement={item.credit.statement.id}
      context={contextId(value)}
      {...(value.context?.population.kind === 'realm' ? { realm: value.context.population.id } : {})}
      title={value.subjectLabel ?? value.unlabelled}
      locale={value.locale}
      {...(returnTo ? { returnTo } : {})}
      label={m.work_cast_inspect_original({}, options)}
      link={InspectTab}
    />
  );
}

/** A presentation of one admitted forward cast page. Inspection and target visits retain exact current identities. */
export function WorkCastWindow({
  items,
  value,
  creditVisit,
  label,
  navigation,
  itemVisit,
}: {
  items: Item[];
  value: WorkCastValue;
  creditVisit?: CreditVisit | undefined;
  label: string;
  navigation?: WorkCastNavigation | undefined;
  itemVisit?: ComponentProps<typeof CoverList>['itemVisit'];
}) {
  const locationHash = typeof window === 'undefined' ? undefined : window.location.hash;
  const initialReturn = useMemo(
    () => navigation?.returnState ?? (locationHash !== undefined ? workCastVisitReturn(locationHash) : undefined),
    [navigation?.returnState, locationHash],
  );
  const currentContext = contextId(value);
  const currentNode = navigation?.node ?? initialReturn?.node;
  const returnKey = JSON.stringify(initialReturn ?? null);
  const returnFocusKey = JSON.stringify([
    returnKey,
    currentContext,
    currentNode ?? null,
    initialReturn?.statement ?? null,
    initialReturn?.character ?? null,
  ]);
  const [presentation, setPresentation] = useState<Presentation>(() =>
    initialReturn?.context === currentContext && (!currentNode || initialReturn.node === currentNode)
      ? initialReturn.presentation
      : 'character',
  );
  const [returnChanged, setReturnChanged] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const returnFocusIntent = useRef<ReturnFocusIntent | null>(null);
  const disclosedTargets = new Set(
    items.flatMap((item) => [
      ...(item.label.text.trim() ? [item.id] : []),
      ...(item.qualified ?? []).flatMap((note) => (note.subject?.label.trim() ? [note.subject.id] : [])),
    ]),
  );
  const projected = useMemo(() => castWindow(items), [items]);
  const options = { locale: value.locale as never };
  const fallbackRestart = restartAddress(value, navigation);
  const restartHref = navigation?.restartHref ?? fallbackRestart;
  const pages = navigation?.pages;

  useLayoutEffect(() => {
    if (returnKey === 'null') return;
    const element = root.current;
    const ownerDocument = element?.ownerDocument;
    if (!element || !ownerDocument) return;
    let intent = returnFocusIntent.current;
    if (!intent || intent.addressKey !== returnKey) {
      intent = { key: returnFocusKey, addressKey: returnKey, status: 'pending', origin: ownerDocument.activeElement };
      returnFocusIntent.current = intent;
    } else if (intent.key !== returnFocusKey) {
      intent.key = returnFocusKey;
    }
    if (intent.status !== 'pending') return;

    const heading = currentHeading(element);
    const onFocusIn = (event: FocusEvent) => {
      if (intent.status !== 'pending') return;
      if (
        event.target === intent.origin ||
        event.target === ownerDocument.body ||
        event.target === ownerDocument.documentElement ||
        event.target === heading
      )
        return;
      intent.status = 'cancelled';
    };
    ownerDocument.addEventListener('focusin', onFocusIn, true);
    return () => ownerDocument.removeEventListener('focusin', onFocusIn, true);
  }, [returnFocusKey, returnKey]);

  useEffect(() => {
    if (!initialReturn) return;
    const intent = returnFocusIntent.current;
    const element = root.current;
    const ownerDocument = element?.ownerDocument;
    if (!intent || intent.key !== returnFocusKey || !element || !ownerDocument || intent.status === 'consumed') return;

    const heading = currentHeading(element);
    const ownsFocus = () => {
      if (intent.status !== 'pending') return false;
      const active = ownerDocument.activeElement;
      if (
        active === intent.origin ||
        active === ownerDocument.body ||
        active === ownerDocument.documentElement ||
        active === heading
      )
        return true;
      intent.status = 'cancelled';
      return false;
    };
    const focusOnce = (target: HTMLElement | null) => {
      if (intent.status !== 'pending') return;
      const stillOwnsFocus = ownsFocus();
      if (!stillOwnsFocus) return;
      intent.status = 'consumed';
      if (!target || !canReceiveRestoredFocus(target)) return;
      target.tabIndex = -1;
      target.focus();
    };

    if (
      initialReturn.context !== currentContext ||
      (navigation?.node !== undefined && initialReturn.node !== navigation.node)
    ) {
      if (intent.status === 'pending') setPresentation('character');
      setReturnChanged(true);
      focusOnce(heading);
      return;
    }
    if (!initialReturn.statement) {
      setReturnChanged(false);
      focusOnce(null);
      return;
    }
    const admitted = initialReturn.character
      ? projected.groups.some(
          (group) =>
            group.character.id === initialReturn.character &&
            group.performances.some((entry) => entry.performer.statement === initialReturn.statement),
        )
      : items.some((item) => item.statement === initialReturn.statement && !item.gated);
    const selector = initialReturn.character
      ? `li[data-statement="${initialReturn.statement}"][data-character="${initialReturn.character}"]`
      : `[data-statement="${initialReturn.statement}"]`;
    const row = admitted ? root.current?.querySelector<HTMLElement>(selector) : null;
    if (!row || !canReceiveRestoredFocus(row)) {
      setReturnChanged(true);
      focusOnce(heading);
      return;
    }
    setReturnChanged(false);
    focusOnce(row);
  }, [returnFocusKey, returnKey, items, projected, currentContext, currentNode, navigation?.node, initialReturn]);

  function choosePresentation(next: Presentation) {
    if (returnFocusIntent.current?.status === 'pending') returnFocusIntent.current.status = 'cancelled';
    setPresentation(next);
  }

  function valueFor(focus: { statement: string; character?: string }): RowValue & { subject?: string | null } {
    const CurrentLink = value.link;
    const TargetLink = ({ href, lang, className, children }: LinkProps) => {
      const id = subjectIdFromHref(href);
      if (!id || !focus.statement || !disclosedTargets.has(id))
        return (
          <span lang={lang} className={className}>
            {children}
          </span>
        );
      const address = returnAddress(value, navigation, presentation, focus);
      const destination = new URL(href, 'https://rezics.invalid');
      const realm =
        value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
      if (realm) destination.searchParams.set('realm', realm);
      if (value.context) destination.searchParams.set('context', value.context.id);
      const target = destination.pathname + destination.search + destination.hash;
      return (
        <a
          href={address ? withSubjectVisitReturn(target, address, value.locale) : target}
          lang={lang}
          className={className}
        >
          {children}
        </a>
      );
    };
    const { subject: subjectId, ...rest } = value;
    return {
      ...rest,
      ...(subjectId !== undefined ? { subject: subjectId } : {}),
      link: ({ href, lang, className, children }: LinkProps) => {
        const id = subjectIdFromHref(href);
        if (id) {
          if (!disclosedTargets.has(id))
            return (
              <span lang={lang} className={className}>
                {children}
              </span>
            );
          return (
            <TargetLink href={href} lang={lang} className={className}>
              {children}
            </TargetLink>
          );
        }
        return (
          <CurrentLink href={href} lang={lang} className={className}>
            {children}
          </CurrentLink>
        );
      },
    };
  }

  function card(item: Item, focus: { statement: string; character?: string }, rowLabel: string) {
    const visibleItem = item.gated ? { ...item, gated: false } : item;
    const returnTo = returnAddress(value, navigation, presentation, focus);
    const content = (
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <CoverList
            items={[visibleItem]}
            value={valueFor(focus)}
            label={rowLabel}
            creditRole={label}
            creditVisit={creditVisit}
            {...(itemVisit ? { itemVisit } : {})}
          />
        </div>
        <OriginalCredit item={item} value={value} returnTo={returnTo} />
      </div>
    );
    return item.gated ? (
      <SpoilerBlur
        key={JSON.stringify([
          currentContext,
          currentNode,
          value.locale,
          value.reader.spoilerLevel,
          item.statement,
          item.label,
          item.qualified,
          item.credit,
        ])}
        label={value.spoilerShow}
        hideLabel={value.labels.spoilerHide ?? m.subject_spoiler_hide({}, options)}
      >
        {content}
      </SpoilerBlur>
    ) : (
      content
    );
  }

  return (
    <div ref={root} data-slot="work-cast-window" data-presentation={presentation} className="min-w-0 space-y-4">
      {returnChanged && (
        <div role="status" className="space-y-2">
          <p>{m.work_cast_window_changed({}, options)}</p>
          {restartHref && (
            <a data-slot="restart-group" className={castLink} href={restartHref}>
              {m.subject_relation_restart({}, options)}
            </a>
          )}
        </div>
      )}
      {projected.groups.length > 0 && (
        <ListToolbar
          label={m.work_cast_presentation({}, options)}
          className="gap-2"
          view={
            <>
              <button
                type="button"
                aria-pressed={presentation === 'character'}
                className={optionClass(presentation === 'character')}
                onClick={() => choosePresentation('character')}
              >
                {m.work_cast_group_by_character({}, options)}
              </button>
              <button
                type="button"
                aria-pressed={presentation === 'credit-order'}
                className={optionClass(presentation === 'credit-order')}
                onClick={() => choosePresentation('credit-order')}
              >
                {m.work_cast_by_performer({}, options)}
              </button>
            </>
          }
        />
      )}
      {projected.groups.length > 0 &&
        presentation === 'character' &&
        (navigation?.hasNext || navigation?.cursor || navigation?.hasPrevious) && (
          <p className="text-sm text-muted-foreground">{m.work_cast_window_scope({}, options)}</p>
        )}
      {items.length === 0 ? (
        <p role="status">{m.subject_relation_empty_page({}, options)}</p>
      ) : presentation === 'credit-order' || !projected.groups.length ? (
        <ol aria-label={label} className="min-w-0 list-none divide-y divide-border p-0">
          {items.map((item, index) => {
            const statement = item.statement ?? '';
            return (
              <li
                key={statement || index}
                data-statement={item.gated ? undefined : item.statement}
                data-work-cast-row={item.gated ? undefined : item.statement}
                className="min-w-0 py-3"
              >
                {card(item, { statement }, label)}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="min-w-0 space-y-6">
          {projected.groups.map(({ character, performances }) => {
            const first = performances[0]!.performer;
            const characterItem: Item = {
              id: character.id,
              label: {
                text: character.label,
                lang:
                  character.summary?.label && typeof character.summary.label === 'object'
                    ? character.summary.label.language
                    : undefined,
              },
              ...(character.summary ? { summary: character.summary } : {}),
              notes: [],
              statement: first.statement,
              gated: false,
            };
            return (
              <section
                key={character.id}
                aria-label={character.label}
                className="grid min-w-0 gap-3 border-t border-border pt-4 sm:grid-cols-2"
              >
                <CoverList
                  items={[characterItem]}
                  value={valueFor({ statement: first.statement!, character: character.id })}
                  label={m.work_cast_character({}, options)}
                  creditRole={m.work_cast_character({}, options)}
                />
                <ul aria-label={m.work_cast_performer({}, options)} className="min-w-0 space-y-4">
                  {performances.map(({ performer }) => {
                    const performerItem: Item = {
                      ...performer,
                      qualified: (performer.qualified ?? []).filter(
                        (note) => note.property !== CHARACTER_QUALIFIER || !note.subject,
                      ),
                    };
                    const focus = { statement: performer.statement!, character: character.id };
                    return (
                      <li
                        key={performer.statement}
                        data-statement={performer.statement}
                        data-character={character.id}
                        className="min-w-0 space-y-1"
                      >
                        {card(performerItem, focus, m.work_cast_performer({}, options))}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {projected.unpaired.length > 0 && (
            <section className="min-w-0 space-y-3">
              <h3 className="text-lg font-semibold">{m.work_cast_unpaired({}, options)}</h3>
              <div className="grid min-w-0 gap-4">
                {projected.unpaired.map((item, index) => {
                  const statement = item.statement ?? `unpaired-${index}`;
                  return (
                    <div
                      key={`${statement}:${index}`}
                      data-work-cast-row={item.gated ? undefined : item.statement}
                      className="min-w-0 py-3"
                    >
                      {card(item, { statement: item.statement ?? '' }, m.work_cast_unpaired({}, options))}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
      {pages && (
        <VisitedPageNavigation
          {...pages}
          href={(target) => {
            const history = navigation?.returnHistory ?? [];
            const index = history.indexOf(target ?? null);
            const previous =
              target === pages.offered
                ? [...history, navigation?.cursor ?? null]
                : history.slice(0, Math.max(0, index));
            return castAddressAt(pages.href(target), {
              context: currentContext,
              node: navigation?.node ?? 'work-cast',
              presentation,
              history: previous,
            });
          }}
        />
      )}
    </div>
  );
}
