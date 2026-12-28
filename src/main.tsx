import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { I18nProvider } from './lib/i18n.tsx';
import { auth, authFetch } from './lib/firebase.ts';
import type { AppLang } from './types/app.ts';
import './index.css';

const persistLanguagePreference = (language: AppLang) => {
  if (!auth.currentUser) return;
  void authFetch('/api/me/language', {
    method: 'PATCH',
    body: JSON.stringify({ language }),
  }).catch(() => {
    // Non-blocking: localStorage keeps the active choice if network fails
  });
};

createRoot(document.getElementById('root')!).render(
  <I18nProvider onPersistLanguage={persistLanguagePreference}>
    <App />
  </I18nProvider>,
);
