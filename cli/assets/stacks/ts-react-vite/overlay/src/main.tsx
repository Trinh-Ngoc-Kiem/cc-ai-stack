// First, so errors raised while the rest loads are reported.
import './observability';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { ItemsPanel } from './items/items-panel';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>__PROJECT_NAME__</h1>
      <ItemsPanel />
    </main>
  </StrictMode>,
);
