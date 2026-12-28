import { lazy, Suspense, useState } from 'react';
import { BookOpenText } from 'lucide-react';
import { documentVersion, withDocumentIds } from '@rezics/document';
import type { AtlasReference } from '@rezics/document/atlas';
import type { EditorExtensionControls, EditorExtensionTools } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { atlasInput } from '../threads/subject-boards/editor-input';
import { actionSize } from '../threads/subject-boards/settings';

const AtlasPicker = lazy(() => import('./embed-picker').then(({ AtlasPicker }) => ({ default: AtlasPicker })));
const AtlasEmbed = lazy(() => import('./embed').then(({ AtlasEmbed }) => ({ default: AtlasEmbed })));

function InsertAtlas({ tools, close }: { tools: EditorExtensionTools; close: () => void }) {
  const [insert] = useState(() => tools.prepareInsertion());
  return (
    <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
      <AtlasPicker
        cancel={close}
        save={(payload) => {
          const { definition, version, fallback } = atlasInput(payload);
          if (
            !insert?.({
              version: documentVersion,
              profile: 'blocks',
              doc: withDocumentIds({
                type: 'doc',
                content: [{ type: 'extensionBlock', attrs: { definition, version, payload, fallback } }],
              }),
            })
          )
            return false;
          close();
          return true;
        }}
      />
    </Suspense>
  );
}

export function AtlasInsert({ tools }: { tools: EditorExtensionTools }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        className={actionSize}
        variant="ghost"
        aria-haspopup="dialog"
        title={m.atlas_embed_title() + ' · /atlas'}
        onClick={() => setOpen(true)}
      >
        <BookOpenText aria-hidden />
        {m.atlas_embed_title()}
      </Button>
      {open || tools.shortcut === '/atlas' ? (
        <InsertAtlas
          tools={tools}
          close={() => {
            setOpen(false);
            tools.dismiss();
          }}
        />
      ) : null}
    </>
  );
}

export function AtlasEdit({ view, controls }: { view: AtlasReference; controls: EditorExtensionControls }) {
  const [editing, edit] = useState(false);
  return (
    <div className="min-w-0 space-y-2">
      {controls.editable ? (
        <Button type="button" size="sm" className={actionSize} variant="outline" onClick={() => edit(true)}>
          <BookOpenText aria-hidden />
          {m.board_preview_edit({ name: m.atlas_embed_title() })}
        </Button>
      ) : null}
      <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
        {editing && controls.editable ? (
          <AtlasPicker
            initial={view}
            cancel={() => edit(false)}
            remove={controls.remove}
            save={(next) => {
              if (!controls.update(next, atlasInput(next).fallback)) return false;
              edit(false);
              return true;
            }}
          />
        ) : (
          <AtlasEmbed view={view} editing />
        )}
      </Suspense>
    </div>
  );
}
