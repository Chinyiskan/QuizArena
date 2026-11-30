// Papa 3D: el claro del bosque (suelo, cielo, luz, árboles, pasto con viento, luciérnagas).
// Modelos: Stylized Nature MegaKit de Quaternius (CC0), optimizados en public/potato/forest.glb.
import * as THREE from './vendor/three.module.min.js'

const GRASS = 0.65 // perilla de altura del pasto: a escala 1 las matas del modelo llegan al hombro de los personajes
const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)]

/** Viento: balancea hojas, pasto y flores según la altura del vértice. Un solo uniforme de tiempo para todo. */
export const wind = { value: 0 }
function addWind(material, strength) {
  if (material.userData.wind) return
  material.userData.wind = true
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec4 wp = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          wp = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float h = max(position.y, 0.0);
        float ph = wp.x * 0.37 + wp.z * 0.21;
        transformed.x += sin(uWind * 1.6 + ph) * ${strength.toFixed(3)} * h * h;
        transformed.z += cos(uWind * 1.1 + ph * 1.3) * ${(strength * 0.6).toFixed(3)} * h * h;
      }`,
    )
  }
  material.customProgramCacheKey = () => 'wind' + strength
}

/** Textura de suelo: claro de tierra clara al centro que pasa a pasto, con manchitas. */
function groundTexture(clearFrac) {
  const S = 2048, cv = document.createElement('canvas'); cv.width = cv.height = S
  const g = cv.getContext('2d')
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  const c = clearFrac
  rg.addColorStop(0, '#dcc994'); rg.addColorStop(c * 0.8, '#d0bb7f'); rg.addColorStop(c * 1.08, '#a9c262')
  rg.addColorStop(c * 1.6, '#82b44b'); rg.addColorStop(0.45, '#5f9a3d'); rg.addColorStop(1, '#3d6f2f')
  g.fillStyle = rg; g.fillRect(0, 0, S, S)
  for (let i = 0; i < 26000; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * S / 2
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r
    g.fillStyle = r < S / 2 * c ? `rgba(120,95,50,${rnd(0.05, 0.14)})` : `rgba(${pick(['40,90,30', '150,200,80', '60,120,40'])},${rnd(0.06, 0.16)})`
    g.beginPath(); g.ellipse(x, y, rnd(2, 6), rnd(1, 3), Math.random() * 3, 0, Math.PI * 2); g.fill()
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

function blobTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64
  const g = cv.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  rg.addColorStop(0, 'rgba(0,0,0,0.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(cv)
}

export function glowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64
  const g = cv.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  rg.addColorStop(0, inner); rg.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.55)')); rg.addColorStop(1, outer)
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Arma el bosque alrededor de un claro de radio `clear`. Devuelve { update(dt, t) }. */
export function buildForest(scene, models, { clear = 7, renderer, lite = false }) {
  const grass = lite ? 0.5 : 1 // en el celular: la mitad del pasto y sin sombras proyectadas
  // cielo: degradado en una esfera grande
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#5fb8ff') }, mid: { value: new THREE.Color('#a8dcff') }, bottom: { value: new THREE.Color('#fff0d2') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.15 ? mix(mid, top, smoothstep(0.15, 0.7, h)) : mix(bottom, mid, smoothstep(-0.05, 0.15, h)); gl_FragColor = vec4(c, 1.0); }',
    }),
  )
  scene.add(sky)
  scene.fog = new THREE.Fog('#cfe8e0', 30, 70)

  // luz cálida de tarde + relleno del cielo
  scene.add(new THREE.HemisphereLight('#cfeaff', '#4d6b2e', 1.25))
  const sun = new THREE.DirectionalLight('#fff0d6', 2.6)
  sun.position.set(9, 16, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)
  renderer.shadowMap.enabled = !lite
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  // suelo
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ map: groundTexture(clear / 60), roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  // materiales: hojas/pasto/flores con viento
  for (const m of models.values()) m.traverse((o) => {
    if (!o.isMesh) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    for (const mat of mats) {
      mat.metalness = 0
      if (/Leaves|Leaf|Pine/i.test(mat.name)) addWind(mat, 0.012)
      if (/Grass|Flowers/i.test(mat.name)) addWind(mat, 0.25)
    }
  })

  const blob = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false })
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  // Nada se dibuja uno por uno: se anotan las posiciones y al final va un InstancedMesh por malla (muchísimas menos llamadas a la GPU).
  const placed = new Map() // 'modelo|sombra' -> matrices
  const blobs = []
  const UP = new THREE.Vector3(0, 1, 0)
  const matrix = (x, y, z, rot, sx, sy = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, rot), new THREE.Vector3(sx, sy, sx))
  const place = (name, x, z, { s = 1, rot = Math.random() * Math.PI * 2, shadow = 0, cast = false } = {}) => {
    if (!models.has(name)) return
    const key = `${name}|${cast ? 1 : ''}`
    if (!placed.has(key)) placed.set(key, [])
    placed.get(key).push(matrix(x, 0, z, rot, s))
    if (shadow) blobs.push(matrix(x, 0.015, z, 0, shadow * s))
  }
  const meshesIn = (root) => { const out = []; root?.traverse((o) => o.isMesh && out.push(o)); return out }
  // El .glb viene comprimido: la geometría llega encogida a -1..1 y su tamaño real está en la transformación del nodo.
  // Se hornea en una copia (en decimales), así árboles, pasto y viento quedan en las medidas del modelo.
  const designed = (mesh) => {
    mesh.updateWorldMatrix(true, false)
    const g = mesh.geometry.clone()
    for (const key of ['position', 'normal', 'tangent']) {
      const a = g.getAttribute(key)
      if (!a) continue
      const out = new Float32Array(a.count * a.itemSize)
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c)
      g.setAttribute(key, new THREE.BufferAttribute(out, a.itemSize))
    }
    g.boundingBox = g.boundingSphere = null
    return g.applyMatrix4(mesh.matrixWorld)
  }
  const instances = (geometry, material, matrices, cast = false) => {
    const inst = new THREE.InstancedMesh(geometry, material, matrices.length)
    matrices.forEach((m, i) => inst.setMatrixAt(i, m))
    inst.castShadow = cast
    scene.add(inst)
  }
  // ¿Tapa la vista? La cámara mira desde +z: delante (z grande, |x| chico) solo cosas bajitas.
  const inFront = (x, z) => z > clear * 0.35 && Math.abs(x) < clear * 1.7

  // árboles: anillos alrededor del claro (más tupidos atrás)
  const trees = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5', 'Pine_1', 'Pine_2', 'Pine_3', 'TwistedTree_1', 'TwistedTree_3']
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rnd(-0.06, 0.06)
    const r = clear + rnd(4, 15) + (i % 3) * 2.5
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (inFront(x, z) || (z > clear && Math.abs(x) < r * 0.55)) continue
    place(pick(trees), x, z, { s: rnd(0.85, 1.35), shadow: 3.2 })
  }
  // arbustos y helechos en el borde del claro
  const bushes = ['Bush_Common', 'Bush_Common_Flowers', 'Fern_1', 'Plant_1', 'Plant_7']
  for (let i = 0; i < 30; i++) {
    const a = rnd(0, Math.PI * 2), r = clear + rnd(1.6, 5)
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (inFront(x, z) && Math.random() < 0.7) continue
    place(pick(bushes), x, z, { s: rnd(0.8, 1.3), shadow: 1.6 })
  }
  // piedras que marcan el borde del claro
  const stones = ['RockPath_Round_Small_1', 'RockPath_Round_Small_2', 'RockPath_Round_Thin', 'Pebble_Round_1', 'Pebble_Round_2', 'Pebble_Square_2']
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rnd(-0.05, 0.05), r = clear + rnd(0.1, 0.6)
    place(pick(stones), Math.cos(a) * r, Math.sin(a) * r, { s: rnd(0.7, 1.2) })
  }
  for (const [name, n, s] of [['Rock_Medium_1', 3, 1.1], ['Rock_Medium_2', 3, 1], ['Rock_Medium_3', 2, 1.2]]) {
    for (let i = 0; i < n; i++) {
      const a = rnd(Math.PI * 1.05, Math.PI * 1.95), r = clear + rnd(2.5, 7)
      place(name, Math.cos(a) * r, Math.sin(a) * r, { s: rnd(0.8, 1.3) * s, shadow: 2, cast: true })
    }
  }
  // flores, hongos y tréboles sueltos
  const smalls = ['Flower_3_Group', 'Flower_4_Group', 'Mushroom_Common', 'Mushroom_Laetiporus', 'Clover_1', 'Grass_Common_Tall']
  const lows = ['Flower_4_Group', 'Mushroom_Common', 'Clover_1']
  for (let i = 0; i < 70; i++) {
    const a = rnd(0, Math.PI * 2), r = clear + rnd(0.6, 9)
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    place(pick(inFront(x, z) ? lows : smalls), x, z, { s: rnd(0.8, 1.4) * (inFront(x, z) ? 0.8 : 1) })
  }
  // pasto: miles de matas en un solo draw call por tipo
  for (const [name, count, rMin, rMax] of [['Grass_Common_Short', 650, clear * 0.55, clear + 14], ['Grass_Wispy_Short', 380, clear * 0.8, clear + 12]]) {
    const [mesh] = meshesIn(models.get(name))
    if (!mesh) continue
    instances(designed(mesh), mesh.material, Array.from({ length: Math.round(count * grass) }, () => {
      const a = rnd(0, Math.PI * 2), r = rMin + Math.pow(Math.random(), 0.7) * (rMax - rMin)
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      // delante de la cámara el pasto va bajito para no tapar a los personajes
      const s = GRASS * rnd(0.7, 1.4) * (r < clear ? 0.6 : 1) * (inFront(x, z) ? 0.45 : 1)
      return matrix(x, 0, z, rnd(0, Math.PI * 2), s, s * rnd(0.8, 1.3))
    }))
  }

  for (const [key, matrices] of placed) {
    const [name, cast] = key.split('|')
    for (const mesh of meshesIn(models.get(name))) instances(designed(mesh), mesh.material, matrices, !!cast)
  }
  instances(blobGeo, blob, blobs)

  // luciérnagas / polen flotando
  const N = 90, pos = new Float32Array(N * 3), seeds = []
  for (let i = 0; i < N; i++) {
    const a = rnd(0, Math.PI * 2), r = rnd(2, clear + 8)
    seeds.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: rnd(0.4, 4), s: rnd(0.2, 0.6), p: rnd(0, 10) })
  }
  const motes = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ size: 0.16, map: glowTexture('rgba(255,240,170,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#fff3b0' }),
  )
  scene.add(motes)

  return {
    sun,
    update(dt, t) {
      wind.value = t
      for (let i = 0; i < N; i++) {
        const s = seeds[i]
        pos[i * 3] = s.x + Math.sin(t * s.s + s.p) * 0.8
        pos[i * 3 + 1] = s.y + Math.sin(t * s.s * 1.7 + s.p) * 0.4
        pos[i * 3 + 2] = s.z + Math.cos(t * s.s * 0.8 + s.p) * 0.8
      }
      motes.geometry.attributes.position.needsUpdate = true
    },
  }
}
