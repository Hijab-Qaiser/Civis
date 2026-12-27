import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './styles/app.css';
import { App } from './app/App.tsx';
import { attachAutosave } from './engine-adapter/autosave.ts';
import { createBrowserEngine } from './engine-adapter/create-engine.ts';
import { EngineProvider } from './engine-adapter/engine-context.tsx';
import { installTestHandle } from './engine-adapter/test-handle.ts';
import { toast } from './stores/toasts.ts';

const { engine, persistentSaves, storage } = createBrowserEngine();
attachAutosave(engine, storage, {
  onFailure: () => toast({ tone: 'warning', title: 'Autosave is not working', body: 'This browser refused to store the game (its storage may be full). Delete old saves in Settings, or export the game to a file.' }, 12_000),
});
installTestHandle(engine);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <EngineProvider engine={engine} persistentSaves={persistentSaves}>
      <App />
    </EngineProvider>
  </StrictMode>,
);
