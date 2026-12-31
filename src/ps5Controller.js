/**
 * Full-Screen PlayStation 5 DualSense Wireless Controller UI.
 * Supports both ultra-fast standalone boot (?ps5=CODE) and launching from the showroom.
 */
import { PS5ControllerLink, normalizeRoomCode } from './ps5Network.js?v=54';
import { renderCarPreviewSvg } from './carPreviewSvg.js?v=54';

const NAME_STORAGE_KEY = 'vale_ps5_ctrl_name_v1';
const STEER_STORAGE_KEY = 'vale_ps5_steer_v1';

export class PS5ControllerUI {
  constructor({ standalone = false, onExit = null } = {}) {
    this.standalone = standalone;
    this.onExit = onExit;
    this.link = new PS5ControllerLink();

    this.state = {
      throttle: 0,
      brake: 0,
      steer: 0, // +1 left, -1 right
      handbrake: false,
      turbo: false,
      lookBack: false,
    };
    this.autoGas = false;
    this.isDesktopDevice = !('ontouchstart' in window) && (navigator.maxTouchPoints || 0) === 0;
    this.steerMode = this.isDesktopDevice ? 'kb' : 'pad'; // 'pad' | 'wheel' | 'tilt' | 'kb'
    this.tiltEnabled = false;
    this.keysHeld = new Set();
    this.hostState = { state: 'menu', mode: 'multi', carName: 'PORSCHE 911', trackName: 'COASTAL' };
    this.slot = 0;
    this.wakeLock = null;
    this.preferredSlot = null;

    this._bindDom();
    this._bindEvents();
    this._loadPrefs();
  }

  _bindDom() {
    this.screen = document.getElementById('ps5-controller-screen');
    this.joinView = document.getElementById('ps5-join-view');
    this.padView = document.getElementById('ps5-pad-view');

    this.codeInput = document.getElementById('ps5-code-input');
    this.nameInput = document.getElementById('ps5-ctrl-name');
    this.slotBtns = Array.from(document.querySelectorAll('#ps5-pref-slot-btns button'));
    this.btnConnect = document.getElementById('btn-ps5-connect');
    this.btnJoinBack = document.getElementById('btn-ps5-join-back');
    this.joinStatus = document.getElementById('ps5-join-status');

    this.lightbar = document.getElementById('ps5-lightbar');
    this.slotPill = document.getElementById('ps5-pad-slot');
    this.linkBadge = document.getElementById('ps5-pad-link');
    this.steerModeBtns = Array.from(document.querySelectorAll('#ps5-pad-steer-btns button'));
    this.btnAutoGas = document.getElementById('btn-ps5-autogas');
    this.btnFullscreen = document.getElementById('btn-ps5-pad-fs');
    this.btnExit = document.getElementById('btn-ps5-pad-exit');

    // Touchpad views
    this.tpMenu = document.getElementById('ps5-tp-menu');
    this.tpRace = document.getElementById('ps5-tp-race');
    this.tpPause = document.getElementById('ps5-tp-pause');
    this.tpFinish = document.getElementById('ps5-tp-finish');

    this.tpCarName = document.getElementById('ps5-tp-car');
    this.tpCarTitle = document.getElementById('ps5-tp-car-title');
    this.tpCarMeta = document.getElementById('ps5-tp-car-meta');
    this.tpKicker = document.getElementById('ps5-tp-kicker');
    this.carPreviewBox = document.getElementById('ps5-car-preview');
    this.btnSoLights = document.getElementById('ps5-so-lights');
    this.btnSoRev = document.getElementById('ps5-so-rev');
    this.btnSoNeon = document.getElementById('ps5-so-neon');
    this.btnSoPaint = document.getElementById('ps5-so-paint');
    this.btnSoReady = document.getElementById('ps5-so-ready');
    this.readyStatusEl = document.getElementById('ps5-ready-status');
    this.btnSoStage = document.getElementById('ps5-so-stage');
    this.localFlaming = false;
    this._flameTimer = null;
    this.tpTrackName = document.getElementById('ps5-tp-track');
    this.tpModeLabel = document.getElementById('ps5-tp-mode');

    this.tpLeds = Array.from(document.querySelectorAll('#ps5-tp-leds span'));
    this.tpSpeed = document.getElementById('ps5-tp-speed');
    this.tpUnit = document.getElementById('ps5-tp-unit');
    this.tpGear = document.getElementById('ps5-tp-gear');
    this.tpPos = document.getElementById('ps5-tp-pos');
    this.tpLap = document.getElementById('ps5-tp-lap');
    this.tpTurbo = document.getElementById('ps5-tp-turbo');
    this.tpHp = document.getElementById('ps5-tp-hp');
    this.tpDnfBanner = document.getElementById('ps5-tp-dnf-banner');

    // Finish leaderboard & post-race show-off controls
    this.finRankEl = document.getElementById('ps5-fin-rank');
    this.finSubEl = document.getElementById('ps5-fin-sub');
    this.finLeaderboardEl = document.getElementById('ps5-finish-leaderboard');
    this.btnFinRev = document.getElementById('ps5-fin-rev');
    this.btnFinLights = document.getElementById('ps5-fin-lights');
    this.btnFinNeon = document.getElementById('ps5-fin-neon');
    this.btnFinCam = document.getElementById('ps5-fin-cam');
    this.btnFinBoard = document.getElementById('ps5-fin-board');

    // Steering zones
    this.zonePad = document.getElementById('ps5-steer-pad');
    this.btnLeft = document.getElementById('ps5-btn-left');
    this.btnRight = document.getElementById('ps5-btn-right');
    this.zoneWheel = document.getElementById('ps5-steer-wheel');
    this.wheelThumb = document.getElementById('ps5-wheel-thumb');
    this.zoneTilt = document.getElementById('ps5-steer-tilt');
    this.tiltIcon = document.getElementById('ps5-tilt-icon');
    this.zoneKb = document.getElementById('ps5-steer-kb');
    this.kbBar = document.getElementById('ps5-kb-bar');
    this.btnGas = document.getElementById('ps5-btn-gas');
    this.btnBrake = document.getElementById('ps5-btn-brake');
    this.btnDrift = document.getElementById('ps5-btn-drift');
    this.btnTurbo = document.getElementById('ps5-btn-turbo');
    this.btnRear = document.getElementById('ps5-tp-rear');
    this.kbItems = Array.from(document.querySelectorAll('#ps5-steer-kb [data-kb-key]'));

    this.btnShiftDown = document.getElementById('ps5-btn-shift-down');
    this.btnShiftUp = document.getElementById('ps5-btn-shift-up');
  }

