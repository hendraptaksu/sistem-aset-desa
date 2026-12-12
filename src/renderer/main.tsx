import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { pasangApiWeb } from './lib/apiWeb.js';
import './index.css';

// Mode demo web: tidak ada preload Electron, jadi pasang jembatan `window.api`
// berbasis HTTP. Di Electron preload sudah mengisi `window.api`, fungsi ini
// langsung kembali tanpa efek.
pasangApiWeb();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
