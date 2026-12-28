import { StrictMode } from 'react';
import { LocaleProvider } from '@rezics/ui/locale';
import { createRoot } from 'react-dom/client';
import { LauncherApp } from './main';

declare const __REZICS_MOCK_LOGIN__: boolean;

const root = document.getElementById('root');
if (!root) throw new Error('Launcher root element is missing.');
createRoot(root).render(
  <StrictMode>
    <LocaleProvider locale={document.documentElement.lang}>
      <LauncherApp development={__REZICS_MOCK_LOGIN__} />
    </LocaleProvider>
  </StrictMode>,
);
