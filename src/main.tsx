import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { initLiteRender } from './lib/liteRender';

// Mode rendu allégé : activé avant le premier rendu pour éviter tout flash.
initLiteRender();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
