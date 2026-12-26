import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { searchContentSubjects } from '../threads/content-subject-search';

export function ShopSubjectField({ name, label }: { name: string; label: string }) {
  const [selected, setSelected] = useState<EntityPickerSubject[]>([]);
  const [manual, setManual] = useState(false);
  const id = useId();
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <span className="font-medium">{label}</span>
        <Button type="button" className="ui-control-sm" size="sm" variant="ghost" onClick={() => setManual(!manual)}>
          {manual ? m.classification_search() : m.bd_collection_use()}
        </Button>
      </div>
      {manual ? (
        <>
          <FieldLabel htmlFor={id} className="sr-only">
            {label} · {m.draft_preview_subject_id()}
          </FieldLabel>
          <Input
            id={id}
            name={name}
            maxLength={36}
            placeholder={m.draft_preview_subject_id()}
            spellCheck={false}
            required
          />
        </>
      ) : (
        <>
          <EntityPicker
            label={label}
            placeholder={m.classification_search()}
            multiple={false}
            value={selected}
            onValueChange={setSelected}
            src={coverSrc}
            search={searchContentSubjects}
          />
          <input type="hidden" name={name} value={selected[0]?.id ?? ''} />
          <input type="hidden" name={name + 'Label'} value={selected[0]?.title ?? ''} />
        </>
      )}
    </div>
  );
}

export function ShopCreatorFields() {
  const [rows, setRows] = useState<string[]>([]);
  const prefix = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{m.economy_shop_shares()}</legend>
      <div className="flex flex-wrap items-center gap-3">
        <FieldLabel className="flex-1" htmlFor={prefix}>
          {m.messaging_chat_self()}
        </FieldLabel>
        <Input name="share" id={prefix} required className="w-24" inputMode="decimal" defaultValue="100" /> %
      </div>
      {rows.map((key, index) => (
        <div key={key} className="flex flex-wrap items-center gap-3">
          <FieldLabel htmlFor={prefix + key} className="sr-only">
            {m.economy_shop_collaborator()} {index + 1}
          </FieldLabel>
          <Input
            name="creator"
            id={prefix + key}
            className="min-w-28 flex-1"
            maxLength={65}
            spellCheck={false}
            autoCapitalize="none"
            required
            placeholder={m.economy_shop_collaborator()}
          />
          <FieldLabel className="sr-only" htmlFor={prefix + 'share' + key}>
            {m.economy_shop_creator_share()} {index + 1} (%)
          </FieldLabel>
          <Input name="share" id={prefix + 'share' + key} className="w-24" inputMode="decimal" required /> %
          <Button
            type="button"
            className="ui-control-sm"
            size="sm"
            variant="ghost"
            onClick={() => setRows(rows.filter((id) => id !== key))}
          >
            {m.relation_remove()}
            <span className="sr-only"> {index + 1}</span>
          </Button>
        </div>
      ))}
      {rows.length < 7 && (
        <Button
          type="button"
          className="ui-control-sm"
          size="sm"
          variant="outline"
          onClick={() => setRows([...rows, crypto.randomUUID()])}
        >
          {m.economy_shop_add_creator()}
        </Button>
      )}
    </fieldset>
  );
}
