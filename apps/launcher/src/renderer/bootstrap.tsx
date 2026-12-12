import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LauncherApp } from './main';

declare const __REZICS_MOCK_LOGIN__: boolean;

const root = document.getElementById('root');
if (!root) throw new Error('Launcher root element is missing.');
createRoot(root).render(
  <StrictMode>
    <LauncherApp development={__REZICS_MOCK_LOGIN__} />
  </StrictMode>,
);
