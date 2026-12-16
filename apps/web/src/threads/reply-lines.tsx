import { useLayoutEffect, type RefObject } from 'react';

/** Both strokes belong to the same native button, including turns below other replies. */
export function ReplyLine() {
  return (
    <svg aria-hidden="true" className="reply-line" fill="none">
      <path stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path className="reply-line-hit" stroke="transparent" strokeWidth="18" />
    </svg>
  );
}

type Branch = {
  svg: SVGSVGElement;
  origin: DOMRect;
  x: number;
  start: number;
  ends: { x: number; y: number }[];
};

/** Measure all visible branches together, then update the two strokes from one continuous path. */
export function useReplyLines(listRef: RefObject<HTMLOListElement | null>, current: boolean) {
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!current || !list) return;
    const rows = list.querySelectorAll<HTMLElement>(':scope > [data-conversation-part="reply"]:not([hidden])');

    const draw = () => {
      const rtl = list.ownerDocument.defaultView?.getComputedStyle(list).direction === 'rtl';
      const direction = rtl ? -1 : 1;
      const branches = new Map<string, Branch>();
      for (const row of rows) {
        const avatar = row.querySelector<HTMLElement>('.post-reading-header [data-slot="avatar"]');
        const rect = (avatar ?? row.querySelector('.reply-node') ?? row).getBoundingClientRect();
        const edge = rtl ? rect.right : rect.left;
        const radius = avatar ? rect.width / 2 : 12;
        const parent = branches.get(row.dataset.replyParent ?? '');
        if (parent) {
          const space = (edge - parent.x) * direction;
          const reach = Math.max(4, space - Math.min(10, space * 0.4));
          parent.ends.push({ x: parent.x + direction * reach, y: rect.top + radius });
        }
        const toggle = row.querySelector<HTMLButtonElement>('.reply-toggle');
        const svg = toggle?.querySelector<SVGSVGElement>('.reply-line');
        if (!toggle || !svg) continue;
        const branch: Branch = {
          svg,
          origin: svg.getBoundingClientRect(),
          x: edge + direction * radius,
          start: rect.top + 2 * radius + 4,
          ends: [],
        };
        branches.set(row.dataset.conversationRow!, branch);
        if (toggle.getAttribute('aria-expanded') === 'false') {
          const button = toggle.getBoundingClientRect();
          branch.ends.push({ x: edge + direction * 36, y: button.top + button.height / 2 });
        }
      }
      for (const { svg, origin, x, start, ends } of branches.values()) {
        const commands: string[] = [];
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
        const d = commands.join(' ');
        for (const path of svg.querySelectorAll('path')) {
          path.setAttribute('transform', `translate(${-origin.left} ${-origin.top})`);
          path.setAttribute('d', d);
        }
      }
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(list);
    for (const row of rows) observer.observe(row);
    return () => observer.disconnect();
  });
}
