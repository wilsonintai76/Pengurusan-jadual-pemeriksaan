import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LupaKataLaluanPage, TetapSemulaKataLaluanPage } from '@/components/KataLaluanPulihPage';
import { watchForNewVersion } from '@/lib/versionWatcher';
import './index.css';

const container = document.getElementById('root');

if (!container) {
  throw new Error('Elemen #root tidak ditemui dalam index.html');
}

watchForNewVersion();

/** Halaman pemulihan kata laluan dipautkan daripada e-mel (SPA fallback kekal berfungsi). */
function HalamanSemasa() {
  const { pathname, search } = window.location;

  if (pathname.startsWith('/tetap-semula')) {
    return <TetapSemulaKataLaluanPage token={new URLSearchParams(search).get('token') ?? ''} />;
  }
  if (pathname.startsWith('/lupa-kata-laluan')) {
    return <LupaKataLaluanPage />;
  }
  return <App />;
}

createRoot(container).render(
  <StrictMode>
    <HalamanSemasa />
  </StrictMode>
);
