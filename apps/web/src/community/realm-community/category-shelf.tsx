import { useEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import type { CommunityVisitApplication, RealmPublicationCategory } from '../contract/visit';
import { ShelfContinuation, useShelfContinuationFocus } from '../publication-controls-view';
import { isShelfRow, realmReadingSelection, realmShelfReturn, realmShelfRow } from '../realm-reading-return';
import { realmReference } from '../realm-place';
import type { PublishedSubject, RealmHome } from '../realm-page-model';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { useShelfList } from '../realm-queries';
import { CategoryLocator } from './category-locator';
import { CategoryRow } from './category-row';
import { categoryPresentation } from './category-presentation';
import { RealmShelfSection } from './shelf-section';
import { CategoryReference } from './discovery-reference';

export function CategoryShelf({
  category,
  application,
  realm,
  returnTo,
  onReadingChange,
}: {
  category: RealmPublicationCategory;
  application: CommunityVisitApplication;
  realm: RealmHome;
  returnTo: string;
  onReadingChange: (href: string) => void;
}) {
  const { locale, Follow } = application;
  const title = categoryPresentation[category].title();
  const lifetime = useRealmPageLifetime();
  const reading = application.reading(realm.id, locale);
  const shelf = useShelfList<PublishedSubject>(
    { items: [], next: null, unavailable: 0, credentialMode: realm.credentialMode ?? 'anonymous' },
    (input) => reading.transport.publications({ ...input, category }),
    lifetime,
    reading.requireReaderOrigin,
  );
  const focus = useShelfContinuationFocus(shelf, title);
  const selection = realmReadingSelection(returnTo);
  const cursor = selection.node === category ? selection.cursor : undefined;
  const returnFocus = selection.node === category ? selection.focus : undefined;
  const restoreFocus = useRef(Boolean(returnFocus));
  const current = () => !lifetime || lifetime.current();
  useEffect(() => {
    let live = true;
    const cancelFocus = () => {
      restoreFocus.current = false;
    };
    document.addEventListener('pointerdown', cancelFocus);
    document.addEventListener('focusin', cancelFocus);
    document.addEventListener('keydown', cancelFocus);
    document.addEventListener('wheel', cancelFocus, { passive: true });
    queueMicrotask(async () => {
      if (!live || !current()) return;
      if (cursor || (returnFocus && isShelfRow(returnTo))) await shelf.restore(cursor ?? null);
      else await shelf.load(true);
    });
    return () => {
      live = false;
      document.removeEventListener('pointerdown', cancelFocus);
      document.removeEventListener('focusin', cancelFocus);
      document.removeEventListener('keydown', cancelFocus);
      document.removeEventListener('wheel', cancelFocus);
    };
  }, [category, cursor, lifetime, returnTo]);
  useEffect(() => {
    const receipt = shelf.continuation;
    if (shelf.busy || !receipt?.current()) return;
    if (restoreFocus.current) {
      restoreFocus.current = false;
      if (document.activeElement === document.body) {
        const selected = returnFocus ? document.getElementById(returnFocus) : null;
        (shelf.failure ? focus.recoveryRef.current : (selected ?? focus.boundaryRef.current))?.focus();
      }
    }
    if (shelf.failure) return;
    const address = realmShelfReturn({ href: returnTo, locale, node: category, cursor: receipt.cursor });
    if (address) onReadingChange(address);
  }, [
    category,
    shelf.busy,
    shelf.continuation,
    shelf.failure,
    focus.boundaryRef,
    focus.recoveryRef,
    locale,
    onReadingChange,
    returnFocus,
    returnTo,
  ]);
  const ready = Boolean(shelf.continuation || shelf.failure);
  const identity = shelf.category?.key === category && !shelf.failure ? shelf.category : null;
  const confirmed = () => Boolean(identity && current() && !shelf.busy && shelf.continuation?.current());
  const returning = returnFocus?.startsWith(`realm-${realmShelfRow[category]}-`);
  const rowMissing =
    returning &&
    confirmed() &&
    !shelf.items.some((item) => returnFocus === `realm-${realmShelfRow[category]}-${item.id}`);
  return (
    <RealmShelfSection
      node={category}
      title={title}
      address={returning && realm.address ? realmReference(realm.id, realm.address) : undefined}
      focus={focus}
      continuation={
        <ShelfContinuation
          {...shelf}
          busy={shelf.busy || !ready}
          label={m.inbox_load_more()}
          onContinue={focus.activate}
          recoveryRef={focus.recoveryRef}
        />
      }
    >
      {identity ? (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-2 empty:hidden">
          <Follow targetId={identity.id} panelTarget={m.rwcatfollow_name({ realm: realm.title, category: title })} />
          {confirmed() && selection.compare && (
            <a
              className="ui-touch-target inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
              href={selection.compare}
              onClick={(event) => {
                if (!confirmed()) event.preventDefault();
              }}
            >
              {m.rwreading_previous()}
            </a>
          )}
          {confirmed() ? <CategoryReference category={category} path={returnTo} current={confirmed} /> : null}
        </div>
      ) : null}
      {identity && (
        <CategoryLocator
          key={JSON.stringify([realm.id, locale, identity.id])}
          items={shelf.items}
          locale={locale}
          category={category}
          current={current}
        />
      )}
      {rowMissing && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.rwreading_moved()}
        </p>
      )}
      {shelf.items.length ? (
        <ul role="list" aria-label={title} className="min-w-0 sm:space-y-1">
          {shelf.items.map((subject) => (
            <CategoryRow
              category={category}
              key={subject.id}
              application={application}
              realmId={realm.id}
              address={realm.address}
              subject={subject}
              back={
                realmShelfReturn({
                  href: returnTo,
                  locale,
                  node: category,
                  cursor: shelf.cursors.get(subject.id),
                  id: subject.id,
                }) ?? ''
              }
              itemRef={subject.id === focus.firstId ? focus.itemRef : undefined}
              current={current}
            />
          ))}
        </ul>
      ) : !shelf.failure ? (
        <p role="status" className="text-sm text-muted-foreground">
          {!ready || shelf.busy
            ? m.realm_shelf_loading()
            : shelf.next
              ? m.character_person_page_empty()
              : m.search_no_results()}
        </p>
      ) : null}
    </RealmShelfSection>
  );
}
