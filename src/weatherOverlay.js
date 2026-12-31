// Per-viewport 2D windshield weather overlay (Rain droplets + Wipers, Snow + Frost, Wind streaks/leaves, Fog, Sunny glare)
// Clipped independently inside each player's split-screen viewport; never covers menus or HUD.

export class WeatherOverlay {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'weather-overlay-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    Object.assign(this.canvas.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      pointerEvents: 'none',
      zIndex: '12', // above WebGL canvas, below HUD panels
    });
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.mode = 'sunny';
    this.wiperAngle = 0;
    this.wiperDir = 1;
    this.active = false;

    // Seed droplets, snowflakes & wind particles per player (up to 4 slots)
    this.drops = [0, 1, 2, 3].map(() =>
      Array.from({ length: 42 }, () => ({
        x: Math.random(),
        y: Math.random(),
        len: 10 + Math.random() * 18,
        speed: 0.45 + Math.random() * 0.55,
        r: 1.5 + Math.random() * 2.4,
        life: Math.random(),
      }))
    );
    this.flakes = [0, 1, 2, 3].map(() =>
      Array.from({ length: 48 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 1.2 + Math.random() * 2.8,
        speed: 0.14 + Math.random() * 0.22,
        drift: (Math.random() - 0.5) * 0.16,
        phase: Math.random() * Math.PI * 2,
      }))
    );
    this.leaves = [0, 1, 2, 3].map(() =>
      Array.from({ length: 28 }, () => ({
        x: Math.random(),
        y: Math.random(),
        len: 18 + Math.random() * 34,
        speed: 0.42 + Math.random() * 0.68,
        vy: 0.06 + Math.random() * 0.14,
        size: 3.5 + Math.random() * 5.0,
        spin: Math.random() * Math.PI * 2,
        spinSpeed: (Math.random() - 0.5) * 4.5,
        color: ['#a8753e', '#855327', '#6a4323', '#bd8d4b', '#7b4f2d'][Math.floor(Math.random() * 5)],
        isLeaf: Math.random() < 0.58,
      }))
    );
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(this.w * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setMode(mode) {
    this.mode = mode || 'sunny';
  }

  setActive(active) {
    this.active = !!active;
    if (!this.active && this.ctx) {
      this.ctx.clearRect(0, 0, this.w, this.h);
    }
  }

  /**
   * @param {number} dt
   * @param {Array<{x:number,y:number,w:number,h:number,speed:number}>} viewports
   */
  update(dt, viewports) {
    const ctx = this.ctx;
    if (!ctx || !this.active) return;
    ctx.clearRect(0, 0, this.w, this.h);
    if (!viewports || !viewports.length) return;

    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    if (this.mode === 'rain') {
      this.wiperAngle += safeDt * 2.5 * this.wiperDir;
      if (this.wiperAngle > 1.0) { this.wiperAngle = 1.0; this.wiperDir = -1; }
      if (this.wiperAngle < 0.0) { this.wiperAngle = 0.0; this.wiperDir = 1; }
    }

    for (let i = 0; i < viewports.length; i++) {
      const vp = viewports[i];
      if (!vp || vp.w < 10 || vp.h < 10) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.x, vp.y, vp.w, vp.h);
      ctx.clip();

      if (this.mode === 'rain') {
        this._drawRain(ctx, vp, this.drops[i % 4], safeDt, vp.speed || 0);
      } else if (this.mode === 'snow') {
        this._drawSnow(ctx, vp, this.flakes[i % 4], safeDt);
      } else if (this.mode === 'wind') {
        this._drawWind(ctx, vp, this.leaves[i % 4], safeDt);
      } else if (this.mode === 'fog') {
        this._drawFog(ctx, vp);
      } else if (this.mode === 'sunny') {
        this._drawSunny(ctx, vp);
      }

      ctx.restore();
    }
  }

  _drawRain(ctx, vp, drops, dt, speed) {
    const spdFactor = 1.0 + Math.min(2.2, Math.abs(speed) / 38);
    ctx.strokeStyle = 'rgba(215, 232, 255, 0.32)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';

    for (const d of drops) {
      d.y += dt * d.speed * spdFactor * 0.9;
      d.x += dt * 0.08 * spdFactor;
      if (d.y > 1.08 || d.x > 1.08) {
        d.x = Math.random();
        d.y = -0.05;
      }
      const px = vp.x + d.x * vp.w;
      const py = vp.y + d.y * vp.h;
      const trailLen = d.len * (0.75 + spdFactor * 0.45);

      ctx.beginPath();
      ctx.moveTo(px - 1.6 * spdFactor, py - trailLen);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
  }

  _drawSnow(ctx, vp, flakes, dt) {
    // Light frosty corner vignette (center road stays 100% clear)
    const grad = ctx.createRadialGradient(
      vp.x + vp.w * 0.5, vp.y + vp.h * 0.5, Math.min(vp.w, vp.h) * 0.36,
      vp.x + vp.w * 0.5, vp.y + vp.h * 0.5, Math.max(vp.w, vp.h) * 0.72
    );
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(225,240,255,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(vp.x, vp.y, vp.w, vp.h);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    for (const f of flakes) {
      f.phase += dt * 1.8;
      f.y += dt * f.speed;
      f.x += dt * (f.drift + Math.sin(f.phase) * 0.04);
      if (f.y > 1.05) { f.y = -0.04; f.x = Math.random(); }
      if (f.x < -0.04) f.x = 1.04;
      if (f.x > 1.04) f.x = -0.04;
      ctx.beginPath();
      ctx.arc(vp.x + f.x * vp.w, vp.y + f.y * vp.h, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawWind(ctx, vp, particles, dt) {
    for (const p of particles) {
      p.x += dt * p.speed;
      p.y += dt * (p.vy || p.speed * 0.14);
      p.spin = (p.spin || 0) + dt * (p.spinSpeed || 2.0);
      if (p.x > 1.1) { p.x = -0.1; p.y = Math.random(); }
      if (p.y > 1.1) { p.y = -0.05; p.x = Math.random() * 0.8; }
      const px = vp.x + p.x * vp.w;
      const py = vp.y + p.y * vp.h;
      if (p.isLeaf) {
        ctx.fillStyle = p.color || 'rgba(180, 130, 62, 0.65)';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        const sz = p.size || 5;
        ctx.ellipse(px, py, sz, sz * 0.45, p.spin, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      } else {
        ctx.strokeStyle = 'rgba(225, 232, 222, 0.18)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + p.len, py + p.len * 0.14);
        ctx.stroke();
      }
    }
  }

  _drawFog(ctx, vp) {
    const grad = ctx.createLinearGradient(vp.x, vp.y, vp.x, vp.y + vp.h * 0.58);
    grad.addColorStop(0, 'rgba(210, 220, 230, 0.28)');
    grad.addColorStop(1, 'rgba(210, 220, 230, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(vp.x, vp.y, vp.w, vp.h * 0.58);
  }

  _drawSunny(ctx, vp) {
    const sx = vp.x + vp.w * 0.78;
    const sy = vp.y + vp.h * 0.16;
    const r = Math.min(vp.w, vp.h) * 0.34;
    const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, r);
    grad.addColorStop(0, 'rgba(255, 246, 210, 0.24)');
    grad.addColorStop(0.4, 'rgba(255, 224, 150, 0.08)');
    grad.addColorStop(1, 'rgba(255, 224, 150, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
  }
}
