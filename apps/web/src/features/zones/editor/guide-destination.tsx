import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { validZoneFocus } from '../../../zones/visit';
import { labelLimit, validLinkText, pageTop, type GuideLink, type GuideReview } from './guide-links';

export type Repair = (link: GuideLink, route: string, suffix: string, text?: string) => void;

export function Destination({
  review,
  link,
  onRepair,
  disabled,
}: {
  review: GuideReview;
  link: GuideLink;
  onRepair: Repair;
  disabled: boolean;
}) {
  const choices = review.choices.filter(({ page }) => link.index >= 0 || (page !== link.source && page.route));
  const field = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, write] = useState(link.label.text);
  const [retarget, setRetarget] = useState(link.index < 0);
  const [id, choose] = useState(link.target?.id);
  const [node, focus] = useState(link.heading?.node ?? '');
  const target = choices.find((item) => item.page.id === id);
  const headings = link.index >= 0 ? target?.headings.filter((item) => validZoneFocus(item.node)) : undefined;
  const heading = headings?.find((item) => item.node === node);
  const canonical = heading ? '?focus=' + heading.node : '';
  const suffix = retarget ? canonical : link.suffix;
  const route = retarget ? target?.page.route : link.path;
  const name = pageTop(suffix) ? target?.title : heading;
  const changed = text !== link.label.text;
  const invalid = link.index >= 0 && !validLinkText(text);
  const unchanged = route === link.path && suffix === link.suffix;
  const count = Array.from(text).length;
  function setLabel(value: string) {
    write(value);
    input.current?.focus({ preventScroll: true });
  }
  if (!choices.length) return <p>{m.zone_links_add()}</p>;
  return (
    <div className="space-y-3 py-2">
      <ChoiceField
        wrap
        label={m.zone_links_target()}
        value={target?.page.id ?? ''}
        disabled={disabled}
        items={[
          { value: '', label: '—' },
          ...choices.map(({ page }) => ({ value: page.id, label: page.route ? '/' + page.route : m.zone_home() })),
        ]}
        onValueChange={(value) => {
          setRetarget(true);
          choose(value);
          focus('');
        }}
      />
      {!!headings?.length && (
        <ChoiceField
          wrap
          label={m.zone_links_location()}
          value={heading ? node : !retarget && !pageTop(suffix) ? 'current:' : ''}
          disabled={disabled}
          items={[
            ...(!retarget && !heading && !pageTop(suffix) ? [{ value: 'current:', label: suffix }] : []),
            { value: '', label: m.zone_links_top() },
            ...headings.map((heading) => ({
              value: heading.node,
              label: heading.text + ' · ' + heading.node,
              lang: heading.lang,
            })),
          ]}
          onValueChange={(value) => {
            if (value === 'current:') return;
            setRetarget(true);
            focus(value);
          }}
        />
      )}
      {target && route !== undefined && (
        <>
          <div className="space-y-1 wrap-anywhere">
            {name && (
              <p>
                {m.zone_words_destination()} ·{' '}
                <strong>
                  <bdi lang={name.lang}>{name.text}</bdi>
                </strong>
              </p>
            )}
            <p>
              <bdi dir="ltr">
                /{route}
                {suffix}
              </bdi>
            </p>
            {!retarget && (route !== target.page.route || suffix !== canonical) && (
              <Button
                className="ui-control h-auto max-w-full whitespace-normal"
                variant="link"
                disabled={disabled}
                onClick={() => setRetarget(true)}
              >
                {m.zone_words_use_path()}{' '}
                <bdi dir="ltr">
                  /{target.page.route}
                  {canonical}
                </bdi>
              </Button>
            )}
          </div>
          {link.index >= 0 && (
            <Field className="min-w-0 gap-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <FieldLabel htmlFor={field}>
                  {m.zone_words_text()} · <bdi>{link.language ?? m.zone_words_shared()}</bdi>
                </FieldLabel>
                <span className="text-xs text-muted-foreground tabular-nums" id={field + '-count'}>
                  {count}/{labelLimit}
                </span>
              </div>
              <Input
                ref={input}
                id={field}
                value={text}
                disabled={disabled}
                lang={link.language}
                dir="auto"
                aria-invalid={invalid}
                aria-describedby={field + '-hint ' + field + '-count'}
                onChange={(event) => write(event.currentTarget.value)}
              />
              <FieldDescription id={field + '-hint'} className={invalid ? 'text-destructive' : undefined}>
                {invalid ? m.zone_words_invalid({ limit: labelLimit }) : m.zone_words_hint()}
              </FieldDescription>
              <div className="flex flex-wrap gap-2">
                {name && name.text !== text && validLinkText(name.text) && (
                  <Button
                    className="ui-control h-auto max-w-full whitespace-normal"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => setLabel(name.text)}
                  >
                    {m.zone_words_use()}
                  </Button>
                )}
                {changed && (
                  <Button
                    className="ui-control h-auto max-w-full whitespace-normal"
                    variant="link"
                    disabled={disabled}
                    onClick={() => setLabel(link.label.text)}
                  >
                    {m.zone_words_keep()}
                  </Button>
                )}
              </div>
            </Field>
          )}
          <Button
            className="ui-control h-auto max-w-full whitespace-normal"
            disabled={disabled || invalid || (unchanged && !changed)}
            onClick={() => onRepair(link, route, suffix, changed ? text : undefined)}
          >
            {m.zone_links_replace()}
          </Button>
        </>
      )}
    </div>
  );
}
