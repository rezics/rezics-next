'use client';

import { useContext, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../shadcn/hover-card';
import { SpoilerMediaConcealed } from './media-image-sources.ts';

// A thread can offer the preview's actions on the first tap. Keep the same direct link inside the card.
export function ProfilePreview({
  children,
  name,
  card,
  beside,
  previewOnTouch = false,
}: {
  beside?: boolean;
  previewOnTouch?: boolean;
  children: ReactElement;
  name: string;
  card: ReactNode;
}) {
  const concealed = useContext(SpoilerMediaConcealed);
  const id = useId();
  const trigger = useRef<HTMLAnchorElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const touch = useRef(false);
  const [side, setSide] = useState<'bottom' | 'inline-end'>('bottom');
  const [open, setOpen] = useState(false);
  if (concealed) return children;
  return (
    <HoverCard
      open={open}
      onOpenChange={(next, details) => {
        const active = trigger.current?.ownerDocument.activeElement;
        if (
          next &&
          details.reason === 'trigger-hover' &&
          !moved.current &&
          active?.closest('[contenteditable="true"],textarea')
        ) {
          details.cancel();
          return;
        }
        if (!next && details.reason === 'trigger-hover' && active && popup.current?.contains(active)) {
          details.cancel();
          return;
        }
        if (next && beside && trigger.current) {
          const anchor = trigger.current;
          const rect = anchor.getBoundingClientRect();
          const space =
            getComputedStyle(anchor).direction === 'rtl'
              ? rect.left
              : anchor.ownerDocument.documentElement.clientWidth - rect.right;
          setSide(space >= 360 ? 'inline-end' : 'bottom');
        }
        setOpen(next);
      }}
    >
      <HoverCardTrigger
        ref={trigger}
        render={children}
        delay={350}
        closeDelay={180}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onPointerDown={(event) => {
          touch.current = event.pointerType === 'touch';
        }}
        onClick={(event) => {
          if (!previewOnTouch || !touch.current || !event.detail || open || event.defaultPrevented) return;
          event.preventDefault();
          setOpen(true);
        }}
        onPointerEnter={() => {
          moved.current = false;
        }}
        onPointerMove={() => {
          moved.current = true;
        }}
        onKeyDown={(event) => {
          if (!open || event.key !== 'Tab' || event.shiftKey) return;
          const first = popup.current?.querySelector<HTMLElement>('a[href],button:not(:disabled)');
          if (first) {
            event.preventDefault();
            first.focus();
          }
        }}
      />
      <HoverCardContent
        id={id}
        ref={popup}
        role="group"
        aria-label={name}
        side={side}
        sideOffset={8}
        align="start"
        alignOffset={0}
        className="max-h-(--available-height) w-[21rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain p-0 motion-reduce:animate-none"
        onKeyDown={(event) => {
          if (!event.currentTarget.contains(event.target as Node)) return;
          if (event.key === 'Escape') {
            event.stopPropagation();
            trigger.current?.focus();
            setOpen(false);
          }
          if (event.key !== 'Tab') return;
          const targets = event.currentTarget.querySelectorAll('a[href],button:not(:disabled)');
          if (event.target === targets[event.shiftKey ? 0 : targets.length - 1]) {
            if (event.shiftKey) event.preventDefault();
            trigger.current?.focus();
            setOpen(false);
          }
        }}
      >
        {card}
      </HoverCardContent>
    </HoverCard>
  );
}
