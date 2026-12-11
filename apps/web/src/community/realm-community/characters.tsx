import { useEffect, useRef } from 'react';
import { sharedRatio } from '@rezics/ui/cover';
import { CoverCard, CoverPreview } from '@rezics/ui/cover-card';
import { m } from '../../paraglide/messages.js';
import type { CommunityVisitApplication } from '../contract/visit';
import { ShelfContinuation, useShelfContinuationFocus } from '../publication-controls-view';
import { realmReadingSelection, realmShelfReturn } from '../realm-reading-return';
import type { PublishedSubject, RealmHome } from '../realm-page-model';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { useShelfList } from '../realm-queries';
import { RealmLatest } from './latest';
import { RealmShelfSection } from './shelf-section';

export function RealmCharacters({
  application,
  realm,
  returnTo,
  onReadingChange,
}: {
  application: CommunityVisitApplication;
  realm: RealmHome;
  returnTo: string;
  onReadingChange: (href: string) => void;
}) {
  const { locale, Follow } = application;
  const title = m.character_person_characters();
  const lifetime = useRealmPageLifetime();
  const reading = application.reading(realm.id, locale);
  const characters = useShelfList<PublishedSubject>(
    { items: [], next: null, unavailable: 0, credentialMode: realm.credentialMode ?? 'anonymous' },
    (input) => reading.transport.publications({ ...input, category: 'characters' }),
    lifetime,
    reading.requireReaderOrigin,
  );
  const focus = useShelfContinuationFocus(characters, title);
  const selection = realmReadingSelection(returnTo);
  const cursor = selection.node === 'characters' ? selection.cursor : undefined;
  const returnFocus = selection.node === 'characters' ? selection.focus : undefined;
  const restoreFocus = useRef(Boolean(returnFocus));
  const current = () => !lifetime || lifetime.current();
  useEffect(() => {
    let live = true;
    const cancelFocus = () => {
      restoreFocus.current = false;
    };
    document.addEventListener('pointerdown', cancelFocus);
    document.addEventListener('focusin', cancelFocus);
    queueMicrotask(async () => {
      if (!live || !current()) return;
      if (cursor) await characters.restore(cursor);
      else await characters.load(true);
    });
    return () => {
      live = false;
      document.removeEventListener('pointerdown', cancelFocus);
      document.removeEventListener('focusin', cancelFocus);
    };
  }, [cursor, lifetime, returnTo]);
  useEffect(() => {
    const receipt = characters.continuation;
    if (characters.busy || !receipt?.current()) return;
    if (restoreFocus.current) {
      restoreFocus.current = false;
      if (document.activeElement === document.body) {
        const selected = returnFocus ? document.getElementById(returnFocus) : null;
        (characters.failure ? focus.recoveryRef.current : (selected ?? focus.boundaryRef.current))?.focus();
      }
    }
    if (characters.failure) return;
    const address = realmShelfReturn({ href: returnTo, locale, node: 'characters', cursor: receipt.cursor });
    if (address) onReadingChange(address);
  }, [
    characters.busy,
    characters.continuation,
    characters.failure,
    focus.boundaryRef,
    focus.recoveryRef,
    locale,
    onReadingChange,
    returnFocus,
    returnTo,
  ]);
  const ready = Boolean(characters.continuation || characters.failure);
  const cards = characters.items.map((subject) => ({
    subject,
    cover: { id: subject.id, types: subject.types, title: subject.label ?? m.library_subject_unavailable() },
  }));
  return (
    <div className="@container/discovery min-w-0">
      <div className="grid min-w-0 items-start gap-x-10 gap-y-4 @3xl/discovery:grid-cols-[minmax(0,1fr)_minmax(18rem,0.85fr)]">
        <RealmShelfSection
          node="characters"
          title={title}
          focus={focus}
          continuation={
            <ShelfContinuation
              {...characters}
              busy={characters.busy || !ready}
              label={m.inbox_load_more()}
              onContinue={focus.activate}
              recoveryRef={focus.recoveryRef}
            />
          }
        >
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-s-4 border-primary/60 ps-3">
            <p className="min-w-0 flex-1 basis-56 text-sm leading-relaxed text-muted-foreground">
              {m.rw_discover_characters()}
            </p>
            {characters.category && !characters.failure ? <Follow targetId={characters.category.id} /> : null}
          </div>
          {cards.length ? (
            <CoverPreview label={title} ratio={sharedRatio(cards.map(({ cover }) => cover))}>
              {cards.map(({ subject, cover }) => {
                const back = realmShelfReturn({
                  href: returnTo,
                  locale,
                  node: 'characters',
                  cursor: characters.cursors.get(subject.id),
                  id: subject.id,
                });
                return (
                  <div
                    key={subject.id}
                    id={`realm-character-${subject.id}`}
                    role="listitem"
                    ref={subject.id === focus.firstId ? focus.itemRef : undefined}
                    tabIndex={-1}
                    className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring"
                    onClickCapture={(event) => {
                      if (!current()) event.preventDefault();
                    }}
                    onAuxClickCapture={(event) => {
                      if (!current()) event.preventDefault();
                    }}
                    onContextMenu={(event) => {
                      if (!current()) event.preventDefault();
                    }}
                  >
                    <CoverCard
                      href={application.publicationHref(
                        { id: subject.id, label: cover.title },
                        realm.id,
                        back ?? '',
                        locale,
                        'discussion',
                      )}
                      cover={{ subject: cover, cover: subject.cover, src: application.coverSrc }}
                      title={cover.title}
                    />
                  </div>
                );
              })}
            </CoverPreview>
          ) : !characters.failure ? (
            <p role="status" className="text-sm text-muted-foreground">
              {!ready || characters.busy
                ? m.realm_shelf_loading()
                : characters.next
                  ? m.character_person_page_empty()
                  : m.search_no_results()}
            </p>
          ) : null}
        </RealmShelfSection>
        <RealmLatest realm={realm} locale={locale} viewer={application.session.subject} current={current} />
      </div>
    </div>
  );
}
