import { useLayoutEffect, useRef, type RefObject } from 'react';

/** One stroke per tree, independent of fractional row heights and the number of intervening replies. */
export function ReplyLines({ listRef, current }: { listRef: RefObject<HTMLOListElement | null>; current: boolean }) {
  const path = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    const line = path.current;
    const svg = line?.ownerSVGElement;
    const list = listRef.current;
    if (!current || !line || !svg || !list) return;
    const rows = list.querySelectorAll<HTMLElement>(':scope > [data-conversation-part="reply"]:not([hidden])');

    const draw = () => {
      const bounds = svg.getBoundingClientRect();
      const rtl = list.ownerDocument.defaultView?.getComputedStyle(list).direction === 'rtl';
      const direction = rtl ? -1 : 1;
      const branches = new Map<string, { x: number; start: number; ends: { x: number; y: number }[] }>();
      for (const row of rows) {
        const avatar = row.querySelector<HTMLElement>('.post-reading-header [data-slot="avatar"]');
        const rect = (avatar ?? row.querySelector('.reply-node') ?? row).getBoundingClientRect();
        const edge = (rtl ? rect.right : rect.left) - bounds.left;
        const top = rect.top - bounds.top;
        const radius = avatar ? rect.width / 2 : 12;
        const x = edge + direction * radius;
        const parent = branches.get(row.dataset.replyParent ?? '');
        if (parent) {
          const space = (edge - parent.x) * direction;
          const reach = Math.max(4, space - Math.min(10, space * 0.4));
          parent.ends.push({ x: parent.x + direction * reach, y: top + radius });
        }
        const branch = { x, start: top + 2 * radius + 4, ends: [] as { x: number; y: number }[] };
        branches.set(row.dataset.conversationRow!, branch);
        const folded = row.querySelector('.reply-toggle[aria-expanded="false"]');
        if (folded) {
          const button = folded.getBoundingClientRect();
          branch.ends.push({ x: edge + direction * 36, y: button.top - bounds.top + button.height / 2 });
        }
      }
      const commands: string[] = [];
      for (const { x, start, ends } of branches.values()) {
        if (!ends.length) continue;
        // The trunk flows into the last turn. Intermediate curves meet it tangentially.
        for (const [index, end] of ends.entries()) {
          const length = Math.abs(end.x - x);
          const radius = Math.min(18, length * 1.3, (end.y - start) / 2);
          const bend = end.y - radius;
          commands.push(index === ends.length - 1 ? `M${x} ${start} V${bend}` : `M${x} ${bend}`);
          commands.push(
            `C${x} ${bend + radius * 0.65} ${end.x - direction * length * 0.65} ${end.y} ${end.x} ${end.y}`,
          );
        }
      }
      line.setAttribute('d', commands.join(' '));
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(list);
    for (const row of rows) observer.observe(row);
    return () => observer.disconnect();
  });

  if (!current) return null;
  return (
    <svg aria-hidden="true" className="reply-lines">
      <path ref={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
