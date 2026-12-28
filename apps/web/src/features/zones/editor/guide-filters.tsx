import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { ZonePage } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { guestKind, initial, kinds, type Kind, type Filters, type selectLinks } from './guide-triage';

function kindLabels(): Record<Kind, string> {
  return {
    all: m.zone_triage_all(),
    fix: m.zone_triage_fix(),
    missing: m.zone_triage_path(),
    heading: m.zone_links_heading(),
    hidden: m.zone_links_hidden(),
    unchecked: m.zone_triage_suffix(),
    alias: m.zone_links_alias(),
    rewrite: m.zone_triage_rewrite(),
    label: m.zone_triage_label(),
    guest: m.zone_triage_guest(),
    closed: m.zone_triage_closed(),
    absent: m.zone_triage_absent(),
    unconfirmed: m.zone_triage_read(),
    wording: m.zone_triage_wording(),
    pending: m.zone_guide_unchecked(),
    confirmed: m.zone_triage_confirmed(),
  };
}

export function GuideFilters({
  pages,
  selected,
  filters,
  results,
  guests,
  disabled,
  onChange,
}: {
  pages: ZonePage[];
  selected: ZonePage;
  filters: Filters;
  results: ReturnType<typeof selectLinks>;
  guests: boolean;
  disabled: boolean;
  onChange: (filters: Filters) => void;
}) {
  const labels = kindLabels();
  const choices = (counts: Map<string, number>) => [
    { value: '', label: m.zone_triage_any() + ' · ' + (counts.get('') ?? 0) },
    ...[selected, ...pages.filter((page) => page !== selected)].map((page) => {
      const path = page.route ? '/' + page.route : m.zone_home();
      const samePath = pages.filter((p) => p.route === page.route).length > 1;
      return {
        value: page.id,
        label: [
          page === selected ? m.zone_editor_page() : null,
          path,
          samePath ? m.library_window_number({ page: pages.indexOf(page) + 1 }) : null,
          counts.get(page.id) ?? 0,
        ]
          .filter((item) => item !== null)
          .join(' · '),
      };
    }),
  ];
  return (
    <div className="@container grid min-w-0 gap-2">
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <ChoiceField
          wrap
          disabled={disabled}
          label={m.zone_triage_from()}
          items={choices(results.from)}
          value={filters.from}
          onValueChange={(from) => onChange({ ...filters, from })}
        />
        <ChoiceField
          wrap
          disabled={disabled}
          label={m.zone_triage_to()}
          items={choices(results.to)}
          value={filters.to}
          onValueChange={(to) => onChange({ ...filters, to })}
        />
      </div>
      <div className="grid min-w-0 gap-2 @lg:grid-cols-2">
        <ChoiceField<Kind>
          wrap
          disabled={disabled}
          aria-label={m.zone_triage_status()}
          value={filters.kind}
          items={kinds
            .filter((kind) => guests || !guestKind(kind))
            .map((kind) => ({ value: kind, label: labels[kind] + ' · ' + (results.counts.get(kind) ?? 0) }))}
          onValueChange={(kind) => onChange({ ...filters, kind })}
        />
        <Input
          type="search"
          maxLength={160}
          disabled={disabled}
          aria-label={m.zone_triage_search()}
          placeholder={m.zone_triage_search()}
          value={filters.query}
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
        />
      </div>
    </div>
  );
}

export function ClearFilters({ disabled, onChange }: { disabled: boolean; onChange: (filters: Filters) => void }) {
  return (
    <Button variant="link" className="ui-control px-0" disabled={disabled} onClick={() => onChange(initial)}>
      {m.zone_triage_clear()}
    </Button>
  );
}
