"use client";
import { useEffect, useState } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// SERVICE WORKER REGISTRAR + PWA INSTALL PROMPT
//
// This component does two things:
//
// 1. Registers the service worker (sw.js) so the app is cached for offline
//    use and Chrome/Safari considers it installable.
//
// 2. Listens for the browser's `beforeinstallprompt` event, which fires when
//    Chrome decides the PWA criteria are met. We hold the event and show our
//    own "Install App" banner instead of the browser's generic prompt. This
//    gives us full control over the design and timing.
//
// WHY A SEPARATE COMPONENT:
//   layout.js is a Server Component. Service workers and window events are
//   browser APIs — they can only run client-side. Splitting this into its own
//   "use client" component keeps layout.js clean and server-renderable.
// ─────────────────────────────────────────────────────────────────────────────

export default function ServiceWorkerRegistrar() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [showBanner,    setShowBanner]    = useState(false);
  const [dismissed,     setDismissed]     = useState(false);
  const [installed,     setInstalled]     = useState(false);

  useEffect(() => {
    // ── Register service worker ───────────────────────────────────────────────
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(reg => {
          // Check for updates every time the app loads
          reg.update();
        })
        .catch(err => {
          // Silent fail — SW is an enhancement, not a requirement
          console.warn('[Instadal SW] Registration failed:', err);
        });
    }

    // ── Check if already installed ────────────────────────────────────────────
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setInstalled(true);
      return; // Already running as PWA — don't show the install banner
    }

    // ── Check if user dismissed the banner before ─────────────────────────────
    const wasDismissed = sessionStorage.getItem('instadal_install_dismissed');
    if (wasDismissed) return;

    // ── Capture the install prompt ────────────────────────────────────────────
    const handleBeforeInstall = (e) => {
      e.preventDefault(); // Stop Chrome from showing its own mini-bar
      setInstallPrompt(e);
      // Small delay so it doesn't compete with the splash screen
      setTimeout(() => setShowBanner(true), 4000);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    // Listen for successful install
    window.addEventListener('appinstalled', () => {
      setInstalled(true);
      setShowBanner(false);
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstalled(true);
      // Request push notification permission after install acceptance
      if ('Notification' in window && Notification.permission === 'default') {
        setTimeout(() => {
          Notification.requestPermission();
        }, 2000);
      }
    }
    }
    setShowBanner(false);
    setInstallPrompt(null);
  };

  const handleEnableNotifications = async () => {
    if ('Notification' in window) {
      await Notification.requestPermission();
    }
  };

  const handleDismiss = () => {
    setShowBanner(false);
    setDismissed(true);
    sessionStorage.setItem('instadal_install_dismissed', '1');
  };

  // Don't render anything if already installed or banner not ready
  if (installed || !showBanner || dismissed) return null;

  return (
    <div
      className="fixed bottom-20 left-4 right-4 z-[150] max-w-sm mx-auto"
      style={{ filter: 'drop-shadow(0 8px 32px rgba(0,0,0,0.18))' }}
    >
      <div className="bg-black rounded-2xl overflow-hidden border border-white/10">
        {/* Orange accent bar */}
        <div className="h-1 bg-gradient-to-r from-orange-500 to-amber-400" />

        <div className="p-4 flex items-center gap-4">
          {/* App icon */}
          <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-orange-500 flex items-center justify-center">
            <img src="/icon-192.png" alt="Instadal" className="w-full h-full object-cover" />
          </div>

          {/* Text */}
          <div className="flex-1 min-w-0">
            <p className="text-white font-black text-sm leading-tight">Add Instadal to Home Screen</p>
            <p className="text-gray-400 text-[10px] mt-0.5 leading-snug">
              Order faster. Works offline. No app store needed.
            </p>
          </div>

          {/* Dismiss */}
          <button
            onClick={handleDismiss}
            className="text-gray-500 hover:text-gray-300 text-lg font-black shrink-0 leading-none"
          >
            ×
          </button>
        </div>

        {/* Buttons */}
        <div className="px-4 pb-4 flex flex-col gap-2">
          <button
            onClick={handleInstall}
            className="w-full bg-orange-500 hover:bg-orange-400 text-white font-black text-xs py-2.5 rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5"
              strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            Install App — It&apos;s Free
          </button>
          {'Notification' in (typeof window !== 'undefined' ? window : {}) && typeof Notification !== 'undefined' && Notification.permission === 'default' && (
            <button
              onClick={handleEnableNotifications}
              className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold text-xs py-2 rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
              Enable order notifications
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