  _loadPrefs() {
    try {
      const savedName = localStorage.getItem(NAME_STORAGE_KEY);
      if (savedName && this.nameInput) this.nameInput.value = savedName;
      const savedSteer = localStorage.getItem(STEER_STORAGE_KEY);
      if (savedSteer === 'pad' || savedSteer === 'wheel' || savedSteer === 'tilt' || savedSteer === 'kb') {
        this.steerMode = savedSteer;
      } else if (this.isDesktopDevice) {
        this.steerMode = 'kb';
      }
    } catch {}
    this._syncSteerModeUI();
  }

  open({ code = '', autoConnect = false } = {}) {
    if (this.screen) this.screen.classList.remove('hidden');
    if (this.joinView) this.joinView.classList.remove('hidden');
    if (this.padView) this.padView.classList.add('hidden');
    if (code && this.codeInput) {
      this.codeInput.value = normalizeRoomCode(code);
    }
    this._setJoinStatus(autoConnect ? 'Connecting to console...' : 'Enter the 4-digit Room Code shown on Host screen.');
    if (autoConnect && code) {
      setTimeout(() => this._connect(), 80);
    }
  }

  close() {
    this._releaseWakeLock();
    this._zeroInputs();
    this.tiltEnabled = false;
    this.link.disconnect();
    if (this.screen) this.screen.classList.add('hidden');
    if (this.onExit) this.onExit();
  }

  _setJoinStatus(text, isErr = false) {
    if (!this.joinStatus) return;
    this.joinStatus.textContent = text;
    this.joinStatus.classList.toggle('err', !!isErr);
  }

  async _connect() {
    const code = normalizeRoomCode(this.codeInput?.value);
    const name = (this.nameInput?.value || 'DRIVER').trim().toUpperCase().slice(0, 14) || 'DRIVER';
    if (!code || code.length < 4) {
      this._setJoinStatus('Please enter a valid 4-digit Room Code.', true);
      return;
    }
    try { localStorage.setItem(NAME_STORAGE_KEY, name); } catch {}
    if (this.btnConnect) this.btnConnect.disabled = true;
    this._setJoinStatus(`Connecting to Room ${code}...`);

    try {
      await this.link.connect(code, { name, preferredSlot: this.preferredSlot });
    } catch (err) {
      if (this.btnConnect) this.btnConnect.disabled = false;
      this._setJoinStatus(err?.message || 'Connection failed. Check Room Code.', true);
    }
  }

