import { Cover } from '@rezics/ui/cover';
import { LibraryRailItem } from '@rezics/ui/library-rail';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronFirst, ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { coverSubject } from '../subject-row';
import type { RailMembersModel, RailSelection } from './rail-model';

export { useRailMembers } from './rail-window';
export type { RailMembersModel, RailSelection } from './rail-model';

function notice(model: RailMembersModel) {
  switch (model.state) {
    case 'idle':
      return null;
    case 'loaded':
      return model.rows.length
        ? null
        : model.first || model.previous || model.next
          ? m.library_rail_members_sparse()
          : m.library_collection_empty();
    case 'loading':
      return m.library_rail_members_loading();
    case 'preparing':
      return m.library_rail_members_preparing();
    case 'unavailable':
      return m.library_rail_members_unavailable();
    case 'denied':
      return m.library_rail_members_denied();
    case 'closed':
      return m.platform_closed_message();
    case 'missing':
      return m.library_rail_members_missing();
    case 'stale':
      return model.first ? m.library_collection_move_expired() : m.library_rail_members_unavailable();
  }
}

function Thumbnail({ member }: Pick<RailSelection, 'member'>) {
  const { subject } = member;
  if (!subject) return <FileText aria-hidden className="m-auto h-full w-4 text-muted-foreground" />;
  return (
    <Cover
      inline
      decorative
      size="fill"
      subject={coverSubject(subject)}
      cover={subject.cover?.withheld ? null : subject.cover}
      src={coverSrc}
    />
  );
}

/** Members are links, independent of their group's disclosure and collection-level destination. */
export function RailMembers({
  model,
  moving,
  current,
  renderLink,
}: {
  model: RailMembersModel;
  moving: RefObject<Element | null>;
  current?: string | null | undefined;
  renderLink?: ((selection: RailSelection, content: ReactNode) => ReactNode) | undefined;
}) {
  const host = useRef<HTMLDivElement>(null);
  const status = notice(model);
  // The window owner admits this model in its layout effect. Respect focus moved elsewhere
  // while waiting, including a dismissed chooser or a replacement navigation host.
  useEffect(() => {
    const root = host.current;
    if (!root || !moving.current) return;
    const active = root.ownerDocument.activeElement;
    if (
      !moving.current.contains(root) ||
      !model.current() ||
      (active !== root.ownerDocument.body && active !== root && active !== root.closest('[role="dialog"]'))
    ) {
      moving.current = null;
      return;
    }
    if (model.state === 'loading') {
      root.focus({ preventScroll: true });
      return;
    }
    moving.current = null;
    (root.querySelector<HTMLElement>('a, button') ?? root).focus();
  }, [model, moving]);
  const move = (action: () => void) => {
    if (!model.current()) return;
    moving.current = host.current?.closest('[data-library-rail]') ?? null;
    host.current?.focus({ preventScroll: true });
    action();
  };
  const controls = [
    [model.first, m.library_window_first(), ChevronFirst],
    [model.previous, m.library_window_previous(), ChevronLeft],
    [model.next, m.search_window_next(), ChevronRight],
  ] as const;
  return (
    <div ref={host} tabIndex={-1} className="min-w-0 outline-none">
      {status && (
        <p role="status" className="px-2 py-1 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
          {status}
        </p>
      )}
      {model.rows.map((selection, index) => {
        if (!selection)
          return (
            <LibraryRailItem
              key={index}
              label={<span className="text-muted-foreground">{m.library_subject_unavailable()}</span>}
            />
          );
        const { key, title, member, href, position } = selection;
        const selected = key === current;
        const repeated = model.selections.some((row) => row.key !== key && row.title === title);
        return (
          <LibraryRailItem
            key={key}
            thumbnail={<Thumbnail member={member} />}
            label={
              <bdi className="line-clamp-2" lang={member.subject?.labelLanguage}>
                {title}
              </bdi>
            }
            detail={repeated ? m.library_collection_position_on_page({ position }) : undefined}
            current={selected}
            render={(content) =>
              renderLink ? (
                renderLink(selection, content)
              ) : (
                <a href={href} aria-current={selected ? 'page' : undefined}>
                  {content}
                </a>
              )
            }
          />
        );
      })}
      <div className="flex min-w-0 flex-wrap items-center gap-0.5 empty:hidden">
        {model.retry && (
          <Button
            className="ui-control-sm h-auto max-w-full py-2 text-start whitespace-normal"
            variant="ghost"
            size="sm"
            onClick={() => move(model.retry!)}
            type="button"
          >
            {m.library_window_retry()}
          </Button>
        )}
        {controls.map(([action, label, Icon]) =>
          action ? (
            <Button
              key={label}
              type="button"
              size="icon-sm"
              variant="ghost"
              className="max-sm:size-11 pointer-coarse:size-11"
              onClick={() => move(action)}
              aria-label={label}
              title={label}
            >
              <Icon aria-hidden className="size-4 rtl:rotate-180" />
            </Button>
          ) : null,
        )}
      </div>
    </div>
  );
}
