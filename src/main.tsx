import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { WizardApp } from './wizard/WizardApp';
import './styles.css';
import './wizard/wizard.css';

const root = document.getElementById('root');
const isWizard = new URLSearchParams(window.location.search).has('wizard');
if (root) {
  createRoot(root).render(
    <React.StrictMode>
      {isWizard ? <WizardApp /> : <App />}
    </React.StrictMode>,
  );
}
