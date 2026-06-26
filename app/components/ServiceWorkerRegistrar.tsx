"use client";
import { useEffect } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// SERVICE WORKER REGISTRAR
//
// Registers sw.js for offline caching and installability.
//
// Install prompt: We deliberately let the BROWSER handle the install UI.
// Chrome/Safari show their own native prompt (address bar chip on desktop,
// "Add to Home Screen" sheet on mobile) which looks native and is trusted.
// Our custom banner was ugly and competed with the splash screen.
// The only thing we do here: prevent the default mini-info-bar on desktop
// Chrome (which is even uglier) and trigger the prompt at a good moment —
// after the user has had time to see the app (30s delay).
// ─────────────────────────────────────────────────────────────────────────────

export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    // ── Register service worker ─────────────────────────────────────────────
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(reg => reg.update())
        .catch(err => console.warn('[Instadal SW] Registration failed:', err));
    }

    // ── Already installed as PWA — nothing to do ────────────────────────────
    if (window.matchMedia('(display-mode: standalone)').matches) return;

    // ── Capture & hold the browser's install prompt ─────────────────────────
    // We prevent the default mini-bar (ugly), then trigger the native prompt
    // ourselves after 30 seconds — enough time for the user to engage first.
    let deferredPrompt: any = null;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPrompt = e;

      // Trigger the browser's native install prompt after 30 seconds.
      // This shows Chrome's clean bottom-sheet on mobile, or the address-bar
      // install icon on desktop — both look polished and trusted.
      setTimeout(() => {
        if (deferredPrompt) {
          deferredPrompt.prompt();
          deferredPrompt.userChoice.then(() => {
            deferredPrompt = null;
          });
        }
      }, 30000);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  // No UI — the browser owns the install experience now
  return null;
}
