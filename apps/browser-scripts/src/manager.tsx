import { createRoot } from 'react-dom/client';
import type { Request } from '@rezics/browser-sdk';
import { ScriptsManager } from './scripts-manager';
import { download } from './download';
import type { ManagerServices } from './services';
import './styles.css';

const web = 'https://rezics.com';
async function read(path: string, params: Record<string, string>) {
  const permission = { origins: [web + '/*'] };
  if (!(await chrome.permissions.request(permission))) throw new Error('REZICS access declined.');
  const response = await fetch(web + path + '?' + new URLSearchParams(params), {
    signal: AbortSignal.timeout(15000),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok || !(await chrome.permissions.contains(permission)))
    throw new Error('Public record unavailable. Check the release and file evidence on REZICS.');
  return response.json();
}

const services: ManagerServices = {
  path: () => location.hash || '#catalogue',
  navigate(path) {
    location.hash = path;
  },
  subscribe(events) {
    const change = () => {
      events.navigate(services.path());
      window.scrollTo(0, 0);
    };
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes.inbox) events.inbox((changes.inbox.newValue as Request[] | undefined) ?? []);
      if (area === 'local' && changes.catalogue) events.reload();
    };
    window.addEventListener('hashchange', change);
    chrome.storage.onChanged.addListener(changed);
    chrome.permissions.onRemoved.addListener(events.reload);
    void chrome.storage.session.get<{ inbox?: Request[] }>('inbox').then((data) => events.inbox(data.inbox ?? []));
    return () => {
      window.removeEventListener('hashchange', change);
      chrome.storage.onChanged.removeListener(changed);
      chrome.permissions.onRemoved.removeListener(events.reload);
    };
  },
  protectDraft() {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  },
  async command(payload) {
    const reply = await chrome.runtime.sendMessage(payload);
    if (!reply?.ok) throw new Error(reply?.error || 'Reopen Scripts and try again.');
    return reply.value;
  },
  requestSites: (origins) => chrome.permissions.request({ origins }),
  search: (q, cursor) =>
    read('/api/search/suggestions', {
      q,
      locale: 'en',
      page: '1',
      ...(cursor && { cursor }),
      filter: JSON.stringify({ type: { in: ['rezics:PackageRelease'] } }),
    }),
  inspect: (id, offset) => read('/api/connect/script-release', { id, offset: String(offset) }),
  chooseFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = () => resolve(input.files?.[0]);
      input.oncancel = () => resolve(undefined);
      input.click();
    });
  },
  download,
  copy: (text) => navigator.clipboard.writeText(text),
  async open(url) {
    await chrome.tabs.create({ url });
  },
};

createRoot(document.getElementById('root')!).render(<ScriptsManager services={services} />);
