'use client';

import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Extension, type Editor, type Extensions, type Node as TiptapNode } from '@tiptap/core';
import { Plugin, NodeSelection } from '@tiptap/pm/state';
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type NodeViewProps } from '@tiptap/react';
import { Fragment, useCallback, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  DocumentImageView,
  DocumentMediaView,
  documentImageOccurrence,
  documentMediaOccurrence,
  documentVideoOccurrence,
  DocumentVideoView,
  imageOccurrenceKey,
} from './document-media.tsx';
import { documentExtensionOccurrence, extensionContext } from './document-extension.ts';
import { extensionControls, videoControls } from './editor-extension-commands.ts';
import { editorMediaLabels, type EditorMediaLabels } from './editor-media-labels.ts';
import {
  applyImageProperties,
  applyMediaCaption,
  currentMediaPosition,
  imageDimension,
  type MediaEditTarget,
} from './editor-media-commands.ts';
import {
  clearEditorImagePreviews,
  discardEditorImagePreview,
  editorMediaRuntime,
  pruneEditorImagePreviewsFromDocument,
  type EditorMediaPorts,
} from './editor-media-runtime.ts';
import { editorCommandLabel, type RichTextEditorLabels } from './editor-labels.ts';
import type { EditorBehaviorAction } from './editor-behavior-actions.ts';

export type EditorMediaPropertiesDraft = {
  alt: string;
  decorative?: boolean;
  title: string;
  width: string;
  height: string;
  conceal: boolean;
  caption: string;
};

function controlLabel(labels: RichTextEditorLabels, key: keyof EditorMediaLabels) {
  return (labels as Partial<EditorMediaLabels>)[key] ?? editorMediaLabels[key];
}

