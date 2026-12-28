import { type RefObject, useState } from 'react';
import { ArrowUpRight, Download } from 'lucide-react';
import { destination, grants, type Request } from '@rezics/browser-sdk';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { sameRelease, starter } from './release';
import type { Catalogue } from './catalogue';
import { SaveFeedback, type SaveFailure } from './save-feedback';
import { DraftName, sameSource, type Draft } from './draft';
import { useManagerServices } from './services';

export function Editor({
  field,
  draft,
  book,
  failure,
  reload,
  dirty,
  change,
  reset,
  save,
  busy,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  draft: Draft;
  book?: Catalogue;
  failure?: SaveFailure;
  reload: () => void;
  dirty: boolean;
  change: (text: string) => void;
  reset: (action: 'clear' | 'discard' | 'starter') => void;
  save: () => void;
  busy: boolean;
}) {
  const { origin } = draft;
  const current = origin && book?.releases.find((item) => sameRelease(item, origin));
  return (
    <FormSection
      title="Script editor"
      headingLevel={1}
      description={
        <>
          {origin && (
            <div>
              Based on <DraftName origin={origin} />
              {book && !current && <p role="status">The original is no longer in your catalogue.</p>}
              {current && !sameSource(current, origin) && (
                <p role="status">The original has changed since you opened it.</p>
              )}
            </div>
          )}
          Saving adds a local release without running it.
        </>
      }
    >
      {failure && book && (
        <SaveFeedback failure={failure} book={book} current={current} field={field} busy={busy} reload={reload} />
      )}
      <Field>
        <div className="line">
          <FieldLabel htmlFor="script">JavaScript · .user.js</FieldLabel>
          {dirty && <span className="text-sm font-medium">Unsaved changes</span>}
        </div>
        <Textarea
          ref={field}
          id="script"
          className="editor"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          value={draft.text}
          disabled={busy}
          onChange={(event) => change(event.target.value)}
        />
      </Field>
      <FormActions>
        <Button className="ui-control" disabled={busy || !draft.text} onClick={save}>
          Save and review
        </Button>
        <a className="link ui-touch-target" href="#sdk">
          SDK reference <ArrowUpRight size={15} />
        </a>
        <div className="tools basis-full sm:ms-auto sm:basis-auto">
          {draft.text ? (
            <Button variant="outline" className="ui-control" disabled={busy} onClick={() => reset('clear')}>
              Clear editor
            </Button>
          ) : (
            <Button variant="outline" className="ui-control" disabled={busy} onClick={() => reset('starter')}>
              Use starter
            </Button>
          )}
          <Button variant="ghost" className="ui-control" disabled={busy} onClick={() => reset('discard')}>
            Discard draft
          </Button>
        </div>
      </FormActions>
    </FormSection>
  );
}

