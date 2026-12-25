'use client';

import { useContext, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from '../utils';
import { SpoilerMediaConcealed } from './media-image-sources.ts';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../shadcn/hover-card.tsx';

export type ResourcePreviewData = {
  title: string;
  lang?: string | undefined;
  subtitle?: string | null | undefined;
  description?: string | null | undefined;
  descriptionLang?: string | undefined;
  /** A decorative avatar or cover. Leave out withheld media and interactive controls. */
  visual?: ReactNode;
};

type ResourcePreviewProps = ResourcePreviewData & {
  /** Reveal both parts of a shortened identity, even when they take more than a few lines. */
  presentation?: 'summary' | 'identity';
  children: ReactElement;
};

/** Compose the existing link so pointer, keyboard and touch all keep the same destination. */
export function ResourcePreview(props: ResourcePreviewProps) {
  const concealed = useContext(SpoilerMediaConcealed);
  const title = props.title.trim();
  const subtitle = props.subtitle?.trim();
  const description = props.description?.trim();
  const detail = subtitle !== title ? subtitle : undefined;
  const summary = description !== title ? description : undefined;
  if (concealed || (!props.visual && !detail && !summary)) return props.children;
  return <PreviewCard {...props} subtitle={detail} description={summary} />;
}

function PreviewCard({
  presentation,
  children,
  title,
  lang,
  subtitle,
  description,
  descriptionLang,
  visual,
}: ResourcePreviewProps) {
  const identity = presentation === 'identity';
  const id = useId();
  const [open, setOpen] = useState(false);
  const moved = useRef(false);
  return (
    <HoverCard
      onOpenChange={(next, details) => {
        // Expanding an editor can move an identity under a stationary pointer.
        if (
          next &&
          identity &&
          details.reason === 'trigger-hover' &&
          !moved.current &&
          details.trigger?.ownerDocument.activeElement?.closest('[contenteditable="true"],textarea')
        ) {
          details.cancel();
          return;
        }
        setOpen(next);
      }}
    >
      <HoverCardTrigger
        render={children}
        delay={350}
        onPointerEnter={() => {
          moved.current = false;
        }}
        onPointerMove={() => {
          moved.current = true;
        }}
        aria-describedby={open ? id : undefined}
      />
      <HoverCardContent
        id={id}
        role="tooltip"
        sideOffset={8}
        className={cn(
          'flex w-80 max-w-[calc(100vw-2rem)] items-start gap-3 wrap-anywhere motion-reduce:animate-none',
          identity && 'max-h-(--available-height) overflow-y-auto overscroll-contain',
        )}
      >
        {visual && (
          <div inert className="max-w-[36%] shrink-0 [&>*]:max-w-full">
            {visual}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p dir="auto" lang={lang} className={cn('text-base leading-snug font-semibold', !identity && 'line-clamp-3')}>
            {title}
          </p>
          {subtitle && (
            <p dir="auto" className={cn('mt-0.5 text-muted-foreground', !identity && 'line-clamp-2')}>
              {subtitle}
            </p>
          )}
          {description && (
            <p dir="auto" lang={descriptionLang} className="mt-2 line-clamp-4 leading-relaxed">
              {description}
            </p>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
