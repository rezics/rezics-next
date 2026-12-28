import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Plus } from 'lucide-react';
import { FormFields } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { pageHeadContext } from '../shell/head-context';
import { profileLinkInput } from './profile-showcase';
import { LinkCheck, type useProfileShowcase } from './profile-showcase-view';
import type { ProfileLink } from './profile-model';
import type { profileFieldErrors } from './profile-write';

function linkName(link: ProfileLink, index: number) {
  return link.label.trim()
    ? m.settings_profile_link_named_row({ number: index + 1, label: link.label })
    : m.settings_profile_link_row({ number: index + 1 });
}

function moveLink<T>(items: T[], from: number, to: number) {
  const result = [...items];
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}

export function ProfileLinks({
  links,
  drafts,
  showcase,
  disabled,
  onChange,
  ids,
  errors,
  fieldError,
}: {
  links: ProfileLink[];
  drafts?: ReactNode;
  showcase?: ReturnType<typeof useProfileShowcase>;
  disabled: boolean;
  onChange: (links: ProfileLink[]) => void;
  ids: string;
  errors: ReturnType<typeof profileFieldErrors>;
  fieldError: (field: string) => ReactNode;
}) {
  // Presentation keys never enter the profile. Only explicit row edits move existing keys.
  const [identity, setIdentity] = useState(() => ({ keys: links.map((_, index) => index), next: links.length }));
  if (identity.keys.length !== links.length) {
    let next = identity.next;
    setIdentity({ keys: links.map((_, index) => identity.keys[index] ?? next++), next });
  }
  const labels = useRef(new Map<number, HTMLInputElement>());
  const add = useRef<HTMLButtonElement>(null);
  const focus = useRef<number | 'add' | HTMLButtonElement | null>(null);
  const [notice, setNotice] = useState<{ key: number; message: string } | null>(null);
  useLayoutEffect(() => {
    const target = focus.current;
    if (target === null) return;
    focus.current = null;
    if (target === 'add') add.current?.focus();
    else if (typeof target !== 'number') target.focus();
    else labels.current.get(target)?.focus();
  }, [identity, links]);

  return (
    <div className="min-w-0 space-y-3">
      <p className="max-w-prose text-sm text-muted-foreground">{m.profile_showcase_help()}</p>
      <div className="flex flex-wrap items-center gap-3">
        {drafts}
        <a
          href={'/' + getLocale() + '/knowledge/series'}
          target="_blank"
          rel="noreferrer"
          className="ui-control inline-flex items-center gap-1 text-sm underline underline-offset-4"
        >
          {m.knowledge_series_start()} <ExternalLink aria-hidden className="size-4" />
        </a>
        <span className="text-sm tabular-nums text-muted-foreground">{links.length}/5</span>
      </div>
      {links.map((link, index) => {
        const key = identity.keys[index]!;
        const heading = `${ids}-link-row-${key}`;
        const name = linkName(link, index);
        const row = showcase?.rows[index];
        const invalidUrl = !!errors[`url-${index}`] || row === 'invalid';
        const checkId =
          row && (row === 'invalid' || row.target.kind === 'note' || row.target.kind === 'guide')
            ? heading + '-check'
            : undefined;
        const move = (offset: -1 | 1) => {
          const to = index + offset;
          const up = offset === -1;
          const action = up ? m.editor_preferences_move_up() : m.editor_preferences_move_down();
          const Icon = up ? ArrowUp : ArrowDown;
          return (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="ui-control shrink-0 aria-disabled:cursor-default aria-disabled:opacity-50"
              title={action}
              aria-label={`${action} · ${name}`}
              focusableWhenDisabled={!disabled}
              disabled={disabled || to < 0 || to >= links.length}
              onClick={(event) => {
                if (disabled || to < 0 || to >= links.length) return;
                focus.current = event.currentTarget;
                setIdentity({ ...identity, keys: moveLink(identity.keys, index, to) });
                setNotice({ key, message: linkName(link, to) });
                onChange(moveLink(links, index, to));
              }}
            >
              <Icon aria-hidden="true" />
            </Button>
          );
        };
        return (
          <FieldSet key={key} aria-labelledby={heading} className="min-w-0 gap-2 border-b border-border pb-3">
            <FieldLegend id={heading} variant="label" className="mb-0 max-w-full [overflow-wrap:anywhere]">
              {name}
            </FieldLegend>
            <FormFields className="gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end">
              <Field className="min-w-0 gap-1" data-invalid={!!errors[`label-${index}`]}>
                <FieldLabel htmlFor={`${ids}-label-${index}`}>{m.settings_profile_link_label()}</FieldLabel>
                <Input
                  id={`${ids}-label-${index}`}
                  ref={(input) => {
                    if (input) labels.current.set(key, input);
                    else labels.current.delete(key);
                  }}
                  className="min-w-0"
                  value={link.label}
                  autoComplete="off"
                  required
                  pattern={String.raw`.*\S.*`}
                  disabled={disabled}
                  aria-invalid={!!errors[`label-${index}`]}
                  aria-describedby={errors[`label-${index}`] ? `${ids}-label-${index}-error` : undefined}
                  onChange={(event) =>
                    onChange(links.map((item, at) => (at === index ? { ...item, label: event.target.value } : item)))
                  }
                />
                {fieldError(`label-${index}`)}
              </Field>
              <Field className="min-w-0 gap-1" data-invalid={invalidUrl}>
                <FieldLabel htmlFor={`${ids}-url-${index}`}>{m.settings_profile_link_url()}</FieldLabel>
                <Input
                  id={`${ids}-url-${index}`}
                  className="min-w-0"
                  type="url"
                  value={link.url}
                  autoComplete="off"
                  required
                  disabled={disabled}
                  aria-invalid={invalidUrl}
                  aria-describedby={errors[`url-${index}`] ? `${ids}-url-${index}-error` : checkId}
                  onChange={(event) =>
                    onChange(
                      links.map((item, at) =>
                        at === index
                          ? {
                              ...item,
                              url: profileLinkInput(event.target.value, pageHeadContext('/').origin, getLocale()),
                            }
                          : item,
                      ),
                    )
                  }
                />
                {fieldError(`url-${index}`)}
              </Field>
              <div className="flex items-center gap-1">
                {links.length > 1 && (
                  <>
                    {move(-1)}
                    {move(1)}
                  </>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control justify-self-start"
                  disabled={disabled}
                  aria-labelledby={`${heading}-remove ${heading}`}
                  onClick={() => {
                    if (disabled) return;
                    focus.current = identity.keys[index + 1] ?? identity.keys[index - 1] ?? 'add';
                    setIdentity({ ...identity, keys: identity.keys.filter((_, at) => at !== index) });
                    setNotice({ key, message: m.settings_profile_link_removed({ link: name }) });
                    onChange(links.filter((_, at) => at !== index));
                  }}
                >
                  <span id={`${heading}-remove`}>{m.settings_profile_remove_link()}</span>
                </Button>
              </div>
            </FormFields>
            {showcase && (
              <LinkCheck
                id={checkId}
                guideInput={link.url.includes('/zones/')}
                row={row}
                retry={showcase.retry}
                edit={
                  disabled
                    ? undefined
                    : (path) => {
                        const url = new URL(link.url).origin + path;
                        labels.current.get(key)?.focus({ preventScroll: true });
                        onChange(links.map((item, i) => (i === index ? { ...item, url } : item)));
                      }
                }
              />
            )}
          </FieldSet>
        );
      })}
      <Button
        ref={add}
        type="button"
        variant="outline"
        className="ui-control"
        disabled={disabled || links.length >= 5}
        onClick={() => {
          if (disabled || links.length >= 5) return;
          focus.current = identity.next;
          setIdentity({ keys: [...identity.keys, identity.next], next: identity.next + 1 });
          onChange([...links, { label: '', url: '' }]);
        }}
      >
        <Plus aria-hidden="true" />
        {m.settings_profile_add_link()}
      </Button>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {notice ? <span key={notice.key}>{notice.message}</span> : null}
      </div>
    </div>
  );
}
