import { ArrowDown, ArrowUp, Pencil, Plus, Split, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { documentVersion } from '@rezics/document';
import type { EditorExtensionControls, EditorExtensionTools } from '@rezics/editor';
import {
  isVariant,
  newAlternativeId,
  newVariantId,
  readVariant,
  variantBlock,
  variantLimits,
  type Variant,
} from '@rezics/narrata';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { authorCopy } from './narrata-author-copy';
import { choiceAnchors } from './narrata-choice';
import { choiceCopy } from './narrata-choice-copy';
import { CopyControl, type ChoiceHost } from './narrata-choice-view';
import { RuleVocabulary, Rules } from './narrata-rules';
import { independentVariant } from './narrata-translation';

type Existing = { controls: EditorExtensionControls; markerId: string; variant: Variant; fallback: string };
type Alternative = Variant['alternatives'][number];
function empty(): Alternative {
  return { id: newAlternativeId(), text: '', when: [] };
}

function VariantDialog({
  host,
  target,
  close,
  focus,
}: {
  host: ChoiceHost;
  target: Existing | { tools: EditorExtensionTools };
  close: (copyId?: string) => void;
  focus: () => HTMLElement | false;
}) {
  const { locale, language } = host;
  const copy = authorCopy[locale];
  const labels = choiceCopy[locale];
  const id = useId();
  const [initial] = useState(() => {
    if ('controls' in target) {
      const body = target.controls.snapshot();
      return {
        variant: target.variant,
        fallback: target.fallback,
        placement: body && choiceAnchors(body, target.markerId),
        insert: null,
      };
    }
    const text = target.tools.selectedProse();
    return {
      variant: { variantId: newVariantId(), alternatives: [empty()] },
      fallback: text ?? '',
      placement: null,
      insert: text === null ? null : target.tools.prepareInsertion(),
    };
  });
  const { placement } = initial;
  const [after, place] = useState(placement?.after ?? '');
  const [fallback, defaultText] = useState(initial.fallback);
  const [alternatives, set] = useState(initial.variant.alternatives);
  const [error, message] = useState<string>();
  const status = useRef<HTMLParagraphElement>(null);
  const fail = (error: string) => {
    message(error);
    requestAnimationFrame(() => status.current?.focus());
  };
  const focusText = (alt: Alternative) => requestAnimationFrame(() => document.getElementById(id + alt.id)?.focus());
  const editing = 'controls' in target;

  function apply(duplicate = false) {
    const body = host.body();
    if (!host.current() || !body) return fail(labels.changed);
    const variant = {
      variantId: initial.variant.variantId,
      alternatives: alternatives.map((alt) => ({ ...alt, text: alt.text.trim() })),
    };
    const text = fallback.trim();
    if (!isVariant(variant) || !text || text.length > variantLimits.text) return fail(copy.required);
    if ((!editing || duplicate) && (body.doc.content ?? []).filter(readVariant).length >= variantLimits.groups)
      return fail(copy.limit);
    if (!editing) {
      if (
        !initial.insert?.({
          version: documentVersion,
          profile: 'blocks',
          doc: { type: 'doc', content: [variantBlock(crypto.randomUUID(), variant, text)] },
        })
      )
        return fail(labels.changed);
    } else if (duplicate) {
      const id = target.controls.duplicate(independentVariant(variant), text);
      if (!id) return fail(labels.changed);
      return close(id);
    } else if (!target.controls.update(variant, text, after === placement?.after ? undefined : after || null))
      return fail(labels.changed);
    close();
  }

  const blocked = !editing && !initial.insert;
  return (
    <ResponsiveDialog
      open
      title={editing ? copy.edit : copy.variant}
      description={blocked ? copy.prose : copy.first}
      closeLabel={m.editor_cancel({}, { locale })}
      finalFocus={focus}
      className="sm:max-w-2xl"
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      {blocked ? null : (
        <RuleVocabulary host={host}>
          <form
            data-private-writing
            className="grid min-w-0 gap-3 text-sm [&_:is(input,textarea,select,button)]:scroll-mb-24"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              apply();
            }}
          >
            <label className="grid min-w-0 gap-1 font-medium">
              {copy.fallback}
              <Textarea
                required
                className="max-h-60 min-h-20 font-normal"
                lang={language}
                maxLength={variantLimits.text}
                value={fallback}
                onChange={(event) => defaultText(event.target.value)}
              />
            </label>
            {alternatives.map((alt, index) => {
              const update = (patch: Partial<Alternative>) =>
                set(alternatives.map((item) => (item === alt ? { ...item, ...patch } : item)));
              const move = (by: 1 | -1) => {
                const next = [...alternatives];
                next.splice(index, 1);
                next.splice(index + by, 0, alt);
                set(next);
                focusText(alt);
              };
              return (
                <div data-alternative-row={alt.id} key={alt.id} className="grid min-w-0 gap-2 border-t pt-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    <label className="me-auto font-medium" htmlFor={id + alt.id}>
                      {copy.alternative} {index + 1}
                    </label>
                    {alternatives.length > 1 ? (
                      <>
                        <Button
                          type="button"
                          size="icon-sm"
                          className="ui-touch-target"
                          variant="ghost"
                          disabled={!index}
                          aria-label={m.editor_preferences_move_up({}, { locale })}
                          onClick={() => move(-1)}
                        >
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          className="ui-touch-target"
                          variant="ghost"
                          disabled={index === alternatives.length - 1}
                          aria-label={m.editor_preferences_move_down({}, { locale })}
                          onClick={() => move(1)}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          className="ui-touch-target"
                          variant="ghost"
                          aria-label={copy.removeAlternative}
                          onClick={() => {
                            set(alternatives.filter((item) => item !== alt));
                            focusText((alternatives[index + 1] ?? alternatives[index - 1])!);
                          }}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </>
                    ) : null}
                  </div>
                  <Textarea
                    required
                    id={id + alt.id}
                    className="max-h-60 min-h-20"
                    lang={language}
                    maxLength={variantLimits.text}
                    value={alt.text}
                    onChange={(event) => update({ text: event.target.value })}
                  />
                  <Rules name="when" rules={alt.when} onChange={(when) => update({ when })} />
                </div>
              );
            })}
            <Button
              type="button"
              className="ui-control-sm justify-self-start"
              size="sm"
              variant="outline"
              disabled={alternatives.length >= variantLimits.alternatives}
              onClick={() => {
                const alt = empty();
                set([...alternatives, alt]);
                focusText(alt);
              }}
            >
              <Plus aria-hidden />
              {copy.add}
            </Button>
            {placement ? (
              <label className="grid min-w-0 gap-1">
                {labels.after}
                <NativeSelect className="w-full min-w-0" value={after} onChange={(event) => place(event.target.value)}>
                  <NativeSelectOption value="">{labels.start}</NativeSelectOption>
                  {placement.anchors.map((anchor) => (
                    <NativeSelectOption key={anchor.id} value={anchor.id}>
                      {anchor.position}. {anchor.text}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
            ) : null}
            {editing ? <CopyControl locale={locale} duplicate={() => apply(true)} /> : null}
            <div className="sticky -bottom-4 z-10 -mb-4 grid min-w-0 gap-2 border-t bg-background pt-2 pb-4 sm:-bottom-6 sm:-mb-6 sm:pb-6">
              {error ? (
                <p role="alert" tabIndex={-1} ref={status} className="text-destructive">
                  {error}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {editing ? (
                  <Button
                    type="button"
                    className="ui-control me-auto text-destructive"
                    variant="ghost"
                    onClick={() => {
                      if (host.current() && host.body() && target.controls.remove()) close();
                      else fail(labels.changed);
                    }}
                  >
                    <Trash2 aria-hidden />
                    {copy.remove}
                  </Button>
                ) : null}
                <Button type="submit" className="ui-control">
                  {m.editor_apply({}, { locale })}
                </Button>
              </div>
            </div>
          </form>
        </RuleVocabulary>
      )}
    </ResponsiveDialog>
  );
}

export function VariantInsert({ host, tools }: { host: ChoiceHost; tools: EditorExtensionTools }) {
  const [open, setOpen] = useState(false);
  const copy = authorCopy[host.locale];
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="ui-control-sm"
        aria-haspopup="dialog"
        title={copy.variant + ' · /variant'}
        onClick={() => setOpen(true)}
      >
        <Split aria-hidden />
        {copy.variant}
      </Button>
      {open || tools.shortcut === '/variant' ? (
        <VariantDialog
          key={tools.request}
          target={{ tools }}
          host={host}
          close={() => {
            setOpen(false);
            tools.dismiss();
          }}
          focus={() => false}
        />
      ) : null}
    </>
  );
}

export function VariantInChapter({ host, ...target }: Existing & { host: ChoiceHost }) {
  const [editor, setEditor] = useState<HTMLElement | null>(null);
  const copy = authorCopy[host.locale];
  const focus = (id = target.markerId) =>
    editor?.querySelector<HTMLButtonElement>(`[data-block-id="${CSS.escape(id)}"] [data-variant-edit]`) ??
    editor ??
    false;
  return (
    <div className="min-w-0 border-s-2 border-foreground/30 ps-3">
      <div className="flex flex-wrap items-center justify-between gap-1 text-sm">
        <span className="inline-flex items-center gap-2 font-medium">
          <Split className="size-4" aria-hidden />
          {copy.variant} · {target.variant.alternatives.length}
        </span>
        {target.controls.editable ? (
          <Button
            type="button"
            data-variant-edit
            size="sm"
            variant="ghost"
            aria-haspopup="dialog"
            className="ui-control-sm"
            onClick={(event) => setEditor(event.currentTarget.closest<HTMLElement>('[contenteditable="true"]'))}
          >
            <Pencil aria-hidden />
            {copy.edit}
          </Button>
        ) : null}
      </div>
      <div className="py-1 whitespace-pre-wrap wrap-anywhere" lang={host.language}>
        {target.fallback}
      </div>
      {editor && target.controls.editable ? (
        <VariantDialog
          host={host}
          target={target}
          focus={focus}
          close={(id) => {
            setEditor(null);
            requestAnimationFrame(() => {
              if (
                !host.current() ||
                !editor.isConnected ||
                (!id && editor.ownerDocument.activeElement !== editor.ownerDocument.body)
              )
                return;
              const node = focus(id);
              if (node) node.focus();
            });
          }}
        />
      ) : null}
    </div>
  );
}
