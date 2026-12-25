import { useEffect, useRef, type RefObject } from 'react';
import { UI_LOCALES, type CompositionDocument } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { isLocale } from '../../../paraglide/runtime.js';
import { SiteAvatar } from '../manage/site-avatar';
import { ZoneHeaderTitle } from '../../../shell/zone-header';
import { zoneLabel } from '../../../zones/zone-title';
import { isZoneProse, ZoneProse, isZoneLead, ZoneLead } from '../../../zones/zone-prose';
import { bookEditorialNames } from '../../../zones/book-editorial-names';
import { bookOrderLabels } from '../../pages/editor-config';
import { pageText } from '../../pages/shared';
import { RoutePage, type RoutePageData } from '../../pages/route';
import { subjectPageMessages } from '../../pages/route-support';
import { receiveZonePage } from '../../../zones/receive';
import { ZoneComposedPage, ZonePageSurface, zonePageTitle } from '../../../zones/zone-shell';
import type { ZonePageResponse } from './model';
import { previewSources } from './preview-sources';

/** Static content uses the saved page appearance without registering a second reader masthead or search scope. */
export default function SavedPreview({
  page,
  request,
  route,
  locale,
  scope,
  collections,
  onEdit,
}: {
  page: ZonePageResponse;
  request: RefObject<HTMLElement | null>;
  route: string;
  locale: string;
  scope: readonly string[];
  collections: readonly { id: string; title: string }[];
  onEdit: ((id: string) => void) | undefined;
}) {
  const preview = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = preview.current;
    const active = target?.ownerDocument.activeElement;
    const trigger = request.current;
    request.current = null;
    if (!target || !trigger || (active && active !== target.ownerDocument.body && active !== trigger)) return;
    target.focus({ preventScroll: true });
    target.closest('section')?.querySelector('#zone-preview-heading')?.scrollIntoView({ block: 'start' });
  }, [page, request]);
  const received = receiveZonePage(page);
  const saved = page.document as CompositionDocument;
  const sources = previewSources(saved, page.reads);
  const label = zoneLabel(page.zone, locale);
  const display = new Intl.DisplayNames([locale], { type: 'language' });
  const readers = new Map<string, { title: string; languages: string[] }>();
  const list = new Intl.ListFormat(locale);
  for (const language of UI_LOCALES) {
    const name = zoneLabel(page.zone, language);
    if (!name?.lang) continue;
    const group = readers.get(name.lang) ?? { title: name.text, languages: new Array<string>() };
    group.languages.push(display.of(language) ?? language);
    readers.set(name.lang, group);
  }
  const surface = (
    <ZonePageSurface zone={page.zone} document={saved}>
      {(document) => (
        <RoutePage
          root={!route && isZoneLead(saved, page.zone, locale) ? ZoneLead : isZoneProse(saved) ? ZoneProse : undefined}
          page={{ ...page, route, document } as unknown as RoutePageData}
          locale={locale}
          heading={zonePageTitle(page.zone, route, locale)}
          messages={subjectPageMessages(locale)}
          renderJsonLd={false}
        />
      )}
    </ZonePageSurface>
  );
  const language = isLocale(locale) ? locale : 'en';
  const orders = bookOrderLabels(language);
  return (
    <>
      {sources.length > 0 && (
        <NativeDisclosure label={m.rwzonehandoff_sources()}>
          {scope.length > 0 && (
            <p className="mb-2 wrap-anywhere text-muted-foreground">
              {m.rwzonehandoff_scope()} · {scope.join(', ')}
            </p>
          )}
          <ul className="divide-y divide-border">
            {sources.map(({ id, title, key, available, source, types, filter, feed, section }) => {
              const label = pageText(section ? bookEditorialNames[language][section] : title, locale);
              const name = label.text || id;
              return (
                <li key={id} className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-1 py-3">
                  <div className="min-w-0 flex-1 basis-56 space-y-1 wrap-anywhere">
                    <p>
                      <strong lang={label.lang}>{name}</strong> · {m.rwzonehandoff_read({ key })}
                      {label.text && <code className="ms-2 text-xs text-muted-foreground">{id}</code>}
                      {!available && <> · {m.zone_editor_option_unavailable()}</>}
                    </p>
                    {feed && (
                      <p>
                        {m.bd_canvas_feed({}, { locale: language })} · {orders[feed.order]} ·{' '}
                        {m.bd_order_source({}, { locale: language })} · <code>{feed.source}</code>
                      </p>
                    )}
                    {types.length > 0 && (
                      <p>
                        {m.curation_type()} · {types.join(', ')}
                      </p>
                    )}
                    {source?.kind === 'collection' && (
                      <p>
                        {m.zone_editor_mounts()} ·{' '}
                        {collections.find((item) => item.id === source.id)?.title ?? source.id}
                      </p>
                    )}
                    {source?.kind === 'everything' && <p>{m.rwzonehandoff_all()}</p>}
                    {source?.kind === 'state' && (
                      <p>
                        {m.rwzonehandoff_state()} · {source.profileId} / {source.stateSetId} / {source.stateId}
                      </p>
                    )}
                    {filter && (
                      <NativeDisclosure label={m.rwzonehandoff_filter()}>
                        <code className="block max-h-52 overflow-auto text-xs whitespace-pre-wrap wrap-anywhere">
                          {typeof filter === 'string' ? filter : JSON.stringify(filter, null, 2)}
                        </code>
                      </NativeDisclosure>
                    )}
                  </div>
                  {onEdit && (
                    <Button variant="outline" size="sm" className="ui-control-sm" onClick={() => onEdit(id)}>
                      {m.rwzonehandoff_edit({ name })}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </NativeDisclosure>
      )}
      <div
        ref={preview}
        tabIndex={-1}
        role="group"
        aria-label={m.zone_editor_preview()}
        aria-describedby="zone-reader-note"
        className="min-w-0 scroll-my-24 overflow-hidden rounded-lg border bg-background px-3 pb-3 focus-visible:outline-2 focus-visible:outline-ring sm:px-4"
      >
        <div className="@container -mx-3 space-y-2 border-b bg-muted/40 px-3 py-3 sm:-mx-4 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <SiteAvatar zone={page.zone} />
            <ZoneHeaderTitle
              home={{ label: label?.text ?? m.zone_home(), ...(label?.lang ? { lang: label.lang } : {}) }}
            />
          </div>
          {readers.size > 1 && (
            <NativeDisclosure label={m.zone_editor_reader_names()}>
              <dl className="divide-y text-sm">
                {[...readers].map(([lang, { title, languages }]) => (
                  <div key={lang} className="space-y-1 py-2">
                    <dt className="font-medium wrap-anywhere">
                      <bdi lang={lang}>{title}</bdi>
                    </dt>
                    <dd className="text-muted-foreground">{list.format(languages)}</dd>
                  </div>
                ))}
              </dl>
            </NativeDisclosure>
          )}
        </div>
        {received && (sources.length || Object.keys(page.reads).length) ? (
          <ZoneComposedPage
            embedded
            page={received}
            visit={{ zoneId: page.zone.id, locale, target: { kind: 'route', route } }}
          />
        ) : (
          <>
            {surface}
            {saved.content.length === 0 && (
              <p role="status" className="p-4">
                {m.rw_zones_empty_page()}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}
