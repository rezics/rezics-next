import { useRef } from 'react';
import { ArrowDown, ArrowUp, EyeOff, Plus, Trash2 } from 'lucide-react';
import { blogThemeLinkLimit, isBlogThemeHref, isBlogThemeLabel, type BlogThemeSettings } from '@rezics/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';

export type ThemeControls = {
  theme: BlogThemeSettings;
  change: (theme: BlogThemeSettings, replace?: boolean) => void;
};

function Order<T>({
  items,
  index,
  label,
  update,
}: {
  items: T[];
  index: number;
  label: string;
  update: (items: T[]) => void;
}) {
  return ([-1, 1] as const).map((step) => {
    const target = index + step;
    const disabled = target < 0 || target >= items.length;
    const action = step < 0 ? m.editor_preferences_move_up() : m.editor_preferences_move_down();
    const Icon = step < 0 ? ArrowUp : ArrowDown;
    return (
      <Button
        key={step}
        type="button"
        variant="ghost"
        size="icon"
        className="ui-touch-target aria-disabled:opacity-30"
        disabled={disabled}
        focusableWhenDisabled
        title={action}
        aria-label={action + ' · ' + label}
        onClick={() => {
          if (disabled) return;
          const next = items.slice();
          next.splice(target, 0, ...next.splice(index, 1));
          update(next);
        }}
      >
        <Icon aria-hidden />
      </Button>
    );
  });
}

export function Composition({ theme, change }: ThemeControls) {
  const { home, links } = theme;
  const labels = {
    intro: m.blog_appearance_intro(),
    posts: m.blog_appearance_posts(),
    links: m.settings_profile_links(),
  };
  const sections = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLOListElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  function toggle(part: 'links' | 'intro') {
    change({ ...theme, home: home.includes(part) ? home.filter((item) => item !== part) : [...home, part] });
    requestAnimationFrame(() =>
      sections.current?.querySelector<HTMLButtonElement>('[data-toggle="' + part + '"]')?.focus(),
    );
  }
  function focusRow(index: number, selector: string) {
    requestAnimationFrame(() => {
      const row = rows.current?.children[index];
      row?.scrollIntoView({ block: 'nearest' });
      (row?.querySelector<HTMLElement>(selector) ?? add.current)?.focus();
    });
  }
  return (
    <>
      <div ref={sections} className="grid gap-2">
        <h3 className="font-medium">{m.blog_appearance_sections()}</h3>
        <ol className="divide-y border-y">
          {home.map((part, index) => (
            <li key={part} className="flex items-center gap-1 py-1">
              <span className="me-auto min-w-0 text-sm wrap-anywhere">{labels[part]}</span>
              <Order
                items={home}
                index={index}
                label={labels[part]}
                update={(next) => change({ ...theme, home: next })}
              />
              {part === 'posts' ? (
                <span className="size-9 shrink-0" />
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.blog_appearance_hide() + ' · ' + labels[part]}
                  title={m.blog_appearance_hide()}
                  data-toggle={part}
                  onClick={() => toggle(part)}
                >
                  <EyeOff aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          {(['intro', 'links'] as const).map(
            (part) =>
              !home.includes(part) && (
                <Button key={part} type="button" variant="outline" data-toggle={part} onClick={() => toggle(part)}>
                  <Plus aria-hidden />
                  {labels[part]}
                </Button>
              ),
          )}
        </div>
      </div>
      {(home.includes('links') || links.length > 0) && (
        <section className="grid min-w-0 gap-2">
          <h3 className="font-medium">
            {labels.links} · {links.length}/{blogThemeLinkLimit}
            {!home.includes('links') && (
              <span className="text-muted-foreground"> · {m.editor_preferences_hidden()}</span>
            )}
          </h3>
          <ol ref={rows} className="grid min-w-0 gap-3">
            {links.map((link, index) => {
              const number = index + 1;
              const validLabel = isBlogThemeLabel(link.label.trim());
              const validHref = isBlogThemeHref(link.href);
              const label = m.settings_profile_link_row({ number });
              function edit(patch: Partial<typeof link>) {
                change({ ...theme, links: links.with(index, { ...link, ...patch }) });
              }
              return (
                <li key={index} className="grid min-w-0 gap-1.5">
                  <div className="flex min-w-0 items-center gap-1">
                    <Input
                      aria-label={m.settings_profile_link_field({ number, field: m.settings_profile_link_label() })}
                      aria-invalid={!validLabel}
                      value={link.label}
                      maxLength={64}
                      placeholder={m.settings_profile_link_label()}
                      onChange={(event) => edit({ label: event.target.value })}
                    />
                    <Order
                      items={links}
                      index={index}
                      label={label}
                      update={(next) => {
                        const destination = next.indexOf(link);
                        change({ ...theme, links: next });
                        focusRow(destination, destination < index ? 'button' : 'button + button');
                      }}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="ui-touch-target"
                      aria-label={m.settings_profile_remove_link() + ' · ' + label}
                      title={m.settings_profile_remove_link()}
                      onClick={() => {
                        change({ ...theme, links: links.filter((_, i) => i !== index) });
                        focusRow(Math.min(index, links.length - 2), 'input');
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  <Input
                    aria-label={m.settings_profile_link_field({ number, field: m.settings_profile_link_url() })}
                    aria-invalid={!validHref}
                    value={link.href}
                    dir="ltr"
                    maxLength={2048}
                    placeholder="https://"
                    onChange={(event) => edit({ href: event.target.value })}
                  />
                  {!validLabel && <p className="text-sm text-destructive">{m.settings_profile_label_limit()}</p>}
                  {!validHref && <p className="text-sm text-destructive">{m.blog_appearance_href()}</p>}
                </li>
              );
            })}
          </ol>
          <Button
            ref={add}
            type="button"
            className="justify-self-start"
            variant="outline"
            disabled={links.length >= blogThemeLinkLimit}
            onClick={() => {
              change({
                ...theme,
                home: home.includes('links') ? home : [...home, 'links'],
                links: [...links, { label: '', href: '' }],
              });
              focusRow(links.length, 'input');
            }}
          >
            <Plus aria-hidden />
            {m.settings_profile_add_link()}
          </Button>
        </section>
      )}
    </>
  );
}
