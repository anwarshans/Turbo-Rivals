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
    this.singleMode = false;
    this.singlePreset = 'wasd'; // 'wasd' | 'arrows' | 'both'
    try {
      const sp = localStorage.getItem('vale_single_preset_v1');
      if (sp === 'wasd' || sp === 'arrows' || sp === 'both') this.singlePreset = sp;
    } catch {}
    this.p1 = { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false };
    this.p2 = { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false };
    this.touchP1 = { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false };
    this.remote = [this._emptyRemote(), this._emptyRemote(), this._emptyRemote(), this._emptyRemote()];
    this.touchActive = false;
    this.autoGas = false;
    try {
      this.autoGas = localStorage.getItem('vale_autogas_v1') === '1';
    } catch {}
    this.onPause = null;
    this.onRestart = null;
    this.onAnyStart = null;
    this.onCameraCycle = null;
    this.onShiftUp = null;
    this.onShiftDown = null;
    this.onResetTrack = null;
    this.lookBack = false;
    this.tiltEnabled = false;
    this.tiltAxis = 0;
    this.steerSensitivity = 1.0;
    this._gpPrevButtons = [[], [], [], []];
    this.locked = false;
    this.rebindCallback = null;

    this._onDeviceOrientation = (e) => {
      if (!this.tiltEnabled) return;
      const isLandscape = window.innerWidth > window.innerHeight;
      const raw = isLandscape ? (e.beta || 0) : (e.gamma || 0);
      // Deadzone 2.5°, max lock at 26°
      const dz = 2.5;
      let val = 0;
      if (Math.abs(raw) > dz) {
        val = (raw - Math.sign(raw) * dz) / 24;
      }
      this.tiltAxis = Math.max(-1, Math.min(1, -val * this.steerSensitivity));
    };
    window.addEventListener('deviceorientation', this._onDeviceOrientation);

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
        if (code === 'KeyC') {
          if (this.onCameraCycle) this.onCameraCycle();
          return;
        }
        if (code === 'KeyX' || code === 'BracketRight') {
          if (this.onShiftUp) this.onShiftUp();
          return;
        }
        if (code === 'KeyZ' || code === 'BracketLeft') {
          if (this.onShiftDown) this.onShiftDown();
          return;
        }
        if (code === 'KeyT') {
          if (this.onResetTrack) this.onResetTrack();
          return;
        }
        if (code === 'Enter' || code === 'Space') {
          if (this.onAnyStart) this.onAnyStart();
        }
      }
      if (code === 'KeyV') this.lookBack = true;
      this.keys.add(code);
      this._updateStates();
    };

    this._onKeyUp = (e) => {
      if (e.code === 'KeyV') this.lookBack = false;
      this.keys.delete(e.code);
      this._updateStates();
    };

    this._onBlur = () => {
      this.keys.clear();
      this.clearTouch();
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
    this.singlePreset = 'wasd';
    try { localStorage.setItem('vale_single_preset_v1', 'wasd'); } catch {}
    this.saveBindings();
    this._updateStates();
  }

  setSingleMode(enabled) {
    this.singleMode = !!enabled;
  }

  setSinglePreset(preset) {
    const p = (preset === 'arrows' || preset === 'both') ? preset : 'wasd';
    this.singlePreset = p;
    try { localStorage.setItem('vale_single_preset_v1', p); } catch {}
    if (p === 'arrows') {
      this.bindings[0] = { ...DEFAULT_BINDINGS[1] };
      this.bindings[1] = { ...DEFAULT_BINDINGS[0] };
    } else {
      this.bindings[0] = { ...DEFAULT_BINDINGS[0] };
      this.bindings[1] = { ...DEFAULT_BINDINGS[1] };
    }
    this.saveBindings();
    this._updateStates();
    return p;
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

  setTouchAction(action, value) {
    if (!(action in this.touchP1)) return;
    if (action === 'handbrake' || action === 'turbo') {
      this.touchP1[action] = !!value;
    } else {
      const n = Number(value);
      this.touchP1[action] = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
    }
  }

  /**
   * Proportional analog steering axis in [-1, +1]:
   *   +1 = full left, -1 = full right, 0 = neutral
   */
  setTouchSteer(axis) {
    const a = Number.isFinite(axis) ? Math.max(-1, Math.min(1, axis)) : 0;
    this.touchP1.left = a > 0 ? a : 0;
    this.touchP1.right = a < 0 ? -a : 0;
  }

  clearTouch() {
    this.touchP1.throttle = 0;
    this.touchP1.brake = 0;
    this.touchP1.left = 0;
    this.touchP1.right = 0;
    this.touchP1.handbrake = false;
    this.touchP1.turbo = false;
  }

  setAutoGas(enabled) {
    this.autoGas = !!enabled;
    try {
      localStorage.setItem('vale_autogas_v1', this.autoGas ? '1' : '0');
    } catch {}
  }

  setTouchActive(active) {
    this.touchActive = !!active;
    if (!this.touchActive) this.clearTouch();
  }

  setTiltEnabled(enabled) {
    this.tiltEnabled = !!enabled;
    if (!this.tiltEnabled) this.tiltAxis = 0;
  }

  pollGamepad(gpIndex = 0) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const connected = Array.from(navigator.getGamepads()).filter((p) => p && p.connected);
    const gp = connected[gpIndex];
    if (!gp) return null;

    if (!this._gpPrevButtons[gpIndex]) this._gpPrevButtons[gpIndex] = [];
    const prev = this._gpPrevButtons[gpIndex];
    const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const val = (i) => (gp.buttons[i] ? gp.buttons[i].value : 0);
    const justPressed = (i) => btn(i) && !prev[i];

    if (justPressed(9) && this.onPause) this.onPause();             // Start
    if (justPressed(3) && this.onCameraCycle) this.onCameraCycle(gpIndex); // Y / Triangle
    if (justPressed(5) && this.onShiftUp) this.onShiftUp(gpIndex);   // RB / R1
    if (justPressed(4) && this.onShiftDown) this.onShiftDown(gpIndex); // LB / L1

    const rawX = gp.axes[0] || 0;
    const steer = Math.abs(rawX) > 0.12 ? -Math.max(-1, Math.min(1, rawX)) : 0;
    this._gpPrevButtons[gpIndex] = gp.buttons.map((b) => !!b.pressed);

    return {
      throttle: val(7),
      brake: val(6),
      left: steer > 0 ? steer : 0,
      right: steer < 0 ? -steer : 0,
      handbrake: btn(0), // A / Cross
      turbo: btn(1),     // B / Circle
      lookBack: btn(2),  // X / Square
    };
  }

  _emptyRemote() {
    return { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false, lookBack: false };
  }

  setRemoteInput(slot, data) {
    if (slot < 0 || slot > 3) return;
    if (!data) {
      this.clearRemote(slot);
      return;
    }
    const clamp01 = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
    };
    const r = this.remote[slot];
    r.throttle = clamp01(data.throttle);
    r.brake = clamp01(data.brake);
    r.left = clamp01(data.left);
    r.right = clamp01(data.right);
    r.handbrake = !!data.handbrake;
    r.turbo = !!data.turbo;
    r.lookBack = !!data.lookBack;
  }

  clearRemote(slot) {
    if (slot === undefined) {
      for (let i = 0; i < 4; i++) this.remote[i] = this._emptyRemote();
      return;
    }
    if (slot >= 0 && slot <= 3) {
      this.remote[slot] = this._emptyRemote();
    }
  }

  getPlayerInput(index) {
    if (this.locked || index < 0 || index > 3) {
      return { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false, lookBack: false };
    }
    const r = this.remote[index];
    const gp = this.pollGamepad(index);

    if (index === 1) {
      return {
        throttle: Math.max(this.p2.throttle, r.throttle, gp ? gp.throttle : 0),
        brake: Math.max(this.p2.brake, r.brake, gp ? gp.brake : 0),
        left: Math.max(this.p2.left, r.left, gp ? gp.left : 0),
        right: Math.max(this.p2.right, r.right, gp ? gp.right : 0),
        handbrake: this.p2.handbrake || r.handbrake || (gp ? gp.handbrake : false),
        turbo: this.p2.turbo || r.turbo || (gp ? gp.turbo : false),
        lookBack: !!r.lookBack || (gp ? gp.lookBack : false),
      };
    }

    if (index >= 2) {
      return {
        throttle: Math.max(r.throttle, gp ? gp.throttle : 0),
        brake: Math.max(r.brake, gp ? gp.brake : 0),
        left: Math.max(r.left, gp ? gp.left : 0),
        right: Math.max(r.right, gp ? gp.right : 0),
        handbrake: r.handbrake || (gp ? gp.handbrake : false),
        turbo: r.turbo || (gp ? gp.turbo : false),
        lookBack: !!r.lookBack || (gp ? gp.lookBack : false),
      };
    }

    const kb = this.p1;
    const alt = (this.singleMode && this.singlePreset === 'both') ? this.p2 : null;
    const t = this.touchP1;
    const brake = Math.max(kb.brake, alt ? alt.brake : 0, t.brake, r.brake, gp ? gp.brake : 0);
    const autoThrottle = (this.touchActive && this.autoGas && brake < 0.1) ? 1 : 0;
    const tiltL = (this.tiltEnabled && this.tiltAxis > 0) ? this.tiltAxis : 0;
    const tiltR = (this.tiltEnabled && this.tiltAxis < 0) ? -this.tiltAxis : 0;

    return {
      throttle: Math.max(kb.throttle, alt ? alt.throttle : 0, t.throttle, r.throttle, gp ? gp.throttle : 0, autoThrottle),
      brake,
      left: Math.max(kb.left, alt ? alt.left : 0, t.left, r.left, tiltL, gp ? gp.left : 0),
      right: Math.max(kb.right, alt ? alt.right : 0, t.right, r.right, tiltR, gp ? gp.right : 0),
      handbrake: kb.handbrake || (alt ? alt.handbrake : false) || t.handbrake || r.handbrake || (gp ? gp.handbrake : false),
      turbo: kb.turbo || (alt ? alt.turbo : false) || t.turbo || r.turbo || (gp ? gp.turbo : false),
      lookBack: this.lookBack || r.lookBack || (gp ? gp.lookBack : false),
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('deviceorientation', this._onDeviceOrientation);
  }
}