/** Occurrence property form. Apply still goes through the captured target in MediaView. */
export function EditorMediaPropertiesDialog({
  image,
  labels,
  draft,
  target,
  onDraftChange,
  composing,
  touched,
  onSubmit,
  onCancel,
}: {
  image: boolean;
  labels: RichTextEditorLabels;
  draft: EditorMediaPropertiesDraft;
  target?: string | undefined;
  onDraftChange: (draft: EditorMediaPropertiesDraft) => void;
  composing: { current: boolean };
  touched: { current: { alt: boolean; title: boolean } };
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const field = useId();
  const invalidWidth = imageDimension(draft.width) === false;
  const invalidHeight = imageDimension(draft.height) === false;
  const validDimensions = !invalidWidth && !invalidHeight;
  const dimensionsHelp = `${field}-dimensions-help`;
  const dimensionsError = `${field}-dimensions-error`;
  const dimensionsDescribedBy = validDimensions ? dimensionsHelp : `${dimensionsHelp} ${dimensionsError}`;
  return (
    <ResponsiveDialog
      open
      title={controlLabel(labels, image ? 'imageProperties' : 'mediaProperties')}
      description={controlLabel(labels, image ? 'imagePropertiesHelp' : 'mediaPropertiesHelp')}
      closeLabel={labels.cancel}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      finalFocus={() => false}
    >
      <form
        className="flex min-w-0 flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!composing.current) onSubmit();
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDown={(event) => {
          if (
            event.nativeEvent.isComposing ||
            event.keyCode === 229 ||
            composing.current ||
            ['Process', 'Dead'].includes(event.key) ||
            event.getModifierState('AltGraph')
          )
            return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
          if (event.key === 'Enter') {
            event.stopPropagation();
            if ((event.target as HTMLElement).tagName === 'INPUT') {
              event.preventDefault();
              onSubmit();
            }
          }
        }}
      >
        {target ? (
          <p className="rounded-md bg-muted/30 p-2 text-sm text-muted-foreground">
            <bdi className="line-clamp-2 wrap-break-word">{target}</bdi>
          </p>
        ) : null}
        <FieldGroup className="min-w-0 gap-3">
          {image ? (
            <>
              <Field orientation="horizontal" className="min-w-0">
                <Checkbox
                  id={`${field}-decorative`}
                  checked={draft.decorative === true}
                  onCheckedChange={(checked) => {
                    touched.current.alt = true;
                    onDraftChange({ ...draft, decorative: checked === true });
                  }}
                />
                <FieldLabel htmlFor={`${field}-decorative`}>{controlLabel(labels, 'imageDecorative')}</FieldLabel>
              </Field>
              <Field className="min-w-0">
                <FieldLabel htmlFor={`${field}-alt`}>{labels.imageAlt}</FieldLabel>
                <Textarea
                  id={`${field}-alt`}
                  autoFocus
                  className="min-w-0"
                  value={draft.alt}
                  disabled={draft.decorative === true}
                  aria-describedby={`${field}-alt-help`}
                  onChange={(event) => {
                    touched.current.alt = true;
                    onDraftChange({ ...draft, alt: event.target.value });
                  }}
                />
                <FieldDescription id={`${field}-alt-help`}>{controlLabel(labels, 'imageAltHelp')}</FieldDescription>
              </Field>
              <Field className="min-w-0">
                <FieldLabel htmlFor={`${field}-title`}>{controlLabel(labels, 'imageTitle')}</FieldLabel>
                <Input
                  id={`${field}-title`}
                  className="min-w-0"
                  value={draft.title}
                  onChange={(event) => {
                    touched.current.title = true;
                    onDraftChange({ ...draft, title: event.target.value });
                  }}
                />
              </Field>
              <Field className="min-w-0" data-invalid={invalidWidth || undefined}>
                <FieldLabel htmlFor={`${field}-width`}>{controlLabel(labels, 'imageWidth')}</FieldLabel>
                <Input
                  id={`${field}-width`}
                  type="number"
                  min="0"
                  step="any"
                  className="min-w-0"
                  value={draft.width}
                  aria-invalid={invalidWidth || undefined}
                  aria-describedby={dimensionsDescribedBy}
                  onChange={(event) => onDraftChange({ ...draft, width: event.target.value })}
                />
              </Field>
              <Field className="min-w-0" data-invalid={invalidHeight || undefined}>
                <FieldLabel htmlFor={`${field}-height`}>{controlLabel(labels, 'imageHeight')}</FieldLabel>
                <Input
                  id={`${field}-height`}
                  type="number"
                  min="0"
                  step="any"
                  className="min-w-0"
                  value={draft.height}
                  aria-invalid={invalidHeight || undefined}
                  aria-describedby={dimensionsDescribedBy}
                  onChange={(event) => onDraftChange({ ...draft, height: event.target.value })}
                />
              </Field>
              <FieldDescription id={dimensionsHelp}>{controlLabel(labels, 'imageDimensionsHelp')}</FieldDescription>
              {validDimensions ? null : (
                <FieldError id={dimensionsError}>{controlLabel(labels, 'invalidImageDimensions')}</FieldError>
              )}
              <Field orientation="horizontal" className="min-w-0">
                <Checkbox
                  id={`${field}-conceal`}
                  checked={draft.conceal}
                  onCheckedChange={(checked) => onDraftChange({ ...draft, conceal: checked === true })}
                />
                <FieldLabel htmlFor={`${field}-conceal`} className="min-w-0 text-wrap">
                  {controlLabel(labels, 'imageConceal')}
                </FieldLabel>
              </Field>
            </>
          ) : (
            <Field className="min-w-0">
              <FieldLabel htmlFor={`${field}-caption`}>{controlLabel(labels, 'mediaCaption')}</FieldLabel>
              <Textarea
                id={`${field}-caption`}
                autoFocus
                className="min-w-0"
                value={draft.caption}
                onChange={(event) => onDraftChange({ ...draft, caption: event.target.value })}
              />
            </Field>
          )}
          <Field orientation="horizontal" className="flex-wrap items-center">
            <Button
              type="submit"
              variant="secondary"
              className="h-auto min-h-7 max-w-full whitespace-normal text-start"
              disabled={image && !validDimensions}
            >
              {labels.apply}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-auto min-h-7 max-w-full whitespace-normal text-start"
              onClick={onCancel}
            >
              {labels.cancel}
            </Button>
          </Field>
        </FieldGroup>
      </form>
    </ResponsiveDialog>
  );
}

function ExtensionView({
  node,
  editor,
  selected,
  getPos,
  fallback,
}: NodeViewProps & { fallback: () => EditorMediaPorts }) {
  const runtime = editorMediaRuntime(editor);
  const subscribe = useCallback(
    (listener: () => void) => {
      runtime.listeners.add(listener);
      return () => {
        runtime.listeners.delete(listener);
      };
    },
    [runtime],
  );
  useSyncExternalStore(
    subscribe,
    () => runtime.revision,
    () => runtime.revision,
  );
  const ports = runtime.ports?.() ?? fallback();
  const generation = runtime.generation;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const context = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const pos = ports.renderExtension && !current.isDestroyed ? getPos() : undefined;
      const doc = current.state.doc;
      return typeof pos === 'number' && pos >= 0 && pos <= doc.content.size
        ? extensionContext(doc.resolve(pos), node.nodeSize)
        : 'standalone';
    },
  });
  const binding = useMemo(() => ({ node, generation }), [node, generation, editor.isEditable]);
  const latest = useRef(binding);
  latest.current = binding;
  const target = { editor, node, getPos, generation, currentGeneration: () => runtime.generation };
  const current = () => mounted.current && latest.current === binding && ports.isCurrent();
  const video = node.type.name === 'video';
  const occurrence = video ? documentVideoOccurrence(node) : null;
  const content = video
    ? editor.isEditable && occurrence
      ? ports.renderVideo?.(
          occurrence,
          videoControls(target, () => current() && !!runtime.ports?.().renderVideo),
        )
      : null
    : ports.renderExtension?.(
        documentExtensionOccurrence(node, context),
        extensionControls(target, () => current() && !!runtime.ports?.().renderExtension),
      );
  const hosted = content != null;
  const unavailable =
    (ports.labels as Partial<EditorMediaLabels>).embeddedComponent ?? editorMediaLabels.embeddedComponent;
  return (
    <NodeViewWrapper
      as={node.isInline ? 'span' : 'div'}
      contentEditable={false}
      data-block-id={node.attrs.id}
      data-id={node.attrs.id}
      data-drag-handle={!hosted && !node.isInline ? '' : undefined}
      data-editor-extension-host={hosted ? '' : undefined}
      className={`${node.isInline ? 'inline' : 'my-3 block'} ${hosted ? '' : `rounded-xl text-sm ${node.isInline ? '' : 'p-3'} ${editor.isEditable ? 'border border-border' : 'bg-muted'}`} ${selected ? 'ring-2 ring-ring' : ''}`}
    >
      {hosted ? (
        <Fragment key={`${generation}-${editor.isEditable}-${node.attrs.id}`}>{content}</Fragment>
      ) : video ? (
        <DocumentVideoView
          key={JSON.stringify([generation, node.attrs])}
          video={occurrence}
          unavailable={controlLabel(ports.labels, 'mediaUnavailable')}
          reveal={editorCommandLabel(ports.labels, 'revealSpoiler')}
        />
      ) : (
        node.attrs.fallback || unavailable
      )}
    </NodeViewWrapper>
  );
}

