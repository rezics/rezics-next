import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';

export const profileTarget =
  'min-w-0 scroll-mt-24 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

/** A profile hash may be an exact evidence receipt. Move within the mounted draft without replacing that address. */
export function ProfileSections({
  sections,
  locale,
  title,
}: {
  sections: { id: string; label: string }[];
  locale: string;
  title: string;
}) {
  if (sections.length < 2) return null;
  return (
    <nav
      aria-label={m.thread_inspect_sections_for({ title }, { locale: locale as never })}
      data-slot="profile-sections"
      className="flex min-w-0 flex-wrap items-baseline gap-x-5 border-y border-border py-1"
    >
      {sections.map(({ id, label }) => (
        <Button
          key={id}
          type="button"
          variant="link"
          aria-controls={id}
          className="h-auto min-h-11 max-w-full justify-start whitespace-normal px-0 text-start underline decoration-border underline-offset-4 [overflow-wrap:anywhere] hover:decoration-current"
          onClick={(event) => {
            const target = event.currentTarget.ownerDocument.getElementById(id);
            if (!target || target.closest('[hidden], [inert]')) return;
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: 'start' });
          }}
        >
          {label}
        </Button>
      ))}
    </nav>
  );
}
