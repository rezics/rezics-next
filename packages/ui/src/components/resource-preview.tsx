'use client';

import { useContext, useId, useState, type ReactElement, type ReactNode } from 'react';
import { SpoilerMediaConcealed } from './media-image-sources.ts';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../shadcn/hover-card.tsx';

const returning = new WeakSet<HTMLElement>();

/** Restoring a link on Back should leave nearby destinations available for the next gesture. */
export function focusWithoutResourcePreview(target: HTMLElement, options?: FocusOptions) {
  returning.add(target);
  try {
    target.focus(options);
  } finally {
    returning.delete(target);
  }
}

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

function PreviewCard({ children, title, lang, subtitle, description, descriptionLang, visual }: ResourcePreviewProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <HoverCard onOpenChange={setOpen}>
      <HoverCardTrigger
        render={children}
        delay={350}
        aria-describedby={open ? id : undefined}
        onFocus={(event) => {
          if (returning.has(event.currentTarget)) event.preventBaseUIHandler();
        }}
      />
      <HoverCardContent
        id={id}
        role="tooltip"
        sideOffset={8}
        className="flex w-80 max-w-[calc(100vw-2rem)] items-start gap-3 wrap-anywhere motion-reduce:animate-none"
      >
        {visual && (
          <div inert className="max-w-[36%] shrink-0 [&>*]:max-w-full">
            {visual}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p dir="auto" lang={lang} className="text-base leading-snug font-semibold line-clamp-3">
            {title}
          </p>
          {subtitle && (
            <p dir="auto" className="mt-0.5 text-muted-foreground line-clamp-2">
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