function MediaView({ node, editor, getPos, selected, fallback }: NodeViewProps & { fallback: () => EditorMediaPorts }) {
  const runtime = editorMediaRuntime(editor);
  const subscribe = useCallback(
    (listener: () => void) => {
      runtime.listeners.add(listener);
      return () => {
        runtime.listeners.delete(listener);
      };
    },
    [runtime],
  );
  useSyncExternalStore(
    subscribe,
    () => runtime.revision,
    () => runtime.revision,
  );
  const ports = runtime.ports?.() ?? fallback();
  const generation = runtime.generation;
  const label = (key: keyof EditorMediaLabels) =>
    (ports.labels as Partial<EditorMediaLabels>)[key] ?? editorMediaLabels[key];
  const image = node.type.name === 'image';
  const occurrence = documentImageOccurrence(node);
  const media = documentMediaOccurrence(node);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EditorMediaPropertiesDraft>({
    alt: '',
    title: '',
    width: '',
    height: '',
    conceal: false,
    caption: '',
  });
  const [failedPreview, setFailedPreview] = useState<string>();
  const target = useRef<MediaEditTarget | null>(null);
  const returning = useRef<{ target: MediaEditTarget; owner: Element | null } | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const touched = useRef({ alt: false, title: false });
  const mounted = useRef(false);
  const current = () => mounted.current && runtime.generation === generation && ports.isCurrent();
  const canPresent = () => runtime.generation === generation && ports.isCurrent();
  const editingCurrent = editing && target.current !== null && currentMediaPosition(target.current, current) !== null;
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      target.current = null;
    };
  }, []);

  const open = () => {
    const captured = { node, editor, getPos, generation, currentGeneration: () => runtime.generation };
    if (!current() || currentMediaPosition(captured, current) === null) return false;
    target.current = captured;
    composing.current = false;
    touched.current = { alt: false, title: false };
    returning.current = null;
    setDraft({
      alt: occurrence.alt,
      decorative: occurrence.decorative === true,
      title: occurrence.title ?? '',
      width: occurrence.width?.toString() ?? '',
      height: occurrence.height?.toString() ?? '',
      conceal: occurrence.conceal,
      caption: media.caption,
    });
    setEditing(true);
    return true;
  };
  useLayoutEffect(() => {
    runtime.properties.set(String(node.attrs.id), open);
    return () => {
      if (runtime.properties.get(String(node.attrs.id)) === open) runtime.properties.delete(String(node.attrs.id));
    };
  });
  useLayoutEffect(() => {
    if (editing && !editingCurrent) {
      target.current = null;
      returning.current = null;
      setEditing(false);
      composing.current = false;
    }
    if (!editing && returning.current) {
      const saved = returning.current;
      returning.current = null;
      if (currentMediaPosition(saved.target, current) === null) return;
      const active = document.activeElement;
      if (active === saved.owner || active === document.body || !active?.isConnected) editButton.current?.focus();
    }
  });
  function finish(apply: boolean) {
    const captured = target.current;
    target.current = null;
    if (!captured || currentMediaPosition(captured, current) === null) {
      setEditing(false);
      return;
    }
    const owner = document.activeElement;
    const width = imageDimension(draft.width);
    const height = imageDimension(draft.height);
    if (apply && image && (width === false || height === false)) {
      target.current = captured;
      return;
    }
    const pos = captured.getPos()!;
    const authoredAlt = draft.decorative ? '' : draft.alt.trim() ? draft.alt : null;
    const changed =
      !apply ||
      (image
        ? applyImageProperties(
            captured,
            {
              alt: touched.current.alt ? authoredAlt : (captured.node.attrs.alt ?? null),
              title: touched.current.title ? draft.title || null : (captured.node.attrs.title ?? null),
              width: width as number | null,
              height: height as number | null,
              conceal: draft.conceal,
            },
            current,
          )
        : applyMediaCaption(captured, draft.caption, current));
    if (!changed) {
      target.current = captured;
      return;
    }
    const updated = editor.state.doc.nodeAt(pos);
    if (updated && updated.attrs.id === captured.node.attrs.id && updated.attrs.src === captured.node.attrs.src)
      returning.current = { target: { ...captured, node: updated }, owner };
    setEditing(false);
  }
  const preview = runtime.previews.get(occurrence.id);
  const local = preview?.src === occurrence.src && failedPreview !== preview.url ? preview : undefined;
  const admitted = useRef(false);
  admitted.current = false;
  const renderer = (image: typeof occurrence) => {
    if (!canPresent()) return null;
    const presentation = ports.renderImage?.(image);
    admitted.current = presentation !== null && presentation !== undefined;
    return (
      presentation ??
      (local ? (
        <img
          src={local.url}
          alt={occurrence.decorative ? '' : occurrence.alt || ports.labels.image}
          aria-hidden={occurrence.decorative}
          title={occurrence.title ?? undefined}
          width={occurrence.width ?? undefined}
          height={occurrence.height ?? undefined}
          style={{
            ...(occurrence.width ? { width: occurrence.width } : {}),
            ...(occurrence.height ? { height: occurrence.height } : {}),
          }}
          className="block h-auto max-w-full"
          onError={() => {
            if (current() && runtime.previews.get(occurrence.id)?.url === local.url) setFailedPreview(local.url);
          }}
        />
      ) : null)
    );
  };
  useLayoutEffect(() => {
    if (current() && admitted.current && local && runtime.previews.get(occurrence.id)?.url === local.url)
      discardEditorImagePreview(editor, occurrence.id);
  });
  return (
    <NodeViewWrapper
      as="figure"
      contentEditable={false}
      data-block-id={node.attrs.id}
      data-id={node.attrs.id}
      className={`my-3 min-w-0 max-w-full space-y-2 rounded-xl font-sans text-sm ${editor.isEditable ? 'border border-border p-3' : ''} ${selected ? 'ring-2 ring-ring' : ''}`}
    >
      <div data-drag-handle>
        {image ? (
          <DocumentImageView
            key={`${runtime.generation}:${imageOccurrenceKey(occurrence)}`}
            image={occurrence}
            {...(renderer ? { renderImage: renderer } : {})}
            unavailable={label('imageUnavailable')}
            reveal={label('revealImage')}
            isCurrent={current}
          />
        ) : (
          <DocumentMediaView
            media={media}
            renderMedia={(media) => (canPresent() ? ports.renderMedia?.(media) : null)}
            unavailable={label('mediaUnavailable')}
          />
        )}
      </div>
      {editor.isEditable ? (
        editingCurrent ? (
          <EditorMediaPropertiesDialog
            image={image}
            labels={ports.labels}
            draft={draft}
            target={(image ? occurrence.alt || occurrence.title : media.caption) || undefined}
            onDraftChange={setDraft}
            composing={composing}
            touched={touched}
            onSubmit={() => finish(true)}
            onCancel={() => finish(false)}
          />
        ) : (
          <Button
            ref={editButton}
            type="button"
            variant="outline"
            className="h-auto min-h-7 max-w-full whitespace-normal text-start"
            onClick={open}
          >
            {label(image ? 'imageProperties' : 'mediaProperties')}
          </Button>
        )
      ) : null}
    </NodeViewWrapper>
  );
}

