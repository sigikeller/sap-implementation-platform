import '@ui5/webcomponents-react/dist/Assets.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '@ui5/webcomponents-react/ThemeProvider';
import { App } from './App';
import { I18nProvider } from './lib/i18n';
import { SettingsProvider } from './lib/settings';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <SettingsProvider>
          <App />
        </SettingsProvider>
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
);
