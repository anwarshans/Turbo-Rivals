import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const prototypeCache = new Map(); // modelUrl -> Promise<THREE.Group | null>
const missingModels = new Set();

/**
 * Loads and caches a licensed GLB/glTF vehicle model from assets/models/.
 * Automatically normalizes scale to ~4.55m length, centers XZ, and plants wheels on y = 0.
 * Returns a fresh clone ready for either the showroom preview or an in-game race car,
 * or null if the model file is not present yet.
 */
export async function loadVehicleGLB(modelUrl, { targetLength = 4.55, envMap = null } = {}) {
  if (!modelUrl) return null;

  if (!prototypeCache.has(modelUrl)) {
    const p = new Promise((resolve) => {
      loader.load(
        modelUrl,
        (gltf) => {
          const root = gltf.scene || gltf.scenes[0];
          if (!root) {
            missingModels.add(modelUrl);
            resolve(null);
            return;
          }

          // Compute bounding box to auto-scale to real-world racing length
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxHoriz = Math.max(size.x, size.z);
          if (maxHoriz > 0.001) {
            const scale = targetLength / maxHoriz;
            root.scale.setScalar(scale);
          }

          // Rotate 90° if model faces X instead of Z
          if (size.x > size.z * 1.15) {
            root.rotation.y = Math.PI / 2;
          }

          // Re-measure after scaling/rotation to center XZ and plant wheels at y = 0
          root.updateMatrixWorld(true);
          const normBox = new THREE.Box3().setFromObject(root);
          const center = new THREE.Vector3();
          normBox.getCenter(center);
          root.position.x -= center.x;
          root.position.z -= center.z;
          root.position.y -= normBox.min.y;

          root.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });

          const wrapper = new THREE.Group();
          wrapper.add(root);
          resolve(wrapper);
        },
        undefined,
        () => {
          missingModels.add(modelUrl);
          resolve(null);
        }
      );
    });
    prototypeCache.set(modelUrl, p);
  }

  const proto = await prototypeCache.get(modelUrl);
  if (!proto) return null;

  const clone = proto.clone(true);
  if (envMap) {
    clone.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if ('envMap' in m) {
            m.envMap = envMap;
            m.needsUpdate = true;
          }
        });
      }
    });
  }
  return clone;
}

export function isModelMissing(modelUrl) {
  return missingModels.has(modelUrl);
}
