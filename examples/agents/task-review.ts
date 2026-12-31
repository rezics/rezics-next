import type { createContinuityHost } from '@rezics/client/agent';
import { heading, keep, label, warning, type Line, type ReadScreen } from './task-terminal.ts';

export type Owner = ReturnType<typeof createContinuityHost>;
export type Status = Awaited<ReturnType<Owner['status']>>;
export type Results = Awaited<ReturnType<Owner['outcomes']>>;
type Approve = Parameters<Owner['review']>[1];
type Review = Parameters<Approve>[0];
type Preview = NonNullable<Review['preview']>;
type Item = Preview['items'][number] | Results['outcomes'][number];

export const instant = (time: number) => new Date(time).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
export const positions = (values: number[]) => values.join(', ') || 'none';
export const move = (index: number, key: string, length: number) =>
  Math.max(0, Math.min(length - 1, index + (key === 'up' ? -1 : 1)));

function name(item: Item) {
  if (item.kind === 'collection') return '#' + item.changeNo + '  ' + item.operation.replaceAll('_', ' ');
  const title = 'title' in item && item.title && label(item.title);
  if (title) return '“' + title + '”';
  return (item.available ? 'Subject' : 'Unavailable') + ' …' + item.subjectId.slice(-8);
}

function reference(item: Item) {
  if (item.kind === 'collection')
    return ['Occurrence  ' + item.occurrenceId, 'Member revision  ' + item.memberRevision];
  return [
    'Subject  ' + item.subjectId,
    'Entry revision  ' + item.revision,
    ...(item.incarnationId ? ['Incarnation  ' + item.incarnationId] : []),
  ];
}

function unavailable(item: Item) {
  return item.kind === 'shelf' && !item.available;
}

function effect(value: string) {
  if (value === 'applied') return keep('Link applied');
  if (value === 'not_applied') return warning('Link not applied');
  return warning('Link outcome unknown');
}

interface Entry {
  item: Item;
  badge: string;
  reason: string;
}

/** A sliding window is only for the terminal. Positions always refer to the complete host page. */
function list(entries: Entry[], focus: number): Line[] {
  const current = entries[focus];
  if (!current) return ['No items on this page.'];
  const start = Math.max(0, Math.min(focus - 3, entries.length - 8));
  const visible = entries.slice(start, start + 8);
  const lines: Line[] = [];
  if (visible.length < entries.length)
    lines.push('Items ' + (start + 1) + '–' + (start + visible.length) + ' of ' + entries.length);
  for (const [index, entry] of visible.entries()) {
    const n = start + index + 1;
    const prefix = (focus === n - 1 ? '› ' : '  ') + String(n).padStart(2) + '  ';
    const title = name(entry.item);
    const same = entry.item.kind === 'shelf' && entries.some((other) => other !== entry && name(other.item) === title);
    const disambiguate = same && entry.item.kind === 'shelf' ? '…' + entry.item.subjectId.slice(-6) + '  ' : '';
    const text = prefix + entry.badge + '  ' + disambiguate + title;
    lines.push({ clip: focus === n - 1 ? heading(text) : text });
  }
  lines.push('', heading('Item ' + (focus + 1)) + '  ' + name(current.item));
  if (current.reason) lines.push(current.reason);
  lines.push(...reference(current.item));
  return lines;
}

export function previewRows(preview: Preview, focus: number, selected?: number[], link?: number, pending = false) {
  const entries = preview.items.map((item) => {
    if (unavailable(item))
      return { item, badge: warning('Skip'), reason: 'Subject unavailable in the shelf read. Cannot be kept.' };
    const proposed = preview.proposed?.includes(item.position);
    const text = preview.reasons?.find((note) => note.position === item.position)?.text;
    let reason = '';
    if (pending) reason = 'Approved selection for the outstanding link.';
    else if (text) reason = 'Assistant suggestion (unverified)  “' + label(text) + '”';
    else if (proposed !== undefined) reason = proposed ? 'Suggested to keep.' : 'Left out of the suggestion.';
    let badge = proposed ? keep('Pick') : '   ·';
    if (selected) badge = selected.includes(item.position) ? keep('Keep') : 'Pass';
    if (link === item.position) badge = pending ? warning('Link') : keep('Link');
    return { item, badge, reason };
  });
  return list(entries, focus);
}

