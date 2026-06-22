"use client";
import { useEffect, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { track } from '../../lib/trackEvent';

function TrackerInner() {
  const pathname     = usePathname();
  const searchParams = useSearchParams();

  // Fire one session_start per browser session (sessionStorage-gated), so
  // we can count distinct visits/sessions, not just raw page views.
  useEffect(() => {
    try {
      if (!sessionStorage.getItem('instadal_session_started')) {
        sessionStorage.setItem('instadal_session_started', '1');
        track('session_start');
      }
    } catch {}
  }, []);

  // Fire a page_view on every route change (including the first load).
  useEffect(() => {
    track('page_view');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  // ── PWA install funnel ───────────────────────────────────────────────────
  // 'beforeinstallprompt' fires when the browser decides this visitor is
  // eligible to be offered the "Add to Home Screen" prompt — this is the
  // closest equivalent to "saw an app download option" for a PWA.
  // 'appinstalled' fires once they've actually gone through with it.
  useEffect(() => {
    const handleBeforeInstall = () => track('pwa_install_prompted');
    const handleInstalled     = () => track('pwa_install_accepted');

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  return null;
}

// useSearchParams requires a Suspense boundary in the app router.
export default function AnalyticsTracker() {
  return (
    <Suspense fallback={null}>
      <TrackerInner />
    </Suspense>
  );
}
