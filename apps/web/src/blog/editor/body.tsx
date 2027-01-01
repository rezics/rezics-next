import { renderBlogImage, renderBlogMedia } from '@rezics/blog-theme';
import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import { useRef, useState } from 'react';
import { editorLabels } from '../../editor/labels';
import { PreferredRichTextEditor } from '../../editor/preferred-rich-text-editor';
import { m } from '../../paraglide/messages.js';
import {
  PortableWritingControls,
  PortableWritingToolbar,
  usePortableWriting,
} from '../../threads/portable-writing-controls';
import { VideoInsert, videoDraftEditor } from '../../video/document-editor';
import type { Images } from './images';
import { MediaInsert } from './media';

export type SnapshotPhase = 'ready' | 'pending' | 'failed';

export function Body({
  body,
  images,
  language,
  signal,
  disabled,
  phase,
  onPhase,
  onChange,
  save,
}: {
  body: DocumentSnapshot;
  images: Images;
  language: string;
  signal: AbortSignal;
  disabled: boolean;
  phase: SnapshotPhase;
  onPhase: (value: SnapshotPhase) => void;
  onChange: (body: DocumentSnapshot) => void;
  save: () => void;
}) {
  const raw = useRef<DocumentNode | null>(null);
  const revision = useRef(0);
  const wrapper = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const transfer = usePortableWriting(
    {
      signal,
      current: () => !signal.aborted,
      revision: () => revision.current,
      replaceable: () => !disabled && !images.busy && phase === 'ready',
      snapshot: () => ({ body, phase, raw: raw.current }),
      focus: () => wrapper.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus(),
      replace: change,
    },
    true,
  );
  function change(value: DocumentSnapshot) {
    revision.current++;
    transfer?.changed();
    raw.current = null;
    onChange(value);
  }
  return (
    <div ref={wrapper} className="min-w-0 space-y-3">
      <div
        ref={setHost}
        className="rezics-editor sticky top-[var(--shell-header-height,4rem)] z-10 min-w-0 bg-background py-1"
      />
      <PreferredRichTextEditor
        {...videoDraftEditor}
        toolbar="always"
        toolbarHost={host}
        preset="writing"
        label={m.own_drafts_body_heading()}
        labels={editorLabels()}
        value={body}
        lang={language}
        disabled={disabled}
        className="min-h-72 [&_.ProseMirror]:min-h-64"
        {...(images.upload ? { upload: images.upload } : {})}
        onUploadState={(state) => images.setUploading(state !== 'ready')}
        renderImage={renderBlogImage}
        renderMedia={renderBlogMedia}
        renderExtensionTools={(tools) => (
          <>
            <MediaInsert tools={tools} />
            <VideoInsert tools={tools} />
          </>
        )}
        onSnapshotPending={() => {
          revision.current++;
          transfer?.changed();
          onPhase('pending');
        }}
        onSnapshotError={(value) => {
          raw.current = value;
          onPhase('failed');
        }}
        onChange={change}
        onSave={save}
      />
      {transfer && (
        <>
          <PortableWritingToolbar transfer={transfer} />
          <PortableWritingControls
            transfer={transfer}
            signal={signal}
            disabled={disabled || images.busy}
            phase={phase}
          />
        </>
      )}
    </div>
  );
}
