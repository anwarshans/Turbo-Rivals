/**
 * Admin-only Custom Showroom Interior & Ambient Lighting Controller.
 * Adds dealership-style lighting presets, custom tint color, and brightness control
 * locked behind an Admin PIN (default: 1234).
 */
export const SHOWROOM_LIGHT_PRESETS = [
  { id: 'studio',  label: 'Studio White',  color: '#ffffff', key: '#fffaf0', hemi: '#dce8f8', intensity: 1.45 },
  { id: 'sunset',  label: 'Golden Hour',   color: '#ffae52', key: '#ffd194', hemi: '#a8b8d8', intensity: 1.55 },
  { id: 'cyber',   label: 'Cyber Neon',    color: '#00f0ff', key: '#00e5ff', hemi: '#ff42c6', intensity: 1.75 },
  { id: 'emerald', label: 'Emerald VIP',   color: '#2eff94', key: '#a8ffd0', hemi: '#1f5c42', intensity: 1.55 },
  { id: 'crimson', label: 'Crimson Track', color: '#ff3b30', key: '#ff7066', hemi: '#3d2a3a', intensity: 1.60 },
  { id: 'royal',   label: 'Midnight Blue', color: '#3b82f6', key: '#93c5fd', hemi: '#1e2a4a', intensity: 1.50 },
];

const ADMIN_PIN = '1234';

export function initAdminShowroomLights(applyFn) {
  let unlocked = sessionStorage.getItem('tr_admin_lights') === '1';
  let activePreset = 'studio';
  let customColor = '#ffffff';
  let brightness = 1.45;

  // Compact top-right trigger button
  const btn = document.createElement('button');
  btn.id = 'btn-admin-lights';
  btn.type = 'button';
  btn.textContent = unlocked ? '💡 LIGHTS' : '🔒 LIGHTS';
  btn.title = 'Admin-only Showroom Lighting';
  btn.style.cssText = [
    'position:fixed', 'top:10px', 'right:12px', 'z-index:85',
    'padding:6px 12px', 'border-radius:8px', 'cursor:pointer',
    'border:1px solid rgba(255,207,110,0.45)',
    'background:rgba(12,16,24,0.82)', 'color:#ffcf6e',
    'font:800 10px "Inter","Segoe UI",sans-serif', 'letter-spacing:0.1em',
    'backdrop-filter:blur(8px)',
  ].join(';');
  document.body.appendChild(btn);

  // Floating sleek control popover
  const panel = document.createElement('div');
  panel.id = 'admin-lights-panel';
  panel.style.cssText = [
    'position:fixed', 'top:44px', 'right:12px', 'z-index:86',
    'width:236px', 'padding:12px', 'border-radius:12px',
    'background:rgba(12,16,24,0.94)', 'color:#f5f3ee',
    'border:1px solid rgba(255,255,255,0.16)',
    'box-shadow:0 18px 48px rgba(0,0,0,0.65)',
    'font-family:"Inter","Segoe UI",sans-serif',
    'display:none',
  ].join(';');
  document.body.appendChild(panel);

  function notify() {
    applyFn({
      presetId: activePreset,
      color: customColor,
      brightness,
    });
  }

  function renderPanel() {
    if (!unlocked) {
      panel.innerHTML = `
        <div style="font-size:10px;font-weight:800;letter-spacing:0.14em;color:#ffcf6e;margin-bottom:8px;">ADMIN ONLY · SHOWROOM LIGHTS</div>
        <div style="display:flex;gap:6px;">
          <input id="admin-pin-input" type="password" placeholder="PIN (1234)" maxlength="8"
            style="flex:1;padding:6px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.22);background:#0c1018;color:#fff;font-size:12px;" />
          <button id="admin-pin-submit" type="button"
            style="padding:6px 10px;border-radius:6px;border:none;background:#ffcf6e;color:#14120c;font-weight:800;font-size:11px;cursor:pointer;">UNLOCK</button>
        </div>
        <div id="admin-pin-err" style="font-size:10px;color:#ff6b61;margin-top:6px;min-height:14px;"></div>
      `;
      const inp = panel.querySelector('#admin-pin-input');
      const go = panel.querySelector('#admin-pin-submit');
      const err = panel.querySelector('#admin-pin-err');
      const check = () => {
        if ((inp.value || '').trim() === ADMIN_PIN) {
          unlocked = true;
          sessionStorage.setItem('tr_admin_lights', '1');
          btn.textContent = '💡 LIGHTS';
          renderPanel();
        } else {
          err.textContent = 'Wrong Admin PIN';
        }
      };
      go.addEventListener('click', check);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
      return;
    }

    const presetHtml = SHOWROOM_LIGHT_PRESETS.map((p) => {
      const act = activePreset === p.id;
      return `<button data-lp="${p.id}" type="button" style="
        cursor:pointer;padding:6px 6px;border-radius:6px;font-size:9px;font-weight:800;
        border:1px solid ${act ? p.color : 'rgba(255,255,255,0.14)'};
        background:${act ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.35)'};
        color:#fff;display:flex;align-items:center;gap:5px;">
        <span style="width:9px;height:9px;border-radius:50%;background:${p.color};flex-shrink:0;"></span>${p.label}
      </button>`;
    }).join('');

    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:10px;font-weight:800;letter-spacing:0.12em;color:#ffcf6e;">SHOWROOM LIGHTS</span>
        <button id="admin-lock-btn" type="button" style="border:none;background:transparent;color:rgba(255,255,255,0.6);font-size:10px;cursor:pointer;">LOCK</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:10px;">${presetHtml}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;margin-bottom:6px;">
        <span>CUSTOM COLOR</span>
        <input id="admin-color-pick" type="color" value="${customColor}" style="width:36px;height:22px;border:none;background:none;cursor:pointer;" />
      </div>
      <div style="font-size:10px;margin-bottom:2px;">BRIGHTNESS</div>
      <input id="admin-bright-range" type="range" min="0.4" max="2.6" step="0.05" value="${brightness}"
        style="width:100%;accent-color:#ffcf6e;cursor:pointer;" />
    `;

    panel.querySelectorAll('[data-lp]').forEach((b) => {
      b.addEventListener('click', () => {
        const pr = SHOWROOM_LIGHT_PRESETS.find((x) => x.id === b.dataset.lp);
        if (!pr) return;
        activePreset = pr.id;
        customColor = pr.color;
        brightness = pr.intensity;
        notify();
        renderPanel();
      });
    });

    panel.querySelector('#admin-color-pick').addEventListener('input', (e) => {
      activePreset = 'custom';
      customColor = e.target.value;
      notify();
    });

    panel.querySelector('#admin-bright-range').addEventListener('input', (e) => {
      brightness = Number(e.target.value);
      notify();
    });

    panel.querySelector('#admin-lock-btn').addEventListener('click', () => {
      unlocked = false;
      sessionStorage.removeItem('tr_admin_lights');
      btn.textContent = '🔒 LIGHTS';
      renderPanel();
    });
  }

  btn.addEventListener('click', () => {
    const open = panel.style.display === 'block';
    panel.style.display = open ? 'none' : 'block';
    if (!open) renderPanel();
  });
}
