import * as THREE from 'three';
import { buildCarModel } from './car.js';
import { loadVehicleGLB } from './modelLoader.js';

/**
 * Interactive 3D showroom turntable preview for a single player's selected car.
 * - Slowly auto-rotates to show silhouette & details
 * - Drag to orbit horizontally/vertically, scroll wheel to zoom in/out
 * - Automatically pauses rendering when hidden (zero cost during active racing!)
 */
export class CarPreview {
  constructor(canvas, textures, envMap = null) {
    this.canvas = canvas;
    this.textures = textures;
    this.envMap = envMap;
    this.active = true;
    this.currentSpecId = null;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.2, 60);
    this.yaw = 0.65;
    this.pitch = 0.26;
    this.dist = 6.2;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.idleTimer = 0;

    // Clean crisp 3-point studio lighting
    const hemi = new THREE.HemisphereLight(0xdcebff, 0x3b404c, 1.35);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
    key.position.set(5, 7, 6);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x6ec6ff, 1.15);
    rim.position.set(-6, 4, -5);
    this.scene.add(rim);

    // Subtle dark glossy turntable disc
    const baseGeo = new THREE.CylinderGeometry(2.65, 2.8, 0.12, 48);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x181e28,
      roughness: 0.28,
      metalness: 0.65,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.06;
    this.scene.add(base);

    const ringGeo = new THREE.TorusGeometry(2.65, 0.025, 8, 64);
    ringGeo.rotateX(Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.75 });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.position.y = 0.01;
    this.scene.add(ring);

    this.carModel = null;
    this._bindEvents();
    this.resize();
  }

  _bindEvents() {
    const c = this.canvas;
    c.style.cursor = 'grab';
    c.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.idleTimer = 3.0;
      c.setPointerCapture(e.pointerId);
      c.style.cursor = 'grabbing';
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw -= dx * 0.012;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.008, 0.08, 0.95);
      this.idleTimer = 3.0;
    });
    const endDrag = () => {
      this.dragging = false;
      c.style.cursor = 'grab';
    };
    c.addEventListener('pointerup', endDrag);
    c.addEventListener('pointercancel', endDrag);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.dist = THREE.MathUtils.clamp(this.dist + e.deltaY * 0.004, 4.1, 9.2);
    }, { passive: false });
  }

  setAccentColor(hex) {
    this.ringMat.color.set(hex);
  }

  setCar(spec) {
    if (this.currentSpecId === spec.id && this.carModel) return;
    this.currentSpecId = spec.id;
    if (this.carModel) {
      this.scene.remove(this.carModel.root);
      this.carModel = null;
    }

    // Show our detailed 3D vehicle immediately so the preview is always alive,
    // and auto-swap seamlessly if a licensed GLB file exists in assets/models/
    this.carModel = buildCarModel(spec, this.textures, { csm: null });
    this.carModel.root.position.set(0, 0, 0);
    if (this.envMap) this.carModel.setDynamicEnvMap(this.envMap);
    this.scene.add(this.carModel.root);

    const requestId = spec.id;
    if (spec.modelUrl) {
      loadVehicleGLB(spec.modelUrl, { envMap: this.envMap }).then((glbRoot) => {
        if (!glbRoot || this.currentSpecId !== requestId) return;
        if (this.carModel) this.scene.remove(this.carModel.root);
        this.carModel = { root: glbRoot, isGLB: true };
        this.scene.add(glbRoot);
      });
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(72, Math.floor(rect.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  update(dt) {
    if (!this.active || !this.carModel) return;
    this.resize();
    if (!this.dragging) {
      if (this.idleTimer > 0) this.idleTimer -= dt;
      else this.yaw += dt * 0.42;
    }

    const cx = Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist;
    const cy = Math.sin(this.pitch) * this.dist + 0.65;
    const cz = Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(0, 0.58, 0);

    this.renderer.render(this.scene, this.camera);
  }
}