export function resultRows(result: Results, focus: number) {
  const entries = result.outcomes.map((item) => {
    const badge = item.outcome === 'selected' ? keep('Kept') : item.outcome === 'passed' ? 'Pass' : warning('Skip');
    const reason = unavailable(item)
      ? 'Skipped because the Subject was unavailable.'
      : item.outcome === 'selected'
        ? 'Kept in the approved local selection.'
        : 'Outside the approved selection. Passed locally.';
    return { item, badge, reason };
  });
  const lines = list(entries, focus);
  const linked = result.outcomes.findIndex((item) => item.link);
  const link = result.outcomes[linked]?.link;
  if (link) {
    if ('versionId' in link && link.versionId) lines.unshift('Returned memo version  ' + link.versionId);
    lines.unshift('Item ' + (linked + 1) + '  ' + effect(link.effect));
  }
  if (result.gap) lines.unshift(warning('Missing history acknowledged. Results remain partial.'));
  if (result.shelfChange === 'items')
    lines.unshift(
      warning('Shelf changed. This records the original decision. Review from the previous position again.'),
    );
  if (result.shelfChange === 'end') lines.unshift(warning('The shelf boundary changed. Check the next page.'));
  return lines;
}

export function pendingLines(status: Status) {
  if (!status.pending) return [];
  const { position, effect: value, retryAt } = status.pending;
  return [
    warning('Unresolved memo write  ·  Item ' + position),
    effect(value),
    'Expected memo version  ' + status.expectedVersionId,
    ...(value !== 'applied' ? ['Earliest retry  ' + instant(retryAt)] : []),
    'A sent request can still take effect.',
  ];
}

function decisionLines(preview: Preview, selected: number[]) {
  const pass = preview.items.filter((item) => !unavailable(item) && !selected.includes(item.position));
  const skip = preview.items.filter(unavailable);
  return [
    ...preview.items.flatMap((item) => [
      heading(
        item.position + '  ' + (unavailable(item) ? 'Skip' : selected.includes(item.position) ? 'Keep' : 'Pass'),
      ) +
        '  ' +
        name(item) +
        '  ·  Rev ' +
        (item.kind === 'shelf' ? item.revision : item.memberRevision),
      item.kind === 'shelf' ? item.subjectId : item.occurrenceId,
      ...(item.kind === 'shelf' && item.incarnationId && selected.includes(item.position)
        ? ['Incarnation  ' + item.incarnationId]
        : []),
    ]),
    '',
    'Keep  ' + positions(selected),
    'Pass  ' + positions(pass.map((item) => item.position)),
    ...(skip.length ? ['Unavailable  ' + positions(skip.map((item) => item.position))] : []),
  ];
}

function memoLines(view: Review) {
  return view.memo
    ? ['Private memo  ' + view.memo.memoId, 'Current version  ' + view.memo.versionId]
    : ['Local only. The memo was not read.'];
}

async function resolveLink(
  read: ReadScreen,
  identity: string[],
  status: Status,
  view: Review,
): Promise<'cancel' | 'reconcile' | 'retry'> {
  const { pending, preview, memo } = view;
  if (!pending || !preview?.proposed) return 'cancel';
  const target = preview.items[pending.position - 1];
  if (target?.kind !== 'shelf') return 'cancel';
  const linked = memo?.linkedPositions.includes(pending.position);
  const retry =
    memo &&
    !linked &&
    memo.freeSlots > 0 &&
    memo.versionId === view.expectedVersionId &&
    pending.effect !== 'applied' &&
    !status.stale &&
    !view.stale &&
    Date.now() >= pending.retryAt;
  const details = [
    ...pendingLines(status),
    'Subject  ' + target.subjectId,
    ...memoLines(view),
    ...(memo
      ? [
          linked
            ? 'Currently linked.'
            : memo.hiddenLinks
              ? warning('Some links are hidden. Check this memo with catalogue access.')
              : 'Currently absent.',
          'Current links cannot prove who wrote them.',
        ]
      : []),
    ...(view.stale
      ? [warning('The shelf changed. Reconcile the earlier decision, then review the current shelf.')]
      : []),
    '',
    'Reconcile saves the reported effect as shown and ends retries, even when unknown.',
    retry
      ? 'Retry sends the same request with the original key.'
      : 'Retry unavailable. Check access, source, memo version and retry time.',
  ];
  const action = await read({
    title: 'Review the outstanding link',
    lines: details,
    keys: { a: 'Reconcile', ...(retry && { r: 'Retry' }), escape: 'Back' },
  });
  if (action !== 'a' && !(retry && action === 'r')) return 'cancel';
  const confirm = action === 'r' ? 'retry' : 'reconcile';
  const answer = await read({
    title: confirm === 'retry' ? 'Retry this exact memo link?' : 'End retries and save this outcome?',
    lines: [...identity, ...decisionLines(preview, preview.proposed), ...details],
    confirm,
    keys: { escape: 'Back' },
  });
  return answer === confirm ? confirm : 'cancel';
}

