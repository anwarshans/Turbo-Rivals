/**
 * Ultra-fast Smart Entry Point for Turbo Rivals.
 *
 * When a phone scans the PS5 QR code (?ps5=XXXX), it boots ONLY the lightweight
 * DualSense controller UI (<300ms, zero Three.js / texture / WebGL download!).
 * Normal visits boot the full 3D Showroom & Racing engine.
 */
const params = new URLSearchParams(window.location.search);
const ps5Code = params.get('ps5');

function showBootError(err) {
  const loader = document.getElementById('boot-loader');
  if (!loader) return;
  loader.classList.remove('hidden', 'fade-out');
  const title = loader.querySelector('.bl-title');
  const sub = loader.querySelector('.bl-sub');
  const bar = loader.querySelector('.bl-spinner');
  const btn = document.getElementById('btn-boot-reload');
  if (title) title.textContent = 'FAILED TO START ENGINE';
  if (sub) sub.textContent = err && err.message ? err.message : 'Check WebGL support and reload the page.';
  if (bar) bar.classList.add('hidden');
  if (btn) btn.classList.remove('hidden');
}

window.__hideBootLoader = function () {
  const loader = document.getElementById('boot-loader');
  if (!loader || loader.dataset.done === '1') return;
  loader.dataset.done = '1';
  loader.classList.add('fade-out');
  setTimeout(() => loader.classList.add('hidden'), 420);
};

window.addEventListener('error', (e) => {
  if (document.getElementById('boot-loader')?.dataset.done !== '1') {
    showBootError(e.error || new Error(e.message || 'Script error'));
  }
});

// Register PWA service worker & sleek "Install as App" popup on both main game & phone controller
import('./pwaInstall.js?v=53')
  .then(({ initPWAInstall }) => initPWAInstall())
  .catch(() => {});

if (ps5Code) {
  document.getElementById('start-screen')?.classList.add('hidden');
  document.getElementById('game-canvas')?.classList.add('hidden');
  document.body.classList.add('ps5-standalone');

  import('./ps5Controller.js?v=53')
    .then(({ PS5ControllerUI }) => {
      window.__hideBootLoader?.();
      const ui = new PS5ControllerUI({
        standalone: true,
        onExit: () => {
          window.location.href = `${window.location.origin}${window.location.pathname}`;
        },
      });
      ui.open({ code: ps5Code, autoConnect: true });
    })
    .catch((err) => {
      console.error('PS5 controller boot failed:', err);
      showBootError(err);
    });
} else {
  import('./main.js?v=53').catch((err) => {
    console.error('Turbo Rivals boot failed:', err);
    showBootError(err);
  });
}
