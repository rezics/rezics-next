import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import type { Conversation } from '@rezics/document/conversation';
import { writeConversation } from '@rezics/conversation-export';

const endpoint = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';

export async function createDocument(record: Conversation) {
  if (!(await chrome.permissions.request({ origins: ['https://www.googleapis.com/*'] })))
    throw new Error('Google site access was declined.');
  const { token } = await chrome.identity.getAuthToken({ interactive: true });
  if (!token) throw new Error('Google Drive access was declined.');
  const boundary = 'connect-' + crypto.randomUUID();
  const metadata = JSON.stringify({ name: record.title, mimeType: 'application/vnd.google-apps.document' });
  const body = new Blob(
    [
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metadata,
      '\r\n--' + boundary + '\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n',
      writeConversation(record, 'txt'),
      '\r\n--' + boundary + '--\r\n',
    ],
    { type: 'multipart/related; boundary=' + boundary },
  );
  const response = await fetch(endpoint, {
    method: 'POST',
    body,
    headers: { Authorization: 'Bearer ' + token },
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(30000),
  });
  if (response.status === 401) await chrome.identity.removeCachedAuthToken({ token });
  if (!response.ok) throw new Error('Drive did not confirm the upload.');
  const result: unknown = await response.json();
  if (
    !result ||
    typeof result !== 'object' ||
    !('id' in result) ||
    typeof result.id !== 'string' ||
    !/^[a-zA-Z0-9_-]+$/.test(result.id)
  )
    throw new Error('Drive returned an unexpected file identifier.');
  return 'https://docs.google.com/document/d/' + result.id + '/edit';
}

export function GoogleDocs({ record, create }: { record: Conversation; create: typeof createDocument }) {
  const [busy, wait] = useState(false);
  const [link, show] = useState('');
  const [error, fail] = useState(false);
  async function send() {
    wait(true);
    fail(false);
    try {
      show(await create(record));
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <NativeDisclosure label="Export to Google Docs">
      <div className="stack">
        <p>
          Creates a new file in the connected Google Drive with the reviewed title and plain text. Check the account in
          Chrome first. Media files stay on this device.
        </p>
        {link ? (
          <a href={link} rel="noreferrer" target="_blank">
            Open document
          </a>
        ) : (
          <Button className="ui-control" variant="outline" disabled={busy} onClick={() => void send()}>
            {busy ? 'Creating…' : 'Create in Google Drive'}
          </Button>
        )}
        {error && <p role="alert">Creation was not confirmed. Check Drive for an existing copy before retrying.</p>}
      </div>
    </NativeDisclosure>
  );
}
