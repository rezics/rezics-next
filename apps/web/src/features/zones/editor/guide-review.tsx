import type { ZonePage } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { m } from '../../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../../search/catalogue-page-navigation';
import { zoneRouteHref } from '../../../zones/visit';
import { Destination, type Repair } from './guide-destination';
import type { EditorState } from './model';
import { guestDestination, guestWording, pageTop, type GuideLink, type GuideReview } from './guide-links';

const windowSize = 5;
const path = (route: string) => (route ? '/' + route : m.zone_home());
const key = (link: GuideLink) => [link.source.id, link.block, link.index].join(':');

function description(link: GuideLink) {
  switch (link.issue) {
    case 'missing':
      return m.zone_links_missing();
    case 'hidden':
      return m.zone_links_hidden();
    case 'heading':
      return m.zone_links_heading();
    case 'section':
      return m.zone_links_section();
    case 'unchecked':
      return m.zone_links_unchecked();
  }
}

function guestDescription(guest: ReturnType<typeof guestDestination>, link: GuideLink) {
  switch (guest) {
    case 'open':
      return pageTop(link.suffix) ? m.zone_guide_opened() : m.zone_anchors_found();
    case 'missing':
      return m.zone_guide_closed();
    case 'heading':
      return m.zone_links_heading();
    case 'source':
      return m.zone_anchors_source();
    case 'unconfirmed':
      return m.zone_guide_unknown();
    default:
      return m.zone_guide_unchecked();
  }
}