export function withMediaViews(extensions: Extensions, getPorts: () => EditorMediaPorts): Extensions {
  return [
    ...extensions.map((extension) =>
      ['image', 'media', 'video', 'extensionBlock', 'extensionInline'].includes(extension.name)
        ? (extension as TiptapNode).extend({
            addNodeView() {
              editorMediaRuntime(this.editor).ports = getPorts;
              if (['extensionBlock', 'extensionInline', 'video'].includes(extension.name)) {
                return ReactNodeViewRenderer((props) => <ExtensionView {...props} fallback={getPorts} />, {
                  // A drag, file paste or click inside a component belongs to its own controls.
                  stopEvent: ({ event }) =>
                    event.target instanceof Element && !!event.target.closest('[data-editor-extension-host]'),
                });
              }
              return ReactNodeViewRenderer((props) => <MediaView {...props} fallback={getPorts} />);
            },
          })
        : extension,
    ),
    Extension.create({
      name: 'documentMediaViews',
      // ProseMirror can rebuild plugin views while the editor and its node views are still live.
      // Retire their ports and listeners only with the owning editor.
      onDestroy() {
        const runtime = editorMediaRuntime(this.editor);
        runtime.generation++;
        runtime.listeners.clear();
        runtime.properties.clear();
        runtime.ports = null;
        clearEditorImagePreviews(this.editor);
      },
      addProseMirrorPlugins() {
        const editor = this.editor;
        const runtime = editorMediaRuntime(editor);
        runtime.ports = getPorts;
        return [
          new Plugin({
            view(view) {
              let editable = view.editable;
              return {
                update(next, previous) {
                  if (next.state.doc !== previous.doc) pruneEditorImagePreviewsFromDocument(editor, next.state.doc);
                  if (editable !== next.editable) {
                    editable = next.editable;
                    runtime.revision++;
                    for (const listener of runtime.listeners) listener();
                  }
                },
              };
            },
          }),
        ];
      },
    }),
  ];
}

