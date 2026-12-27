import type { ZonePage } from '@rezics/composition';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { m } from '../../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../../search/catalogue-page-navigation';
import { validZoneFocus, zoneRouteHref } from '../../../zones/visit';
import type { EditorState } from './model';
import { guestDestination, type GuideLink, type GuideReview } from './guide-links';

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

type Repair = (link: GuideLink, route: string, suffix: string) => void;

function Destination({
  review,
  link,
  onRepair,
  disabled,
}: {
  review: GuideReview;
  link: GuideLink;
  onRepair: Repair;
  disabled: boolean;
}) {
  const choices = review.choices.filter(({ page }) => link.index >= 0 || (page !== link.source && page.route));
  const [id, choose] = useState(link.target?.id);
  const [node, focus] = useState(link.heading?.node ?? '');
  const target = choices.find((item) => item.page.id === id);
  const headings = link.index >= 0 ? target?.headings.filter((item) => validZoneFocus(item.node)) : undefined;
  const suffix = headings?.some((item) => item.node === node) ? '?focus=' + node : '';
  if (!choices.length) return <p>{m.zone_links_add()}</p>;
  return (
    <div className="space-y-3 py-2">
      <ChoiceField
        wrap
        label={m.zone_links_target()}
        value={target?.page.id ?? ''}
        disabled={disabled}
        items={[{ value: '', label: '—' }, ...choices.map(({ page }) => ({ value: page.id, label: path(page.route) }))]}
        onValueChange={(value) => {
          choose(value);
          focus('');
        }}
      />
      {!!headings?.length && (
        <ChoiceField
          wrap
          label={m.zone_links_location()}
          value={suffix ? node : ''}
          disabled={disabled}
          items={[
            { value: '', label: m.zone_links_top() },
            ...headings.map((heading) => ({
              value: heading.node,
              label: heading.text + ' · ' + heading.node,
              lang: heading.lang,
            })),
          ]}
          onValueChange={focus}
        />
      )}
      {target && (
        <p className="wrap-anywhere">
          <bdi dir="ltr">
            /{target.page.route}
            {suffix}
          </bdi>
        </p>
      )}
      <Button
        className="ui-control"
        disabled={disabled || !target || (target.page.route === link.path && suffix === link.suffix)}
        onClick={() => {
          if (target) onRepair(link, target.page.route, suffix);
        }}
      >
        {m.zone_links_replace()}
      </Button>
    </div>
  );
}

export function GuideReferences({
  review,
  ref,
  selected,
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
  const [editing, setEditing] = useState<string>();
  const region = useRef<HTMLDetailsElement>(null);
  const issues = new Set(review.issues);
  const incoming = review.links.filter((link) => link.target === selected && link.source !== selected);
  const links = [
    ...new Set([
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
          const open = editing === id;
          return (
            <li key={id} className="@container py-3 wrap-anywhere">
              <div className="flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <p>
                    <strong>
                      <bdi>{path(link.source.route)}</bdi>
                    </strong>{' '}
                    · <bdi lang={link.label.lang}>{link.label.text}</bdi>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <bdi dir="ltr">
                      {link.index < 0 ? 'Section' : 'LinkGrid'} · {link.block}
                      {link.index >= 0 && ' · ' + (link.index + 1)}
                    </bdi>
                  </p>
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
                  {link.heading && (
                    <p>
                      <span className="text-muted-foreground">{m.zone_links_location()} · </span>
                      <bdi lang={link.heading.lang}>{link.heading.text}</bdi>
                    </p>
                  )}
                  {link.issue && !(guest === 'heading' && link.issue === 'heading') && (
                    <p className={issues.has(link) ? 'font-medium text-destructive' : 'text-muted-foreground'}>
                      {description(link)}
                    </p>
                  )}
                  {guideChecks ? (
                    <p
                      className={
                        guest === 'heading' || guest === 'missing' || guest === 'source'
                          ? 'font-medium text-destructive'
                          : undefined
                      }
                    >
                      {m.zone_anchors_guest()} ·{' '}
                      {guest === 'open'
                        ? link.suffix
                          ? m.zone_anchors_found()
                          : m.zone_guide_opened()
                        : guest === 'missing'
                          ? m.zone_guide_closed()
                          : guest === 'heading'
                            ? m.zone_links_heading()
                            : guest === 'source'
                              ? m.zone_anchors_source()
                              : guest
                                ? m.zone_guide_unknown()
                                : m.zone_guide_unchecked()}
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
                      onClick={() => setEditing(open ? undefined : id)}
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
