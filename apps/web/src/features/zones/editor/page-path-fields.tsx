import {
  isZoneRoute,
  MAX_ZONE_PAGE_ALIASES,
  ZONE_ROUTE_MAX_LENGTH,
  zonePageIndex,
  type ZonePage,
} from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { pagePaths, renamePage } from './page-paths';

export function PagePathFields({
  page,
  pages,
  disabled,
  savedPage,
  managerHref,
  ambiguous,
  descriptions,
  onChange,
}: {
  page: ZonePage;
  pages: ZonePage[];
  disabled: boolean;
  savedPage: ZonePage | undefined;
  managerHref: string | undefined;
  ambiguous: boolean;
  descriptions: Record<string, string>;
  onChange(page: ZonePage): void;
}) {
  const aliases = page.aliases ?? [];
  const route = page.route;
  const description = descriptions['zone-alias'];
  const routeInvalid = ambiguous || !!descriptions['zone-route'] || !isZoneRoute(route);
  const main = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const full = aliases.length >= MAX_ZONE_PAGE_ALIASES;
  const taken = !!value && zonePageIndex(pages, value) >= 0;
  const invalid = !!value && !isZoneRoute(value);
  const add = () => {
    if (disabled || full || !value || invalid || taken) return;
    onChange(pagePaths(page, page.route, [...aliases, value]));
    setValue('');
    field.current?.focus();
  };
  useEffect(() => {
    if ((routeInvalid || description) && disclosure.current) disclosure.current.open = true;
  }, [routeInvalid, description]);
  return (
    <NativeDisclosure
      ref={disclosure}
      label={
        <>
          {m.zone_editor_paths()} <span className="ms-2 text-muted-foreground">{aliases.length + 1}</span>
        </>
      }
      className="[&>div]:space-y-3"
    >
      {pages[0] !== page && (
        <Field className="min-w-0" data-invalid={routeInvalid}>
          <FieldLabel htmlFor="zone-route">{m.zone_editor_route()}</FieldLabel>
          <Input
            ref={main}
            id="zone-route"
            value={route}
            disabled={disabled}
            onChange={(event) => onChange(renamePage(page, savedPage, event.target.value))}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={ZONE_ROUTE_MAX_LENGTH}
            aria-invalid={routeInvalid}
            aria-describedby={[routeInvalid && 'zone-route-unique', 'zone-route-help', descriptions['zone-route']]
              .filter(Boolean)
              .join(' ')}
          />
          {routeInvalid && (
            <FieldDescription id="zone-route-unique" className="text-destructive">
              {ambiguous ? m.zone_editor_route_unique() : m.zone_editor_route_help()}
            </FieldDescription>
          )}
        </Field>
      )}
      <FieldDescription id="zone-alias-help">{m.zone_editor_alias_help()}</FieldDescription>
      {aliases.length > 0 && (
        <ul className="divide-y">
          {aliases.map((path, index) => (
            <li key={path} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <bdi id={`zone-alias-${index}`} className="min-w-0 flex-auto wrap-anywhere" dir="ltr">
                /{path}
              </bdi>
              <div className="flex flex-wrap items-center gap-2">
                {page.route && (
                  <Button
                    variant="outline"
                    className="ui-control"
                    disabled={disabled || !isZoneRoute(page.route) || (ambiguous && path !== page.route)}
                    aria-describedby={`zone-alias-${index}`}
                    onClick={() => {
                      onChange(
                        pagePaths(
                          page,
                          path,
                          path === route
                            ? aliases.filter((alias) => alias !== path)
                            : aliases.map((alias) => (alias === path ? route : alias)),
                        ),
                      );
                      main.current?.focus();
                    }}
                  >
                    {m.zone_editor_alias_primary()}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="ui-control"
                  aria-describedby={`zone-alias-${index}`}
                  disabled={disabled}
                  onClick={() => {
                    onChange(
                      pagePaths(
                        page,
                        page.route,
                        aliases.filter((alias) => alias !== path),
                      ),
                    );
                    requestAnimationFrame(() => field.current?.focus());
                  }}
                >
                  {m.zone_editor_alias_remove()}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field className="min-w-32 flex-1">
          <FieldLabel htmlFor="zone-alias">{m.zone_editor_alias_entry()}</FieldLabel>
          <Input
            ref={field}
            id="zone-alias"
            value={value}
            maxLength={ZONE_ROUTE_MAX_LENGTH}
            disabled={disabled}
            readOnly={full}
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={['zone-alias-help', (full || invalid || taken) && 'zone-alias-note', description]
              .filter(Boolean)
              .join(' ')}
            aria-invalid={taken || invalid || !!description}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                add();
              }
            }}
          />
        </Field>
        <Button
          className="ui-control"
          variant="outline"
          disabled={disabled || full || !value || invalid || taken}
          onClick={add}
        >
          {m.zone_editor_alias_add()}
        </Button>
      </div>
      {(full || invalid || taken) && (
        <FieldDescription
          id="zone-alias-note"
          className={full && aliases.length === MAX_ZONE_PAGE_ALIASES ? '' : 'text-destructive'}
        >
          {full
            ? m.zone_editor_alias_limit({ limit: MAX_ZONE_PAGE_ALIASES })
            : taken
              ? m.zone_editor_route_unique()
              : m.zone_editor_route_help()}
        </FieldDescription>
      )}
      {managerHref && (
        <a
          href={managerHref}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target inline-flex min-h-11 max-w-full items-center gap-2 text-sm wrap-anywhere underline underline-offset-4"
        >
          {m.zone_editor_namespace_paths()}
          <ExternalLink aria-hidden className="size-4 shrink-0" />
          <span className="sr-only">{m.guide_new_tab()}</span>
        </a>
      )}
    </NativeDisclosure>
  );
}