export function GuideReferences({
  review,
  ref,
  selected,
  draft,
  checks,
  guideChecks,
  zoneId,
  locale,
  onCheck,
  disabled,
  editable,
  onRepair,
  onPreview,
}: {
  review: GuideReview;
  ref: Ref<() => void>;
  selected: ZonePage;
  draft: boolean;
  checks: EditorState['guestChecks'] | undefined;
  guideChecks: EditorState['guideChecks'];
  zoneId: string;
  locale: string;
  onCheck: (() => void) | undefined;
  disabled: boolean;
  editable: boolean;
  onRepair: Repair;
  onPreview: (target: ZonePage) => void;
}) {
  const [position, setPosition] = useState(1);
  const [editing, setEditing] = useState<GuideLink>();
  const [lastRepair, setLastRepair] = useState<string>();
  const region = useRef<HTMLDetailsElement>(null);
  const issues = new Set(review.issues);
  const incoming = review.links.filter((link) => link.target === selected && link.source !== selected);
  const repaired = lastRepair && review.links.find((link) => key(link) === lastRepair);
  const links = [
    ...new Set([
      ...(repaired ? [repaired] : []),
      ...issues,
      ...review.links.filter((link) => {
        const guest = guestDestination(link, guideChecks);
        return guest && guest !== 'open';
      }),
      ...incoming,
      ...review.links.filter((link) => link.rewrite !== undefined),
      ...review.links.filter((link) => link.source === selected),
      ...review.links,
    ]),
  ];
  const count = Math.ceil(links.length / windowSize);
  const current = Math.min(count, position);
  function move(number: number) {
    setEditing(undefined);
    setPosition(number);
    requestAnimationFrame(() => {
      const summary = region.current?.querySelector('summary');
      summary?.focus();
      region.current?.scrollIntoView({ block: 'start' });
    });
  }
  useImperativeHandle(ref, () => () => {
    if (region.current) region.current.open = true;
    move(1);
  });
  return (
    <NativeDisclosure
      id="zone-references"
      ref={region}
      className="scroll-mt-24 border-b [&>div]:space-y-2"
      label={
        <>
          {m.zone_links_title({ count: incoming.length })}
          {issues.size > 0 && (
            <span className="ms-2 text-destructive">{m.zone_links_issues({ count: issues.size })}</span>
          )}
        </>
      }
    >
      <p className="text-muted-foreground">{m.zone_links_scope()}</p>
      {onCheck && (
        <Button className="ui-control" variant="outline" disabled={disabled} onClick={onCheck}>
          {m.zone_guide_check()}
        </Button>
      )}
      <ol className="divide-y">
        {links.slice((current - 1) * windowSize, current * windowSize).map((link) => {
          const id = key(link);
          const target = link.target;
          const guest = guestDestination(link, guideChecks);
          const main = !guideChecks && target && checks?.get(target.id);
          const open = editing === link;
          const title = pageTop(link.suffix) ? link.title : link.heading;
          const repeats = link.index >= 0 && review.labels.get(link.name);
          const sourceHref =
            guest === 'open' && !disabled && link.index >= 0
              ? zoneRouteHref(locale, zoneId, link.source.route)
              : undefined;
          return (
            <li key={id} className="@container py-3 wrap-anywhere">
              <div className="flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    {draft && <>{m.zone_words_draft()} · </>}
                    {sourceHref ? (
                      <a
                        className="ui-touch-target inline-flex min-h-11 max-w-full items-center gap-1 text-sm text-foreground underline underline-offset-4"
                        href={sourceHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={m.zone_words_source()}
                      >
                        <span className="sr-only">{m.zone_words_source()} </span>
                        <bdi>{path(link.source.route)}</bdi>
                        <ExternalLink aria-hidden className="size-4 shrink-0" />
                      </a>
                    ) : (
                      <bdi>{path(link.source.route)}</bdi>
                    )}{' '}
                    ·{' '}
                    <bdi dir="ltr">
                      {link.index < 0 ? 'Section' : 'LinkGrid'} · {link.block}
                      {link.index >= 0 && ' · ' + (link.index + 1)}
                    </bdi>
                    {repeats && repeats > 1 && <> · {m.zone_words_repeated({ count: repeats })}</>}
                  </p>
                  <p>
                    <span className="text-muted-foreground">
                      {link.index < 0 ? m.zone_links_location() : m.zone_words_text()} ·{' '}
                    </span>
                    <strong>
                      <bdi lang={link.label.lang}>
                        {link.label.text.trim() ? link.label.text : m.zone_words_empty()}
                      </bdi>
                    </strong>
                  </p>
                  {title && !link.issue && (
                    <p>
                      <span className="text-muted-foreground">{m.zone_words_destination()} · </span>
                      <bdi lang={title.lang}>{title.text}</bdi>
                    </p>
                  )}
                  <p>
                    {guest === 'open' && !disabled ? (
                      <a
                        className="ui-touch-target inline-flex min-h-11 max-w-full items-center gap-2 font-medium underline underline-offset-4"
                        href={zoneRouteHref(locale, zoneId, link.path) + link.suffix}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={m.zone_editor_open()}
                      >
                        <span className="sr-only">{m.zone_editor_open()} </span>
                        <bdi dir="ltr">
                          /{link.path}
                          {link.suffix}
                        </bdi>
                        <ExternalLink aria-hidden className="size-4 shrink-0" />
                      </a>
                    ) : (
                      <bdi dir="ltr">
                        /{link.path}
                        {link.suffix}
                      </bdi>
                    )}
                    {link.alias && target && (
                      <>
                        {' '}
                        · {m.zone_links_alias()} → <bdi>{path(target.route)}</bdi>
                      </>
                    )}
                  </p>
                  {link.rewrite !== undefined && (
                    <p>
                      {m.zone_links_save()} →{' '}
                      <bdi dir="ltr">
                        /{link.rewrite}
                        {link.suffix}
                      </bdi>
                    </p>
                  )}
                  {link.suffix === '#' && !link.issue && <p>{m.zone_links_top()}</p>}
                  {link.issue && !(guest === 'heading' && link.issue === 'heading') && (
                    <p className={issues.has(link) ? 'font-medium text-destructive' : 'text-muted-foreground'}>
                      {description(link)}
                    </p>
                  )}
                  {guest === 'open' && guideChecks && !guestWording(link, guideChecks) && (
                    <p className="font-medium">{m.zone_words_unknown()}</p>
                  )}
                  {guideChecks ? (
                    <p
                      className={
                        guest === 'heading' || guest === 'missing' || guest === 'source'
                          ? 'font-medium text-destructive'
                          : undefined
                      }
                    >
                      {m.zone_anchors_guest()} · {guestDescription(guest, link)}
                    </p>
                  ) : main && !link.alias && !link.suffix && !link.issue ? (
                    <p>
                      {m.zone_editor_route()} ·{' '}
                      {main === 'open'
                        ? m.zone_guide_opened()
                        : main === 'missing'
                          ? m.zone_guide_closed()
                          : m.zone_guide_unknown()}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 @lg:max-w-[48%] @lg:justify-end">
                  {editable && (
                    <Button
                      className="ui-control"
                      variant="outline"
                      disabled={disabled}
                      aria-expanded={open}
                      onClick={() => setEditing(open ? undefined : link)}
                    >
                      {open ? m.action_cancel() : m.zone_links_change()}
                    </Button>
                  )}
                  {target && checks && link.issue !== 'hidden' && (
                    <Button className="ui-control" variant="link" disabled={disabled} onClick={() => onPreview(target)}>
                      {m.zone_links_preview()}
                    </Button>
                  )}
                </div>
              </div>
              {open && editable && (
                <Destination
                  link={link}
                  review={review}
                  disabled={disabled}
                  onRepair={(...args) => {
                    setLastRepair(id);
                    onRepair(...args);
                    move(1);
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
      {count > 1 && (
        <CataloguePageNavigation
          page={current}
          pages={count}
          onPageChange={move}
          disabled={disabled}
          labels={{
            navigation: m.zone_links_target(),
            previous: m.search_window_previous(),
            next: m.search_window_next(),
            page: (page) => m.library_window_number({ page }),
          }}
        />
      )}
    </NativeDisclosure>
  );
}
