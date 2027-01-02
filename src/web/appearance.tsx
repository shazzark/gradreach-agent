'use client';

import { useEffect, useState } from 'react';

function apply(value: string) {
  const mode = value === 'light' || value === 'dark' ? value : 'system';
  document.documentElement.dataset.theme = mode;
  document.documentElement.classList.toggle('night', mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches));
}

export function BrowserPreferences() {
  const [update, setUpdate] = useState<ServiceWorker>();
  useEffect(() => {
    try { apply(localStorage.getItem('appearance') ?? 'system'); } catch { apply('system'); }
    const query = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => apply(document.documentElement.dataset.theme ?? 'system');
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const workers = navigator.serviceWorker;
    let active = true;
    void workers.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
      function observe() {
        const worker = reg.installing;
        function ready() {
          if (active && workers.controller && reg.waiting) setUpdate(reg.waiting);
        }
        worker?.addEventListener('statechange', ready);
        ready();
      }
      reg.addEventListener('updatefound', observe);
      observe();
    }).catch(() => { /* Browser policy can disable installation. */ });
    return () => { active = false; };
  }, []);
  return update && <button className="fixed bottom-20 right-4 z-50 rounded-xl bg-green p-3 text-white"
    onClick={() => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      update.postMessage('activate');
    }}>Update GradReach and reload</button>;
}

export function Appearance() {
  const [choice, setChoice] = useState('system');
  useEffect(() => setChoice(document.documentElement.dataset.theme ?? 'system'), []);
  return <div className="border-t border-line p-3 text-sm">
    <label>Appearance
      <select className="mt-1 min-h-11 w-full rounded-xl bg-paper px-2" value={choice} onChange={e => {
        const value = e.target.value;
        setChoice(value);
        apply(value);
        try { localStorage.setItem('appearance', value); } catch { /* Session only. */ }
      }}>
        <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
      </select>
    </label>
    <details className="mt-3"><summary className="cursor-pointer">Install GradReach</summary>
      <p>In Chrome or Edge, choose Install app in the browser menu. On iPhone, open Safari and choose Share → Add to Home Screen. Your workspace requires a connection.</p>
    </details>
  </div>;
}
