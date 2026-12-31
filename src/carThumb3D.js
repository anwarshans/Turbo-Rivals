import * as THREE from 'three';
import { buildCarModel } from './car.js';

const thumbCache = new Map();
let thumbRenderer = null;
let thumbScene = null;
let thumbCamera = null;
let thumbCanvas = null;

function ensureThumbRenderer() {
  if (thumbRenderer) return true;
  try {
    thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 240;
    thumbCanvas.height = 110;
    thumbRenderer = new THREE.WebGLRenderer({
      canvas: thumbCanvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    thumbRenderer.setSize(240, 110, false);
    thumbRenderer.setPixelRatio(1);
    thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
    thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    thumbRenderer.toneMappingExposure = 1.25;

    thumbScene = new THREE.Scene();

    // Elevated front three-quarter (side + front + top) hero camera angle!
    thumbCamera = new THREE.PerspectiveCamera(32, 240 / 110, 0.2, 40);
    thumbCamera.position.set(4.1, 2.25, 4.35);
    thumbCamera.lookAt(0, 0.56, 0.15);

    const hemi = new THREE.HemisphereLight(0xdcebff, 0x3b404c, 1.55);
    thumbScene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
    key.position.set(5, 8, 6);
    thumbScene.add(key);

    const rim = new THREE.DirectionalLight(0x7cc8ff, 1.25);
    rim.position.set(-6, 5, -4);
    thumbScene.add(rim);

    return true;
  } catch {
    return false;
  }
}

/**
 * Renders a crisp elevated front-three-quarter (side + front + top) 3D thumbnail
 * of the car and caches it as a PNG data URL for instant reuse on desktop & mobile.
 */
export function getCar3DThumbUrl(spec, paintHex, textures) {
  const key = `${spec.id}|${paintHex}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  if (!ensureThumbRenderer()) return null;

  try {
    const paintNum = parseInt(paintHex.replace('#', ''), 16);
    const tintedSpec = { ...spec, paintColor: Number.isFinite(paintNum) ? paintNum : spec.paintColor };
    const model = buildCarModel(tintedSpec, textures, { csm: null });
    model.root.position.set(0, 0, 0);
    thumbScene.add(model.root);

    thumbRenderer.clear();
    thumbRenderer.render(thumbScene, thumbCamera);
    const url = thumbCanvas.toDataURL('image/png');

    thumbScene.remove(model.root);
    thumbCache.set(key, url);
    return url;
  } catch {
    return null;
  }
}
