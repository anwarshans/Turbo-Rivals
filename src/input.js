export const DEFAULT_BINDINGS = [
  {
    throttle: 'KeyW',
    brake: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    handbrake: 'ShiftLeft',
    turbo: 'KeyE',
  },
  {
    throttle: 'ArrowUp',
    brake: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    handbrake: 'ShiftRight',
    turbo: 'Slash',
  },
];

export function formatKeyCode(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT',
    ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL',
    AltLeft: 'L-ALT', AltRight: 'R-ALT',
    Slash: '/', Space: 'SPACE', Numpad0: 'NUM 0',
  };
  return map[code] || code.toUpperCase();
}

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.bindings = this._loadBindings();
    this.p1 = { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false };
    this.p2 = { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false };
    this.onPause = null;
    this.onRestart = null;
    this.onAnyStart = null;
    this.locked = false;
    this.rebindCallback = null;

    this._onKeyDown = (e) => {
      // Allow normal typing inside custom player name inputs!
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const code = e.code;

      // Capture mode for key remapping
      if (this.rebindCallback) {
        e.preventDefault();
        const cb = this.rebindCallback;
        this.rebindCallback = null;
        if (code !== 'Escape') cb(code);
        else cb(null);
        return;
      }

      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (code === 'Escape' || code === 'KeyP') {
          if (this.onPause) this.onPause();
          return;
        }
        if (code === 'KeyR') {
          if (this.onRestart) this.onRestart();
          return;
        }
        if (code === 'Enter' || code === 'Space') {
          if (this.onAnyStart) this.onAnyStart();
        }
      }
      this.keys.add(code);
      this._updateStates();
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
      this._updateStates();
    };

    this._onBlur = () => {
      this.keys.clear();
      this._updateStates();
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  _loadBindings() {
    try {
      const raw = localStorage.getItem('vale_bindings_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === 2) return parsed;
      }
    } catch {}
    return [ { ...DEFAULT_BINDINGS[0] }, { ...DEFAULT_BINDINGS[1] } ];
  }

  saveBindings() {
    try {
      localStorage.setItem('vale_bindings_v1', JSON.stringify(this.bindings));
    } catch {}
  }

  setBinding(playerIndex, action, code) {
    if (this.bindings[playerIndex] && code) {
      this.bindings[playerIndex][action] = code;
      this.saveBindings();
      this._updateStates();
    }
  }

  resetBindings() {
    this.bindings = [ { ...DEFAULT_BINDINGS[0] }, { ...DEFAULT_BINDINGS[1] } ];
    this.saveBindings();
    this._updateStates();
  }

  startRebind(callback) {
    this.rebindCallback = callback;
  }

  _updateStates() {
    const k = this.keys;
    for (let i = 0; i < 2; i++) {
      const b = this.bindings[i];
      const st = i === 0 ? this.p1 : this.p2;
      st.throttle = k.has(b.throttle) ? 1 : 0;
      st.brake = k.has(b.brake) ? 1 : 0;
      st.left = k.has(b.left) ? 1 : 0;
      st.right = k.has(b.right) ? 1 : 0;
      st.handbrake = k.has(b.handbrake);
      // Keep convenient secondary turbo key when using default bindings
      st.turbo = k.has(b.turbo) || (i === 0 && k.has('KeyQ')) || (i === 1 && (k.has('ControlRight') || k.has('Numpad0')));
    }
  }

  getPlayerInput(index) {
    if (this.locked) {
      return { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false };
    }
    return index === 0 ? this.p1 : this.p2;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
