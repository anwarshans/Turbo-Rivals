/**
 * Turbo Rivals PWA Installer & Popup Banner.
 * - Registers ./sw.js so Android Chrome / Edge / Desktop Chrome enable native app install.
 * - Shows a sleek dismissible Install App popup automatically (unless already running standalone).
 * - Handles native beforeinstallprompt directly, iOS Safari Add-to-Home-Screen guide, & fallback instructions.
 */
const DISMISS_KEY = 'tr_pwa_dismissed_v1';

let deferredPrompt = null;
let popupEl = null;
let guideEl = null;
let installBtnEl = null;
let statusNoteEl = null;
let autoShowTimer = 0;

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true
  );
}

function isIOS() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
}

function hidePopup() {
  clearTimeout(autoShowTimer);
  popupEl?.classList.remove('open');
  setTimeout(() => {
    if (!popupEl?.classList.contains('open')) popupEl?.classList.add('hidden');
  }, 260);
}

function showPopup(force = false) {
  if (!popupEl || isStandalone()) return;
  if (!force && sessionStorage.getItem(DISMISS_KEY) === '1') return;
  popupEl.classList.remove('hidden');
  guideEl?.classList.add('hidden');
  if (statusNoteEl) {
    statusNoteEl.textContent = deferredPrompt
      ? 'One-tap fullscreen Web App install'
      : (isIOS()
          ? 'Add to your iPhone / iPad Home Screen'
          : 'Install for instant fullscreen launch');
  }
  if (installBtnEl) installBtnEl.textContent = 'INSTALL APP';
  requestAnimationFrame(() => popupEl.classList.add('open'));
}

export async function triggerInstallApp() {
  if (isStandalone()) {
    if (statusNoteEl) statusNoteEl.textContent = 'Already running as installed App!';
    return;
  }

  // Real native browser install dialog (Android Chrome / Desktop Chrome / Edge / Brave / Samsung Internet)
  if (deferredPrompt) {
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (choice?.outcome === 'accepted') {
        hidePopup();
      } else if (statusNoteEl) {
        statusNoteEl.textContent = 'Tap INSTALL APP anytime to download.';
      }
    } catch {
      deferredPrompt = null;
    }
    return;
  }

  // iOS Safari visual 2-step guide
  if (isIOS()) {
    popupEl?.classList.remove('hidden');
    requestAnimationFrame(() => popupEl?.classList.add('open'));
    if (guideEl) {
      guideEl.classList.remove('hidden');
      guideEl.innerHTML =
        '<span>1. Tap <strong>Share</strong> (box &uarr;) in Safari</span>' +
        '<span>2. Tap <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong></span>';
    }
    return;
  }

  // Other desktop / mobile browsers without native prompt yet
  popupEl?.classList.remove('hidden');
  requestAnimationFrame(() => popupEl?.classList.add('open'));
  if (guideEl) {
    guideEl.classList.remove('hidden');
    guideEl.innerHTML =
      '<span>1. Open browser menu (<strong>&vellip;</strong>)</span>' +
      '<span>2. Select <strong>Install Turbo Rivals</strong> or <strong>Add to Home screen</strong></span>';
  }
}

export function initPWAInstall() {
  popupEl = document.getElementById('pwa-install-popup');
  guideEl = document.getElementById('pwa-guide');
  installBtnEl = document.getElementById('btn-pwa-install');
  statusNoteEl = document.getElementById('pwa-status-note');
  const closeBtn = document.getElementById('btn-pwa-close');
  const laterBtn = document.getElementById('btn-pwa-later');
  const pauseInstallBtn = document.getElementById('btn-pause-install-app');

  if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  if (isStandalone()) {
    pauseInstallBtn?.classList.add('hidden');
    return;
  }

  installBtnEl?.addEventListener('click', () => triggerInstallApp());
  pauseInstallBtn?.addEventListener('click', () => showPopup(true));

  const dismiss = () => {
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch {}
    hidePopup();
  };
  closeBtn?.addEventListener('click', dismiss);
  laterBtn?.addEventListener('click', dismiss);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (statusNoteEl) statusNoteEl.textContent = 'Ready — tap to install as Web App!';
    // Show immediately once browser marks app installable (if not dismissed)
    clearTimeout(autoShowTimer);
    autoShowTimer = setTimeout(() => showPopup(false), 1200);
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch {}
    hidePopup();
    pauseInstallBtn?.classList.add('hidden');
  });

  // Gentle auto-popup after showroom finishes warming up (works on iOS + desktop fallback too!)
  autoShowTimer = setTimeout(() => {
    const startScreen = document.getElementById('start-screen');
    const isMenuVisible = startScreen && !startScreen.classList.contains('hidden');
    if (isMenuVisible || document.body.classList.contains('ps5-standalone')) {
      showPopup(false);
    }
  }, 3200);
}
