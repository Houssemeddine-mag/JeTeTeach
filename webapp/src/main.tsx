import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './auth';
import { SettingsProvider } from './settings';
import './styles.css';

// StrictMode is intentionally omitted: its double-invoked effects can consume a
// Firebase redirect result twice and leave sign-in in a confusing state.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </AuthProvider>,
);
