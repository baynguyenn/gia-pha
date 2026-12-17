import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { installGlobalErrorReporting } from './lib/errorReport';

// Lỗi chưa ai bắt trên cả trang: gửi về máy chủ để Admin thấy (chỉ bản thật).
installGlobalErrorReporting();

// Register PWA Service Worker for installability on iOS / Android / Windows / Mac
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('SW registration skipped:', err);
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
