import { createRoot } from 'react-dom/client';
import { LocalEditor } from './local-editor.tsx';
import { tauriFiles } from './tauri-file-port.ts';
import './styles.css';

createRoot(document.getElementById('root')!).render(<LocalEditor files={tauriFiles} />);
