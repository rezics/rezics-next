import type { ZonePage } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { useId, type KeyboardEvent } from 'react';
import { m } from '../../../paraglide/messages.js';
import { zoneRouteHref } from '../../../zones/visit';
import type { EditorState } from './model';
import { Destination, type Repair } from './guide-destination';
import { pageTop, type GuideLink, type GuideReview } from './guide-links';
import type { Entry } from './guide-triage';
const path = (route: string) => (route ? '/' + route : m.zone_home());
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

function guestDescription(guest: Entry['guest'], link: GuideLink) {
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

export function GuideRow({
  entry,
  review,
  open,
  editing,
  disabled,
  editable,
  checks,
  hasPass,
  zoneId,
  locale,
  onToggle,
  onEdit,
  onNavigate,
  onPreview,
  onRepair,
}: {
  entry: Entry;
  review: GuideReview;
  open: boolean;
  editing: boolean;
  disabled: boolean;
  editable: boolean;
  checks: EditorState['guestChecks'] | undefined;
  hasPass: boolean;
  zoneId: string;
  locale: string;
  onToggle: () => void;
  onEdit: (editing: boolean) => void;
  onNavigate: (e: KeyboardEvent<HTMLButtonElement>) => void;
  onPreview: (target: ZonePage) => void;
  onRepair: Repair;
}) {
  const { link, guest, words, previous } = entry;
  const { target } = link;
  const title = pageTop(link.suffix) ? link.title : link.heading;
  const repeats = link.index >= 0 && review.labels.get(link.name);
  const main = !hasPass && target && checks?.get(target.id);
  const details = useId();
  const reader = guest === 'open' && !disabled;
  return (
    <li className="min-w-0 wrap-anywhere">
      <button
        type="button"
        data-guide-row=""
        aria-keyshortcuts="ArrowUp ArrowDown Home End"
        aria-expanded={open}
        aria-controls={open ? details : undefined}
        disabled={disabled}
        onClick={onToggle}
        onKeyDown={onNavigate}
        className="ui-touch-target flex w-full scroll-my-24 items-center gap-2 rounded-sm px-1 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-expanded:bg-muted"
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-xs text-muted-foreground">
            <bdi>{path(link.source.route)}</bdi> ·{' '}
            <bdi dir="ltr">
              {link.index < 0 ? 'Section' : 'LinkGrid'} · {link.block}
              {link.index >= 0 && ' · ' + (link.index + 1)}
            </bdi>
          </span>
          <span>
            <strong lang={link.label.lang} dir="auto">
              {link.label.text.trim() ? link.label.text : m.zone_words_empty()}
            </strong>
            {' → '}
            <bdi dir="ltr">
              /{link.path}
              {link.suffix}
            </bdi>
          </span>
          {link.alias && target && (
            <span>
              {m.zone_links_alias()} → <bdi>{path(target.route)}</bdi>
            </span>
          )}
          {link.rewrite !== undefined && (
            <span>
              {m.zone_links_save()} →{' '}
              <bdi dir="ltr">
                /{link.rewrite}
                {link.suffix}
              </bdi>
            </span>
          )}
          {previous && (
            <span>
              {m.zone_triage_label()} · <bdi lang={previous.lang}>{previous.text}</bdi> → <bdi>{link.label.text}</bdi>
            </span>
          )}
          {link.issue && (
            <span className={link.issue === 'unchecked' ? 'text-muted-foreground' : 'font-medium text-destructive'}>
              {description(link)}
            </span>
          )}
          {hasPass && (
            <span
              className={
                guest === 'missing' || guest === 'source' || guest === 'heading'
                  ? 'font-medium text-destructive'
                  : 'text-muted-foreground'
              }
            >
              {m.zone_anchors_guest()} · {guestDescription(guest, link)}
            </span>
          )}
          {words && <span>{m.zone_triage_wording()}</span>}
        </span>
        <ChevronDown aria-hidden className={open ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'} />
      </button>
      {open && (
        <div id={details} className="space-y-1 px-1 py-2">
          {!!repeats && repeats > 1 && <p>{m.zone_words_repeated({ count: repeats })}</p>}
          {title && !link.issue && (
            <p>
              {m.zone_words_destination()} · <bdi lang={title.lang}>{title.text}</bdi>
            </p>
          )}
          {link.suffix === '#' && !link.issue && <p>{m.zone_links_top()}</p>}
          {words && <p>{m.zone_words_unknown()}</p>}
          {main && !link.alias && !link.suffix && !link.issue && (
            <p>
              {m.zone_editor_route()} ·{' '}
              {main === 'open'
                ? m.zone_guide_opened()
                : main === 'missing'
                  ? m.zone_guide_closed()
                  : m.zone_guide_unknown()}
            </p>
          )}
          {reader && (
            <div className="flex flex-wrap gap-x-4">
              {link.index >= 0 && (
                <a
                  className="ui-touch-target inline-flex min-h-11 max-w-full items-center gap-1 underline underline-offset-4"
                  href={zoneRouteHref(locale, zoneId, link.source.route)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {m.zone_words_source()} <ExternalLink aria-hidden className="size-4 shrink-0" />
                </a>
              )}
              <a
                className="ui-touch-target inline-flex min-h-11 max-w-full items-center gap-1 underline underline-offset-4"
                href={zoneRouteHref(locale, zoneId, link.path) + link.suffix}
                target="_blank"
                rel="noopener noreferrer"
              >
                {m.zone_editor_open()} <ExternalLink aria-hidden className="size-4 shrink-0" />
              </a>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {editable && (
              <Button
                className="ui-control"
                variant="outline"
                disabled={disabled}
                aria-expanded={editing}
                onClick={() => onEdit(!editing)}
              >
                {editing ? m.action_cancel() : m.zone_links_change()}
              </Button>
            )}
            {target && checks && link.issue !== 'hidden' && !editing && (
              <Button className="ui-control" variant="link" disabled={disabled} onClick={() => onPreview(target)}>
                {m.zone_links_preview()}
              </Button>
            )}
          </div>
          {editing && editable && <Destination link={link} review={review} disabled={disabled} onRepair={onRepair} />}
        </div>
      )}
    </li>
  );
}
