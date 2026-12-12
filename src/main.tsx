import { preferenceBootstrap } from './services/preferences';
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/inter/300.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/inter/900.css';
import { App } from './App';
import { I18nProvider } from './i18n/I18nContext';
import './index.css';
import './themes.css';

async function main(): Promise<void> {
  await preferenceBootstrap.initialize();
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>
);

}

void main().catch((error: unknown) => {
  console.error(error);
  const root: HTMLElement | null = document.getElementById('root');
  if (root) root.textContent = 'Não foi possível abrir os dados locais. Recarregue a aplicação. / Unable to open local data. Reload the application.';
});
