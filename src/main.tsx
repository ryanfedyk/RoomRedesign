import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import { flushCloud, startCloud } from './cloud/cloud';

void startCloud();
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushCloud());

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