export function Guide() {
  return (
    <FormSection
      title="Writing a script"
      headingLevel={1}
      description="The editor accepts one UTF-8 .user.js file up to 64 KiB. The code runs at document idle in a separate user script world on top-level pages."
    >
      <pre tabIndex={0}>{starter}</pre>
      <p>
        Keep the same name and lowercase namespace for updates. Increase the three-part version before saving. Optional
        fields include @author, @description and @license. Include up to 16 exact HTTPS hosts ending in /*. Each @grant
        adds one helper. Use @grant none for a plain script.
      </p>
      <p>
        Download a saved release and send the file to a reader. They can import it, inspect changes and choose their own
        sites. Check the source carefully. Files can claim any author.
      </p>
      <h2>Available helpers</h2>
      <dl>
        {Object.entries(grants).map(([key, body]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{body}</dd>
          </div>
        ))}
      </dl>
      <NativeDisclosure label="Examples and return values" open>
        <pre tabIndex={0}>{`// Inside an async callback
await GM.setValue("pace", 240);
const pace = await GM.getValue("pace", 230);
const names = await GM.listValues();
await GM.deleteValue("pace");
const style = GM.addStyle("article { line-height: 1.6 }");
const remove = GM.registerMenuCommand("Reset", () => style.remove());
GM.notification("Done");
const label = RZ.ui.label("Ready");
RZ.ui.button("Check", () => { label.textContent = "Checked"; });
const selection = RZ.extract.selection();
const outline = RZ.extract.headings();
const languages = RZ.i18n.languages;
const { conversation, warnings } = await RZ.conversation(selection);
const snapshot = await RZ.document("A paragraph");
const plainText = await RZ.convert("A **paragraph**");
await RZ.subjects.search("Night Train");
await RZ.library("Night Train");
await RZ.notes("A passage");
await RZ.export(JSON.stringify(snapshot));`}</pre>
      </NativeDisclosure>
      <p>
        Use either GM.getValue or GM_getValue in the header and code. Both spellings use promises for storage. Storage
        holds 16 KiB of JSON per installation. Its sites share those values. Menu, label and notice helpers render on
        the page. RZ.document returns a REZICS Text snapshot and RZ.convert reads Markdown as plain text.
      </p>
      <p>
        RZ.conversation accepts a single exported JSON chat or Markdown with ## User and ## Assistant headings. It
        returns the validated native conversation and any import warnings. RZ.extract.headings reads up to 100 headings
        within the first 5,000 page elements.
      </p>
      <p>
        Search and Library take a title of up to 200 characters. Other text inputs allow 16,384 characters. Requests
        wait in this browser session for review. A resolved promise confirms queuing only. Scripts cannot read your
        REZICS account through these helpers.
      </p>
    </FormSection>
  );
}

const actions = {
  'RZ.export': ['Text file', 'Download text'],
  'RZ.notes': ['Knowledge note', 'Copy and open Knowledge'],
  'RZ.library': ['Find for Library', 'Search for this work'],
  'RZ.subjects.search': ['Subject search', 'Open search'],
} as const;

function RequestReview({ request, busy, dismiss }: { request: Request; busy: boolean; dismiss: (id: string) => void }) {
  const { copy, open, download } = useManagerServices();
  const [error, setError] = useState('');
  const [title, action] = actions[request.action];
  const url = destination(request);
  async function accept() {
    try {
      if (request.action === 'RZ.notes') await copy(request.text);
      if (url) await open(url);
      else download('reviewed-text.txt', request.text);
      dismiss(request.id);
    } catch {
      setError('Could not complete this request. Check your browser permissions and try again.');
    }
  }
  return (
    <article className="request">
      <h2>{title}</h2>
      <p>
        {request.name} · {request.version} · {request.origin}
      </p>
      <pre tabIndex={0}>{request.text}</pre>
      {request.action === 'RZ.notes' && (
        <p>Paste the copied text into the note you choose. The text stays out of the URL.</p>
      )}
      {request.action === 'RZ.library' && <p>Choose the matching Subject, then save it on the site.</p>}
      {(request.action === 'RZ.library' || request.action === 'RZ.subjects.search') && (
        <p>Your search goes to rezics.com and may appear in browser history.</p>
      )}
      <div className="tools">
        <Button className="ui-control" disabled={busy} onClick={() => void accept()}>
          {url ? <ArrowUpRight /> : <Download />}
          {action}
        </Button>
        <Button variant="outline" className="ui-control" disabled={busy} onClick={() => dismiss(request.id)}>
          Dismiss
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </article>
  );
}

export function Inbox({ inbox, busy, dismiss }: { inbox: Request[]; busy: boolean; dismiss: (id: string) => void }) {
  return (
    <FormSection
      title="Requests"
      headingLevel={1}
      description={
        inbox.length
          ? 'Review each item before it leaves this session.'
          : 'No requests. When a script proposes an action, it appears here.'
      }
    >
      {inbox.map((request) => (
        <RequestReview key={request.id} {...{ request, busy, dismiss }} />
      ))}
    </FormSection>
  );
}
