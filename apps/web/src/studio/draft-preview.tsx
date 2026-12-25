import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

/** The preview frame is shared before and after the first save. Each caller owns the admitted reader. */
export function StudioDraftPreview({
  heading: Heading,
  editingTitle = false,
  title,
  unsaved,
  locale,
  children,
}: {
  heading: 'h2' | 'h3';
  editingTitle?: boolean;
  title: string;
  unsaved: boolean;
  locale: Locale;
  children: ReactNode;
}) {
  const options = { locale };
  return (
    <section className="studio-preview studio-stack" aria-label={m.studio_workspace_preview_region({}, options)}>
      <Heading className={editingTitle ? 'sr-only' : undefined}>{title}</Heading>
      <p className="studio-preview-notice">
        {unsaved ? m.studio_workspace_preview_unsaved({}, options) : m.studio_workspace_preview_saved({}, options)}
      </p>
      {children}
    </section>
  );
}