/** Edit only the fresh view supplied by the owner callback. Escape leaves the checkpoint untouched. */
export function reviewPage(
  read: ReadScreen,
  identity: string[],
  status: Status,
  initialFocus: number,
  imported?: number[],
): Approve {
  return async (view) => {
    const { preview, memo } = view;
    if (!preview || preview.previewId !== status.preview?.previewId || view.version !== status.version) return 'cancel';
    if (view.pending) return resolveLink(read, identity, status, view);
    if (preview.gap) {
      const answer = await read({
        title: 'Acknowledge missing Collection history?',
        lines: [
          warning('Changes are missing. Earlier results remain partial.'),
          'Check the current Collection independently before continuing. This records a gap and advances past the missing history.',
          ...identity,
        ],
        confirm: 'gap',
        keys: { escape: 'Back' },
      });
      return answer === 'gap' ? 'acknowledge_gap' : 'cancel';
    }
    let focus = initialFocus;
    const picks = new Set(imported ?? preview.proposed);
    let link: number | undefined;
    for (;;) {
      const current = preview.items[focus];
      const selected = [...picks].sort((a, b) => a - b);
      const canSelect = current && !unavailable(current);
      const canLink =
        memo?.canAddSubject && canSelect && memo.freeSlots > 0 && !memo.linkedPositions.includes(current.position);
      const key = await read({
        title: 'Edit page ' + (status.pages + 1) + '  ·  ' + selected.length + ' to keep',
        lines: [
          preview.proposed ? 'Suggested  ' + positions(preview.proposed) : 'No suggestion yet.',
          ...(imported ? [warning('Web selection (unverified)  ' + positions(imported))] : []),
          'Keeping    ' + positions(selected),
          ...previewRows(preview, focus, selected, link),
          '',
          ...(memo
            ? [
                'Memo link  ' + (link ? 'item ' + link : 'none'),
                ...(!memo.canAddSubject ? [warning('Adding links needs memo edits and catalogue reads.')] : []),
                ...(memo.linkedPositions.includes(focus + 1) ? ['Already linked.'] : []),
                ...(memo.freeSlots === 0 ? [warning('This memo is full.')] : []),
              ]
            : ['Local shortlist only.']),
          preview.end ? 'Saving finishes this review.' : 'More pages follow this decision.',
        ],
        keys: {
          ...(preview.items.length > 1 && { move: 'Browse' }),
          ...(canSelect && { space: picks.has(current.position) ? 'Pass' : 'Keep' }),
          ...(canLink && { m: link === current.position ? 'Undo link choice' : 'Keep and link' }),
          ...(picks.size > 0 && { x: 'Clear all' }),
          enter: 'Check choices',
          escape: 'Discard edits',
        },
      });
      if (key === 'escape') return 'cancel';
      if (key === 'up' || key === 'down') focus = move(focus, key, preview.items.length);
      if (key === 'x') {
        picks.clear();
        link = undefined;
      }
      if (canSelect && key === 'space') {
        if (!picks.delete(current.position)) picks.add(current.position);
        if (link === current.position) link = undefined;
      }
      if (canLink && key === 'm') {
        picks.add(current.position);
        link = link === current.position ? undefined : current.position;
      }
      if (key !== 'enter') continue;
      const target = link && preview.items[link - 1];
      const confirm = link ? 'link' : 'save';
      const answer = await read({
        title: link ? 'Save this page and add one memo link?' : 'Save this page locally?',
        lines: [
          ...identity,
          '',
          ...decisionLines(preview, selected),
          '',
          status.scope.kind === 'shelf' ? 'Your Library stays unchanged.' : 'The Collection stays unchanged.',
          ...(target && target.kind === 'shelf'
            ? [
                warning('Add item ' + link + ' to the private memo.'),
                'Subject  ' + target.subjectId,
                ...memoLines(view),
              ]
            : []),
        ],
        confirm,
        keys: { escape: 'Edit' },
      });
      if (answer === confirm) return { selected, ...(link && { link }) };
    }
  };
}
