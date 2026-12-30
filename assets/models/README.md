# Licensed 3D Vehicle Models (`.glb` / `.gltf`)

Place properly licensed high-detail 3D vehicle models in this folder using these exact filenames:

| Car | Expected File |
| --- | --- |
| **Porsche 911 (992 Carrera S)** | `assets/models/porsche_911_992.glb` |
| **Nissan GT-R R35 (2024)** | `assets/models/nissan_gtr_r35.glb` |
| **Lamborghini Aventador (LP 780-4)** | `assets/models/lamborghini_aventador.glb` |
| **Ferrari F40 (1989)** | `assets/models/ferrari_f40.glb` |

### Automatic Normalization
`src/modelLoader.js` automatically handles:
- Uniform scaling to real-world racing length (~`4.55m`).
- Ground alignment (`Box3` minimum Y placed squarely at `y = 0`).
- Enabling shadows and dynamic `CubeCamera` environment reflections on all PBR meshes.
- Sharing the exact same loaded mesh across both the **Showroom Preview** and **In-Game Race Cars**.

**Current Status:** All 4 `.glb` files above are **missing** from the project. Until licensed `.glb` assets are placed here, the game falls back to clearly flagged temporary placeholder meshes.
