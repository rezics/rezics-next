import { useEditorStoryCopy } from './editor-copy.ts';
import {
  checkDocument,
  documentVersion,
  fromMarkdown,
  fromPlainText,
  normalizeDocument,
  withDocumentIds,
  type DocumentSnapshot,
} from '@rezics/document';
import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { EditorPreferences } from '../../preferences.ts';
import { RichTextEditor, type ReplyEditorMode } from '../../components/rich-text-editor.tsx';
import type { EditorPreset } from '../../components/editor-workbench.tsx';

/** Contract-shaped synthetic chapter; not a recorded or native snapshot. */
export const editorSampleChapter = fromMarkdown('# A voyage\n\nThe sea is quiet. The sea carries our story.', 'blocks');

/** Contract-shaped synthetic compact reply. */
const reply = fromPlainText('Does the last ferry still stop at the lighthouse in winter?', 'blocks');

/** Contract-shaped synthetic knowledge notes with blocks and a table. */
const knowledgeNotes = normalizeDocument({
  version: documentVersion,
  profile: 'blocks',
  doc: withDocumentIds({
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Harbour notes' }] },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Check the two accounts of the crossing against the ferry log.' }],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'The keeper saw a light at dusk.' }] }],
          },
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'The last ferry left before sunset.' }] }],
          },
        ],
      },
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableHeader',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Source' }] }],
              },
              {
                type: 'tableHeader',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Status' }] }],
              },
            ],
          },
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Harbour log, 14 Dec' }] }],
              },
              {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Check departure time' }] }],
              },
            ],
          },
        ],
      },
    ],
  }),
});

function reviewDocument(preset: EditorPreset): DocumentSnapshot {
  if (preset === 'knowledge') return knowledgeNotes;
  if (preset === 'compact') return reply;
  return editorSampleChapter;
}

function reviewLabel(preset: EditorPreset, readOnly: boolean): string {
  if (readOnly) return 'Chapter draft';
  if (preset === 'knowledge') return 'Knowledge notes';
  if (preset === 'compact') return 'Reply';
  return 'Chapter draft';
}

type EditorStoryHostProps = {
  preset?: EditorPreset;
  readOnly?: boolean;
  initialDocument?: DocumentSnapshot;
  initialPreferences?: EditorPreferences;
  label?: string;
  onShortcutSave?: (document: DocumentSnapshot) => void;
};

export function EditorStoryHost({
  preset = 'writing',
  readOnly = false,
  initialDocument,
  initialPreferences = {},
  label = reviewLabel(preset, readOnly),
  onShortcutSave,
}: EditorStoryHostProps) {
  const [document, setDocument] = useState(() => initialDocument ?? reviewDocument(preset));
  const [preferences, setPreferences] = useState<EditorPreferences>(initialPreferences);
  const [replyMode, setReplyMode] = useState<ReplyEditorMode>('quick');
  const [saves, setSaves] = useState(0);
  const [pending, setPending] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState(document);
  const current = useRef({ document, pending, invalid });
  const save = (notify?: EditorStoryHostProps['onShortcutSave']) => {
    const draft = current.current;
    if (readOnly || draft.pending || draft.invalid || !checkDocument(draft.document)) return;
    notify?.(draft.document);
    setSaved(draft.document);
    setSaves((count) => count + 1);
  };
  const copy = useEditorStoryCopy();
  return (
    <form
      className="mx-auto flex w-full max-w-5xl flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <RichTextEditor
        {...copy}
        value={document}
        onChange={(next) => {
          current.current = { document: next, pending: false, invalid: false };
          setDocument(next);
          setPending(false);
          setInvalid(false);
        }}
        onSnapshotPending={() => {
          current.current.pending = true;
          setPending(true);
        }}
        onSnapshotError={() => {
          current.current.invalid = true;
          setInvalid(true);
        }}
        label={label}
        preset={preset}
        {...(preset === 'compact'
          ? {
              replyControls: {
                mode: replyMode,
                onModeChange: setReplyMode,
                fullEditor: 'Full editor',
                quickReply: 'Quick reply',
              },
            }
          : {})}
        readOnly={readOnly}
        preferences={preferences}
        onPreferencesChange={setPreferences}
        preferencesScope="session"
        onSave={() => save(onShortcutSave)}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {!readOnly ? (
              <p role="status" className="text-sm text-muted-foreground">
                {invalid
                  ? 'Draft needs repair'
                  : pending
                    ? 'Preparing draft'
                    : JSON.stringify(document) !== JSON.stringify(saved)
                      ? 'Unsaved changes'
                      : 'Draft saved'}
              </p>
            ) : null}
            <Button type="submit" disabled={pending || invalid || readOnly}>
              Save draft
            </Button>
          </div>
        }
      />
      {!readOnly ? (
        <output className="sr-only" aria-label="Saved drafts">
          {saves}
        </output>
      ) : null}
    </form>
  );
}