  _bindEvents() {
    // Link callbacks
    this.link.onWelcome = (info) => {
      if (this.btnConnect) this.btnConnect.disabled = false;
      this.slot = info.slot;
      this._enterPadMode(info);
    };
    this.link.onTransportChange = (transport, rtt) => {
      if (!this.linkBadge) return;
      const modeLbl = transport === 'p2p' ? 'P2P' : (transport === 'reconnecting' ? 'RECONN' : 'RELAY');
      this.linkBadge.textContent = rtt ? `${this.link.code} · ${modeLbl} · ${rtt}ms` : `${this.link.code} · ${modeLbl}`;
      this.linkBadge.classList.toggle('p2p', transport === 'p2p');
    };
    this.link.onState = (s) => {
      if (!s) return;
      this.hostState = { ...this.hostState, ...s };
      this._updateTouchpadView();
    };
    this.link.onTelemetry = (tel) => this._applyTelemetry(tel);
    this.link.onHaptic = (type) => this._playHaptic(type);
    this.link.onDisconnect = (reason) => {
      this._releaseWakeLock();
      this._zeroInputs();
      this.tiltEnabled = false;
      this.hostState.state = 'menu';
      if (this.btnConnect) this.btnConnect.disabled = false;
      if (this.padView) {
        this.padView.classList.remove('lobby-mode', 'finish-mode', 'kb-mode');
        this.padView.classList.add('hidden');
      }
      this.tpDnfBanner?.classList.add('hidden');
      if (this.joinView) this.joinView.classList.remove('hidden');
      this._setJoinStatus(reason || 'Disconnected from Host.', true);
    };

    // Join view buttons
    this.codeInput?.addEventListener('input', () => {
      this.codeInput.value = normalizeRoomCode(this.codeInput.value);
    });
    this.codeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._connect();
    });
    this.slotBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.slot;
        this.preferredSlot = val === 'auto' ? null : Number(val);
        this.slotBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    this.btnConnect?.addEventListener('click', () => this._connect());
    this.btnJoinBack?.addEventListener('click', () => this.close());

    // Pad topbar buttons
    this.slotPill?.addEventListener('click', () => this.link.sendAction('swapSlot'));
    this.btnExit?.addEventListener('click', () => this.close());
    this.btnAutoGas?.addEventListener('click', () => {
      this.autoGas = !this.autoGas;
      this.btnAutoGas.classList.toggle('active', this.autoGas);
      this.btnAutoGas.textContent = this.autoGas ? 'GAS: AUTO' : 'GAS: MANUAL';
      this._pushInput();
    });
    this.btnFullscreen?.addEventListener('click', () => this._requestImmersiveFullscreen());

    this.steerModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.steer;
        if (mode === 'tilt' && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
          DeviceOrientationEvent.requestPermission().catch(() => {});
        }
        this.steerMode = mode;
        try { localStorage.setItem(STEER_STORAGE_KEY, mode); } catch {}
        this.state.steer = 0;
        this._syncSteerModeUI();
        this._pushInput();
      });
    });

    // Touchpad Menu / Pause / Finish actions
    const bindActionBtn = (id, act) => {
      document.getElementById(id)?.addEventListener('click', () => {
        this._vibrate(14);
        this.link.sendAction(act);
      });
    };
    bindActionBtn('ps5-tp-car-prev', 'carPrev');
    bindActionBtn('ps5-tp-car-next', 'carNext');
    bindActionBtn('ps5-tp-track-prev', 'trackPrev');
    bindActionBtn('ps5-tp-track-next', 'trackNext');
    bindActionBtn('ps5-tp-mode-toggle', 'modeToggle');
    bindActionBtn('ps5-so-lights', 'lights');
    bindActionBtn('ps5-so-neon', 'neon');
    bindActionBtn('ps5-so-paint', 'paint');
    bindActionBtn('ps5-so-ready', 'ready');
    bindActionBtn('ps5-so-stage', 'showoff');
    this.btnSoRev?.addEventListener('click', () => {
      this._vibrate([35, 20, 55, 20, 35]);
      this.link.sendAction('rev');
      this.localFlaming = true;
      this._renderCarPreview();
      clearTimeout(this._flameTimer);
      this._flameTimer = setTimeout(() => {
        this.localFlaming = false;
        this._renderCarPreview();
      }, 950);
    });
    bindActionBtn('ps5-tp-resume', 'pause');
    bindActionBtn('ps5-tp-restart', 'start');
    bindActionBtn('ps5-tp-pause-menu', 'menu');
    bindActionBtn('ps5-tp-race-again', 'start');
    bindActionBtn('ps5-tp-finish-menu', 'menu');
    bindActionBtn('ps5-fin-lights', 'lights');
    bindActionBtn('ps5-fin-neon', 'neon');
    bindActionBtn('ps5-fin-cam', 'cam');
    bindActionBtn('ps5-fin-board', 'toggleBoard');
    this.btnFinRev?.addEventListener('click', () => {
      this._vibrate([35, 20, 55, 20, 35]);
      this.link.sendAction('rev');
    });
    bindActionBtn('ps5-tp-cam', 'cam');
    bindActionBtn('ps5-tp-options', 'pause');

    // Look Back hold button (L1)
    this._bindHold('ps5-tp-rear', (down) => {
      this.state.lookBack = down;
      this._pushInput();
    });

    // Shift paddles
    this.btnShiftDown?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this._vibrate(10);
      this.link.sendAction('shiftDown');
    });
    this.btnShiftUp?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this._vibrate(10);
      this.link.sendAction('shiftUp');
    });

    // Right hand triggers & face buttons (independent multi-touch Sets)
    this._bindHold('ps5-btn-gas', (down) => { this.state.throttle = down ? 1 : 0; this._pushInput(); });
    this._bindHold('ps5-btn-brake', (down) => { this.state.brake = down ? 1 : 0; this._pushInput(); });
    this._bindHold('ps5-btn-drift', (down) => { this.state.handbrake = down; this._pushInput(); }, true);
    this._bindHold('ps5-btn-turbo', (down) => { this.state.turbo = down; this._pushInput(); }, true);

    // Left hand steering: PAD (thumb-slide left/right)
    if (this.zonePad) {
      let pid = null;
      const updateFromX = (x) => {
        const rect = this.zonePad.getBoundingClientRect();
        const isLeft = x < rect.left + rect.width * 0.5;
        this.state.steer = isLeft ? 1 : -1;
        this.btnLeft?.classList.toggle('pressed', isLeft);
        this.btnRight?.classList.toggle('pressed', !isLeft);
        this._pushInput();
      };
      const release = () => {
        pid = null;
        this.state.steer = 0;
        this.btnLeft?.classList.remove('pressed');
        this.btnRight?.classList.remove('pressed');
        this._pushInput();
      };
      this.zonePad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pid = e.pointerId;
        this.zonePad.setPointerCapture?.(e.pointerId);
        updateFromX(e.clientX);
      });
      this.zonePad.addEventListener('pointermove', (e) => {
        if (e.pointerId === pid) { e.preventDefault(); updateFromX(e.clientX); }
      });
      this.zonePad.addEventListener('pointerup', (e) => { if (e.pointerId === pid) release(); });
      this.zonePad.addEventListener('pointercancel', (e) => { if (e.pointerId === pid) release(); });
    }

    // Left hand steering: WHEEL (proportional analog slider)
    if (this.zoneWheel) {
      let pid = null;
      const updateFromX = (x) => {
        const rect = this.zoneWheel.getBoundingClientRect();
        const norm = Math.max(-1, Math.min(1, (x - rect.left - rect.width * 0.5) / Math.max(1, rect.width * 0.5 - 26)));
        this.state.steer = -norm; // left = +1, right = -1
        if (this.wheelThumb) this.wheelThumb.style.left = `${50 + norm * 40}%`;
        this._pushInput();
      };
      const release = () => {
        pid = null;
        this.state.steer = 0;
        if (this.wheelThumb) this.wheelThumb.style.left = '50%';
        this._pushInput();
      };
      this.zoneWheel.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pid = e.pointerId;
        this.zoneWheel.setPointerCapture?.(e.pointerId);
        updateFromX(e.clientX);
      });
      this.zoneWheel.addEventListener('pointermove', (e) => {
        if (e.pointerId === pid) { e.preventDefault(); updateFromX(e.clientX); }
      });
      this.zoneWheel.addEventListener('pointerup', (e) => { if (e.pointerId === pid) release(); });
      this.zoneWheel.addEventListener('pointercancel', (e) => { if (e.pointerId === pid) release(); });
    }

    // Tilt / gyroscope steering
    window.addEventListener('deviceorientation', (e) => {
      if (!this.tiltEnabled || !this.link.active) return;
      const isLandscape = window.innerWidth > window.innerHeight;
      const raw = isLandscape ? (e.beta || 0) : (e.gamma || 0);
      const dz = 2.5;
      let val = 0;
      if (Math.abs(raw) > dz) {
        val = (raw - Math.sign(raw) * dz) / 24;
      }
      const steer = Math.max(-1, Math.min(1, -val));
      this.state.steer = steer;
      if (this.tiltIcon) {
        this.tiltIcon.style.transform = `rotate(${(-steer * 48).toFixed(1)}deg)`;
      }
      this._pushInput();
    });

    // Dead-man safety on tab switch / blur + Wake Lock re-acquire
    window.addEventListener('keydown', (e) => this._onKeyDown(e));
    window.addEventListener('keyup', (e) => this._onKeyUp(e));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._zeroInputs();
      } else if (this.link.active && this.link.assignedSlot !== null) {
        this._acquireWakeLock();
      }
    });
    window.addEventListener('blur', () => this._zeroInputs());
  }

  _bindHold(id, onChange, haptic = false) {
    const el = document.getElementById(id);
    if (!el) return;
    const ids = new Set();
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (ids.size === 0) {
        if (haptic) this._vibrate(14);
        ids.add(e.pointerId);
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('pressed');
        onChange(true);
      } else {
        ids.add(e.pointerId);
      }
    });
    const end = (e) => {
      if (!ids.has(e.pointerId)) return;
      ids.delete(e.pointerId);
      if (ids.size === 0) {
        el.classList.remove('pressed');
        onChange(false);
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') end(e); });
  }

  _enterPadMode(info) {
    if (this.joinView) this.joinView.classList.add('hidden');
    if (this.padView) this.padView.classList.remove('hidden');

    const idx = Math.max(0, Math.min(3, Number(info.slot) || 0));
    if (this.slotPill) {
      this.slotPill.textContent = `P${idx + 1}`;
      this.slotPill.classList.remove('p1', 'p2', 'p3', 'p4');
      this.slotPill.classList.add(`p${idx + 1}`);
    }
    if (this.padView) {
      this.padView.classList.remove('slot-p1', 'slot-p2', 'slot-p3', 'slot-p4');
      this.padView.classList.add(`slot-p${idx + 1}`);
    }
    if (info.state) this.hostState = { ...this.hostState, ...info.state };
    this._syncSteerModeUI();
    this._updateTouchpadView();
    this._acquireWakeLock();
    this._vibrate([25, 40, 25]);
  }

  _syncSteerModeUI() {
    this.steerModeBtns.forEach((b) => b.classList.toggle('active', b.dataset.steer === this.steerMode));
    this.zonePad?.classList.toggle('hidden', this.steerMode !== 'pad');
    this.zoneWheel?.classList.toggle('hidden', this.steerMode !== 'wheel');
    this.zoneTilt?.classList.toggle('hidden', this.steerMode !== 'tilt');
    this.zoneKb?.classList.toggle('hidden', this.steerMode !== 'kb');
    this.padView?.classList.toggle('kb-mode', this.steerMode === 'kb');
    this.tiltEnabled = this.steerMode === 'tilt';
  }

  _isKbControllerActive() {
    if (!this.padView || this.padView.classList.contains('hidden') || !this.link.active) return false;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
    return true;
  }

  _pulseKbBadge(keyName, ms = 180) {
    const el = this.kbItems.find((n) => n.dataset.kbKey === keyName);
    if (!el) return;
    el.classList.add('active');
    clearTimeout(el._kbT);
    el._kbT = setTimeout(() => el.classList.remove('active'), ms);
  }

  _onKeyDown(e) {
    if (!this._isKbControllerActive()) return;
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    const st = this.hostState.state || 'menu';
    const isLobby = st === 'menu' || st === 'showoff';
    const isRace = st === 'racing' || st === 'countdown';

    // One-shot actions (ignore key repeat; preventDefault on Enter/Space prevents double-click on focused button!)
    if (!e.repeat) {
      if (isLobby) {
        if (code === 'KeyF') {
          this.btnSoRev?.click();
          this._pulseKbBadge('rev', 350);
          return;
        }
        if (code === 'KeyL') {
          this.link.sendAction('lights');
          this._pulseKbBadge('lights');
          return;
        }
        if (code === 'KeyN') {
          this.link.sendAction('neon');
          this._pulseKbBadge('neon');
          return;
        }
        if (code === 'KeyG') {
          this.link.sendAction('paint');
          this._pulseKbBadge('paint');
          return;
        }
        if (code === 'KeyA' || code === 'ArrowLeft') {
          this.link.sendAction('carPrev');
          this._pulseKbBadge('left');
          return;
        }
        if (code === 'KeyD' || code === 'ArrowRight') {
          this.link.sendAction('carNext');
          this._pulseKbBadge('right');
          return;
        }
        if (code === 'BracketLeft') {
          this.link.sendAction('trackPrev');
          return;
        }
        if (code === 'BracketRight') {
          this.link.sendAction('trackNext');
          return;
        }
        if (code === 'KeyC') {
          this.link.sendAction('cam');
          this._pulseKbBadge('cam');
          return;
        }
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          this.link.sendAction('ready');
          this._pulseKbBadge('ready', 260);
          return;
        }
      } else if (st === 'paused') {
        if (code === 'Enter' || code === 'Escape' || code === 'KeyP') {
          e.preventDefault();
          this.link.sendAction('pause');
          return;
        }
      } else if (st === 'finished') {
        if (code === 'Enter') {
          e.preventDefault();
          this.link.sendAction('start');
          return;
        }
        if (code === 'KeyF') {
          this.btnFinRev?.click();
          return;
        }
        if (code === 'KeyL') {
          this.link.sendAction('lights');
          return;
        }
        if (code === 'KeyN') {
          this.link.sendAction('neon');
          return;
        }
        if (code === 'KeyC') {
          this.link.sendAction('cam');
          return;
        }
        if (code === 'KeyB') {
          this.link.sendAction('toggleBoard');
          return;
        }
        if (code === 'Escape') {
          this.link.sendAction('menu');
          return;
        }
      } else if (isRace) {
        if (code === 'KeyC') {
          this.link.sendAction('cam');
          this._pulseKbBadge('cam');
          return;
        }
        if (code === 'KeyQ' || code === 'KeyZ') {
          this.link.sendAction('shiftDown');
          return;
        }
        if (code === 'KeyX' || code === 'KeyR') {
          this.link.sendAction('shiftUp');
          return;
        }
        if (code === 'Escape' || code === 'KeyP') {
          this.link.sendAction('pause');
          return;
        }
      }
    }

    if (isRace) {
      if (!this.keysHeld.has(code)) {
        this.keysHeld.add(code);
        this._syncKeyboardDrivingState();
      }
    }
  }

  _onKeyUp(e) {
    if (!this.keysHeld.has(e.code)) return;
    this.keysHeld.delete(e.code);
    if (this._isKbControllerActive()) {
      this._syncKeyboardDrivingState();
    }
  }

  _syncKeyboardDrivingState() {
    const h = this.keysHeld;
    const gas = h.has('KeyW') || h.has('ArrowUp');
    const brake = h.has('KeyS') || h.has('ArrowDown');
    const left = h.has('KeyA') || h.has('ArrowLeft');
    const right = h.has('KeyD') || h.has('ArrowRight');
    const drift = h.has('Space');
    const turbo = h.has('ShiftLeft') || h.has('ShiftRight') || h.has('KeyE');
    const lookBack = h.has('KeyV');

    this.state.throttle = gas ? 1 : 0;
    this.state.brake = brake ? 1 : 0;
    this.state.steer = (left ? 1 : 0) + (right ? -1 : 0);
    this.state.handbrake = drift;
    this.state.turbo = turbo;
    this.state.lookBack = lookBack;

    this.btnGas?.classList.toggle('pressed', gas);
    this.btnBrake?.classList.toggle('pressed', brake);
    this.btnLeft?.classList.toggle('pressed', left);
    this.btnRight?.classList.toggle('pressed', right);
    this.btnDrift?.classList.toggle('pressed', drift);
    this.btnTurbo?.classList.toggle('pressed', turbo);
    this.btnRear?.classList.toggle('pressed', lookBack);

    const activeMap = { gas, brake, left, right, drift, turbo, cam: lookBack };
    for (const el of this.kbItems) {
      const k = el.dataset.kbKey;
      if (k in activeMap) el.classList.toggle('active', activeMap[k]);
    }
    this._pushInput();
  }

  _renderCarPreview() {
    if (!this.carPreviewBox) return;
    const slotCars = Array.isArray(this.hostState.slotCars) ? this.hostState.slotCars : [];
    const sc = slotCars[this.slot] || null;
    const carId = sc?.id || 'f40';
    const paintHex = sc?.paintHex || '#c2161b';
    const underglowHex = sc?.underglowHex || null;
    const lightsOn = !!sc?.lightsOn;
    const ready = !!sc?.ready;

    this.carPreviewBox.innerHTML = renderCarPreviewSvg({
      carId,
      paintHex,
      underglowHex,
      lightsOn,
      flaming: this.localFlaming,
    });

    if (this.tpCarTitle) {
      this.tpCarTitle.textContent = sc ? `${sc.brand} ${sc.modelTitle}`.toUpperCase() : (this.hostState.carName || 'CAR');
    }
    if (this.tpCarMeta) {
      this.tpCarMeta.textContent = sc
        ? `${sc.hp} · ${sc.topSpeedKmh} KM/H · ${sc.zeroToHundred} · ${sc.paintName}`
        : 'LIVE SHOWROOM PREVIEW';
    }
    this.btnSoLights?.classList.toggle('active', lightsOn);
    this.btnSoNeon?.classList.toggle('active', !!underglowHex);
    this.btnSoReady?.classList.toggle('active', ready);
    if (this.btnSoReady) this.btnSoReady.textContent = ready ? '✓ READY! (TAP TO UNREADY)' : 'TAP WHEN READY';
    if (this.readyStatusEl) {
      const rs = this.hostState.readySummary;
      if (rs) {
        if (rs.allReady) {
          this.readyStatusEl.textContent = `ALL ${rs.readyCount}/${rs.requiredCount} READY · WAITING FOR HOST TO START`;
          this.readyStatusEl.classList.add('all-ready');
        } else {
          this.readyStatusEl.textContent = `${rs.readyCount}/${rs.requiredCount} READY · ${rs.connectedCount}/${rs.requiredCount} JOINED`;
          this.readyStatusEl.classList.remove('all-ready');
        }
      }
    }
  }

  _updateTouchpadView() {
    const st = this.hostState.state || 'menu';
    if (this._lastTouchpadState !== st) {
      this._lastTouchpadState = st;
      this.keysHeld.clear();
      this._zeroInputs();
    }
    const isLobby = st === 'menu' || st === 'showoff';
    const isFinish = st === 'finished';
    this.padView?.classList.toggle('lobby-mode', isLobby);
    this.padView?.classList.toggle('finish-mode', isFinish);
    this.tpMenu?.classList.toggle('hidden', !isLobby);
    this.tpRace?.classList.toggle('hidden', st !== 'racing' && st !== 'countdown');
    this.tpPause?.classList.toggle('hidden', st !== 'paused');
    this.tpFinish?.classList.toggle('hidden', !isFinish);
    if (st !== 'racing' && st !== 'countdown') {
      this.tpDnfBanner?.classList.add('hidden');
    }
    if (this.tpKicker) {
      this.tpKicker.textContent = st === 'showoff' ? '🔥 SHOW-OFF STAGE LIVE' : 'SHOW-OFF & GARAGE';
    }
    if (this.btnSoStage) {
      this.btnSoStage.textContent = st === 'showoff' ? 'EXIT STAGE' : 'STAGE';
      this.btnSoStage.classList.toggle('active', st === 'showoff');
    }

    const slotCars = Array.isArray(this.hostState.slotCars) ? this.hostState.slotCars : [];
    const sc = slotCars[this.slot];
    const slotCar = sc
      ? sc.modelTitle.toUpperCase()
      : (Array.isArray(this.hostState.cars) && this.hostState.cars[this.slot]
          ? this.hostState.cars[this.slot]
          : (this.hostState.carName || 'CAR'));
    if (this.tpCarName) this.tpCarName.textContent = slotCar;
    if (this.tpTrackName) this.tpTrackName.textContent = this.hostState.trackName || 'TRACK';
    if (this.tpModeLabel) {
      const pCount = Number(this.hostState.players) || (this.hostState.mode === 'single' ? 1 : 2);
      this.tpModeLabel.textContent = pCount === 1 ? '1P vs AI' : `${pCount}P SPLIT`;
    }
    if (isLobby) this._renderCarPreview();
    if (isFinish) this._renderFinishView();
  }

  _escapeText(s) {
    return String(s || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  _renderFinishView() {
    const results = Array.isArray(this.hostState.raceResults) ? this.hostState.raceResults : [];
    const myRes = results.find((r) => r.isHuman && r.slot === this.slot) || results[0] || null;
    const slotCars = Array.isArray(this.hostState.slotCars) ? this.hostState.slotCars : [];
    const sc = slotCars[this.slot] || null;

    if (this.finRankEl) {
      if (myRes?.dnf) {
        this.finRankEl.textContent = 'DNF';
        this.finRankEl.className = 'ps5-fin-rank dnf';
      } else if (myRes) {
        this.finRankEl.textContent = `${myRes.rankLabel} PLACE`;
        this.finRankEl.className = `ps5-fin-rank${myRes.place === 1 ? ' win' : ''}`;
      } else {
        this.finRankEl.textContent = 'FINISHED';
        this.finRankEl.className = 'ps5-fin-rank';
      }
    }
    if (this.finSubEl) {
      if (myRes?.dnf) {
        this.finSubEl.textContent = `TIME EXPIRED · ${myRes.lapProgress || ''}`.trim();
      } else if (myRes) {
        this.finSubEl.textContent = myRes.place === 1
          ? `CHAMPION · ${myRes.timeStr}`
          : `${myRes.timeStr} · ${myRes.gapStr}`;
      } else {
        this.finSubEl.textContent = 'SHOW-OFF ON HOST SCREEN';
      }
    }
    if (this.finLeaderboardEl) {
      if (!results.length) {
        this.finLeaderboardEl.innerHTML = `<div class="ps5-fin-empty">Waiting for leaderboard...</div>`;
      } else {
        this.finLeaderboardEl.innerHTML = results.map((r) => {
          const isMe = r.isHuman && r.slot === this.slot;
          const timeTxt = r.dnf ? 'DNF' : r.timeStr;
          return (
            `<div class="ps5-fin-row${isMe ? ' me' : ''}${r.place === 1 && !r.dnf ? ' first' : ''}${r.dnf ? ' dnf' : ''}">` +
            `<span class="pfr-pos">${this._escapeText(r.rankLabel)}</span>` +
            `<span class="pfr-name">${this._escapeText(r.name)}<small>${this._escapeText(r.car)}${r.isHuman ? '' : ' · AI'}</small></span>` +
            `<span class="pfr-time">${this._escapeText(timeTxt)}</span>` +
            `</div>`
          );
        }).join('');
      }
    }
    this.btnFinLights?.classList.toggle('active', !!sc?.lightsOn);
    this.btnFinNeon?.classList.toggle('active', !!sc?.underglowHex);
    if (this.btnFinBoard) {
      const stageOnly = !!this.hostState.postRaceStageOnly;
      this.btnFinBoard.textContent = stageOnly ? '🏆 BOARD' : '🔥 STAGE';
      this.btnFinBoard.classList.toggle('active', stageOnly);
    }
  }

  _applyTelemetry(tel) {
    if (!tel) return;
    if (tel.state && tel.state !== this.hostState.state) {
      this.hostState.state = tel.state;
      this._updateTouchpadView();
    }
    if (this.tpSpeed) this.tpSpeed.textContent = String(tel.spd ?? 0);
    if (this.tpUnit) this.tpUnit.textContent = tel.unit || 'KM/H';
    if (this.tpGear) this.tpGear.textContent = String(tel.gear ?? 1);
    if (this.tpPos) this.tpPos.textContent = tel.pos || '1ST';
    if (this.tpLap) this.tpLap.textContent = `${tel.lap ?? 1}/${tel.totalLaps ?? 3}`;
    if (this.tpTurbo) this.tpTurbo.style.width = `${Math.round((tel.turbo ?? 0) * 100)}%`;
    if (this.tpHp) this.tpHp.style.width = `${Math.round((tel.hp ?? 1) * 100)}%`;

    const rpm = Math.max(0, Math.min(1, Number(tel.rpm) || 0));
    const thresholds = [0.55, 0.66, 0.76, 0.85, 0.92];
    const cls = ['on-g', 'on-g', 'on-a', 'on-a', 'on-r'];
    this.tpLeds.forEach((led, i) => { led.className = rpm >= thresholds[i] ? cls[i] : ''; });

    if (this.lightbar) {
      this.lightbar.classList.toggle('turbo', !!tel.turboOn);
      this.lightbar.classList.toggle('redline', rpm > 0.89);
    }

    const showShift = !!tel.manual;
    this.btnShiftDown?.classList.toggle('hidden', !showShift);
    this.btnShiftUp?.classList.toggle('hidden', !showShift);

    if (this.tpDnfBanner) {
      const hasDnfLeft = tel.dnfLeft !== null && tel.dnfLeft !== undefined;
      if (tel.dnf) {
        this.tpDnfBanner.textContent = 'DNF · TIME EXPIRED';
        this.tpDnfBanner.className = 'ps5-tp-dnf-banner dnf';
      } else if (tel.fin) {
        const waitTxt = hasDnfLeft ? ` · WAITING ${tel.dnfLeft}s` : '';
        this.tpDnfBanner.textContent = `✓ FINISHED · ${tel.pos || ''}${tel.finTime ? ' · ' + tel.finTime : ''}${waitTxt}`;
        this.tpDnfBanner.className = 'ps5-tp-dnf-banner fin';
      } else if (hasDnfLeft) {
        this.tpDnfBanner.textContent = `⏱ ${tel.dnfLeft}s TO FINISH OR DNF!`;
        this.tpDnfBanner.className = 'ps5-tp-dnf-banner warn';
      } else {
        this.tpDnfBanner.classList.add('hidden');
      }
    }
  }

  _pushInput() {
    const effThrottle = (this.autoGas && this.state.brake < 0.1) ? 1 : this.state.throttle;
    this.link.sendInput({
      throttle: effThrottle,
      brake: this.state.brake,
      steer: this.state.steer,
      handbrake: this.state.handbrake,
      turbo: this.state.turbo,
      lookBack: this.state.lookBack,
    });
  }

  _zeroInputs() {
    this.keysHeld.clear();
    this.state.throttle = 0;
    this.state.brake = 0;
    this.state.steer = 0;
    this.state.handbrake = false;
    this.state.turbo = false;
    this.state.lookBack = false;
    this.btnLeft?.classList.remove('pressed');
    this.btnRight?.classList.remove('pressed');
    if (this.wheelThumb) this.wheelThumb.style.left = '50%';
    document.querySelectorAll('#ps5-pad-view .pressed').forEach((el) => el.classList.remove('pressed'));
    this.link.sendInput({ throttle: 0, brake: 0, steer: 0, handbrake: false, turbo: false, lookBack: false });
  }

  _playHaptic(type) {
    if (this.lightbar && type === 'crash') {
      this.lightbar.classList.add('crash');
      setTimeout(() => this.lightbar?.classList.remove('crash'), 260);
    }
    const patterns = {
      crash: [55, 25, 45],
      turbo: [22, 18, 22],
      boost: [30, 15, 35],
      beep: [18],
      go: [45, 25, 65],
      repair: [15, 20, 15],
      finish: [40, 30, 40, 30, 90],
    };
    this._vibrate(patterns[type] || 14);
  }

  _vibrate(pattern) {
    try { navigator.vibrate?.(pattern); } catch {}
  }

  async _acquireWakeLock() {
    if (!navigator.wakeLock?.request) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {}
  }

  _releaseWakeLock() {
    if (this.wakeLock) {
      try { this.wakeLock.release(); } catch {}
      this.wakeLock = null;
    }
  }

  async _requestImmersiveFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        await screen.orientation?.lock?.('landscape').catch(() => {});
      } else {
        await document.exitFullscreen?.();
      }
    } catch {}
  }
}
