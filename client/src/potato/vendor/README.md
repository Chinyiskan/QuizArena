# three.js r170 copiado (sin dependencia en package.json)

- `three.module.min.js`: build oficial de three@0.170.0.
- `loaders/GLTFLoader.js`, `utils/SkeletonUtils.js`, `utils/BufferGeometryUtils.js`, `libs/meshopt_decoder.module.js`: de `three/examples/jsm` de la misma versión. Único cambio: `from 'three'` → `from '../three.module.min.js'`.

Licencia MIT (three.js authors). Si algún día se agrega `three` como dependencia, se borra esta carpeta y se cambian los imports.
