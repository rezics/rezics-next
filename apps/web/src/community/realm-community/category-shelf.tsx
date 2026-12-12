import { useEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import type { CommunityVisitApplication, RealmPublicationCategory } from '../contract/visit';
import { ShelfContinuation, useShelfContinuationFocus } from '../publication-controls-view';
import { realmReadingSelection, realmShelfReturn } from '../realm-reading-return';
import type { PublishedSubject, RealmHome } from '../realm-page-model';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { useShelfList } from '../realm-queries';
import { CategoryLocator } from './category-locator';
import { CategoryRow } from './category-row';
import { categoryPresentation } from './category-presentation';
import { RealmShelfSection } from './shelf-section';
import { CategoryReference } from './tag-reference';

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
  const presentation = categoryPresentation[category];
  const title = presentation.title();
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
      if (cursor) await shelf.restore(cursor);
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
  const confirmed = () =>
    Boolean(identity && current() && !shelf.busy && shelf.continuation?.current());
  return (
    <RealmShelfSection
      node={category}
      title={title}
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
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 basis-56 text-sm leading-relaxed text-muted-foreground">
          {presentation.guide()}
        </p>
        {identity && (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-2">
            <Follow targetId={identity.id} />
            {confirmed() && <CategoryReference category={category} path={returnTo} current={confirmed} />}
          </div>
        )}
      </div>
      {identity && (
        <CategoryLocator
          key={JSON.stringify([realm.id, locale, identity.id])}
          items={shelf.items}
          locale={locale}
          category={category}
          current={confirmed}
        />
      )}
      {shelf.items.length ? (
        <ul role="list" aria-label={title} className="min-w-0 sm:space-y-1">
          {shelf.items.map((subject) => (
            <CategoryRow
              category={category}
              key={subject.id}
              application={application}
              realmId={realm.id}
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
