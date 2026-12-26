import { useCallback, useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

function detectIos(): boolean {
  if (typeof window === "undefined") return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

/**
 * Captures the native browser `beforeinstallprompt` event so users can download/install
 * Krikbuzz Live as a standalone desktop or mobile app with a single click, with an accessible
 * fallback guide for browsers that require manual Add-to-Home-Screen / address-bar installation.
 */
export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [isInstalling, setIsInstalling] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [installStatusNote, setInstallStatusNote] = useState<string | null>(null);
  const isIos = detectIos();

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallStatusNote("Krikbuzz Live installed cleanly! Launch it anytime from your home screen or desktop apps.");
    };

    const mq = window.matchMedia("(display-mode: standalone)");
    const onModeChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) setIsInstalled(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    mq.addEventListener("change", onModeChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
      mq.removeEventListener("change", onModeChange);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isInstalled) {
      setInstallStatusNote("App is already installed in standalone mode on this device.");
      setInstallModalOpen(true);
      return;
    }

    if (deferredPrompt) {
      setIsInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setIsInstalled(true);
          setDeferredPrompt(null);
          setInstallStatusNote("Download started! Check your Desktop / Home Screen for the Krikbuzz Live app icon.");
        } else {
          setInstallStatusNote("Install prompt dismissed — click Install App again whenever you're ready.");
        }
      } finally {
        setIsInstalling(false);
      }
      return;
    }

    // Fallback instructions modal for iOS Safari / desktop browsers without native prompt fired yet
    setInstallModalOpen(true);
  }, [deferredPrompt, isInstalled]);

  return {
    canNativeInstall: Boolean(deferredPrompt),
    isInstalled,
    isInstalling,
    isIos,
    installModalOpen,
    setInstallModalOpen,
    installStatusNote,
    clearInstallStatusNote: () => setInstallStatusNote(null),
    triggerInstall,
  };
}