/** Current atom actions enter the same properties owner as the visible node-view button. */
export function EditorMediaControls({
  editor,
  labels,
  isCurrent,
  onCommands,
}: {
  editor: Editor;
  labels: RichTextEditorLabels;
  isCurrent: () => boolean;
  onCommands?: (commands: readonly EditorBehaviorAction[]) => void;
}) {
  const runtime = editorMediaRuntime(editor);
  const subscribe = useCallback(
    (listener: () => void) => {
      runtime.listeners.add(listener);
      return () => {
        runtime.listeners.delete(listener);
      };
    },
    [runtime],
  );
  useSyncExternalStore(
    subscribe,
    () => runtime.revision,
    () => runtime.revision,
  );
  const generation = runtime.generation;
  const selected = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current.state.selection instanceof NodeSelection
        ? { type: current.state.selection.node.type.name, id: String(current.state.selection.node.attrs.id ?? '') }
        : null,
  });
  useLayoutEffect(() => {
    onCommands?.(
      (['image', 'media'] as const).map((type) => ({
        id: `${type}Properties`,
        label: (labels as Partial<EditorMediaLabels>)[`${type}Properties`] ?? editorMediaLabels[`${type}Properties`],
        disabled: selected?.type !== type,
        run: () =>
          runtime.generation === generation &&
          isCurrent() &&
          !editor.isDestroyed &&
          editor.isEditable &&
          selected?.type === type
            ? (editorMediaRuntime(editor).properties.get(selected.id)?.() ?? false)
            : false,
      })),
    );
    return () => onCommands?.([]);
  }, [editor, labels, isCurrent, onCommands, selected, generation]);
  return null;
}
