// Papa 3D: personajes (stickman de "Hypercasual Customizable Stickman") y modelos del bosque (Quaternius, CC0).
// Un solo char.glb con todas las piezas de ropa; cada jugador es un clon con solo sus piezas visibles.
import * as THREE from './vendor/three.module.min.js'
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js'
import { MeshoptDecoder } from './vendor/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from './vendor/utils/SkeletonUtils.js'
import { COLORS, PARTS, meshesOf, parseOutfit } from '../../../shared/outfit.ts'

const ALL_PARTS = new Set(['Stickman', ...Object.values(PARTS).flat(), ...extraParts()])
function extraParts() {
  // piezas que existen en el modelo pero no se ofrecen: igual hay que esconderlas
  const out = ['Hat_35', 'Glasses_07', 'Glasses_08', 'Glasses_12', 'Custom_06']
  return out
}

let loader
const getLoader = () => (loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder))
let charP, forestP

/** Carga (una vez) el personaje base y precalcula lo que se reutiliza. */
export function loadChar(base = '/potato/') {
  charP ??= getLoader().loadAsync(base + 'char.glb').then((g) => {
    const clips = Object.fromEntries(g.animations.map((a) => [a.name, a]))
    let propsMat
    g.scene.traverse((o) => {
      if (!o.isMesh) return
      const m = o.material
      m.metalness = 0
      m.roughness = 0.75
      if (m.name === 'Props') propsMat = m
      if (m.map) { m.map.magFilter = THREE.NearestFilter; m.map.minFilter = THREE.NearestFilter; m.map.generateMipmaps = false }
    })
    const info = { gltf: g, clips, propsMat, mats: new Map(), hold: findHoldPose(g, clips) }
    return info
  })
  return charP
}

/** Carga (una vez) los modelos del bosque; devuelve un mapa nombre -> objeto para clonar. */
export function loadForest(base = '/potato/') {
  forestP ??= getLoader().loadAsync(base + 'forest.glb').then((g) => {
    const byName = new Map()
    for (const child of g.scene.children) byName.set(child.name, child)
    return byName
  })
  return forestP
}

// Texturas de color: el modelo usa una tira de 4 tonos (columna gris para ojos/detalles + 4 tonos del color).
const toneCache = new Map()
function toneTexture(hex) {
  if (toneCache.has(hex)) return toneCache.get(hex)
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 4
  const g = cv.getContext('2d'), c = new THREE.Color(hex), white = new THREE.Color(1, 1, 1)
  const grays = ['#ececec', '#b3b3b3', '#4d4d4d', '#1b1b1b']
  const shades = [c.clone().lerp(white, 0.5), c.clone().lerp(white, 0.22), c.clone(), c.clone().multiplyScalar(0.7)]
  for (let i = 0; i < 4; i++) {
    g.fillStyle = grays[i]; g.fillRect(0, i, 1, 1)
    g.fillStyle = '#' + shades[i].getHexString(); g.fillRect(1, i, 3, 1)
  }
  const t = new THREE.CanvasTexture(cv)
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false
  toneCache.set(hex, t)
  return t
}

/**
 * Pose para sostener la papa: el cuadro de "Cheers" donde las dos manos están más arriba y más juntas.
 * Se calcula con el propio modelo (no a ojo), así sirve aunque cambie la animación.
 */
function findHoldPose(g, clips) {
  const clip = clips.Cheers
  if (!clip) return { clip: 'Idle', t: 0 }
  const tmp = cloneSkinned(g.scene)
  const mixer = new THREE.AnimationMixer(tmp)
  const a = mixer.clipAction(clip); a.play()
  const hl = findBone(tmp, /^hand_?l$/i), hr = findBone(tmp, /^hand_?r$/i)
  const pl = new THREE.Vector3(), pr = new THREE.Vector3()
  let best = { t: 0, score: -Infinity }
  for (let t = 0; t <= clip.duration; t += 1 / 30) {
    mixer.setTime(t); tmp.updateMatrixWorld(true)
    hl.getWorldPosition(pl); hr.getWorldPosition(pr)
    const score = (pl.y + pr.y) / 2 - 0.6 * pl.distanceTo(pr)
    if (score > best.score) best = { t, score }
  }
  return { clip: 'Cheers', t: best.t }
}

function findBone(root, re) {
  let found
  root.traverse((o) => { if (!found && o.isBone && re.test(o.name.replace(/[^a-z_]/gi, ''))) found = o })
  return found
}

/** Un personaje listo para la escena: piezas según el traje, animaciones con fundido y manos para la papa. */
export function makeStickman(info, outfitText) {
  const root = cloneSkinned(info.gltf.scene)
  const parts = new Map()
  const tinted = [] // [mesh, material base: 'Stickman' | 'Tshirt' | 'Pants']
  root.traverse((o) => {
    if (ALL_PARTS.has(o.name)) parts.set(o.name, o)
    if (!o.isMesh) return
    // sombra solo de lo que cambia la silueta: la ropa pegada, cara y accesorios chicos no aportan y cuestan el doble
    o.castShadow = /^(Stickman|Hat_|Custom_)/.test(o.name)
    o.frustumCulled = false
    if (o.material.name === 'Props') o.material = info.propsMat
    else tinted.push([o, o.material])
  })
  // un material por (tela, color) para todos los jugadores, no uno por pieza y jugador
  const painted = (base, hex) => {
    const key = base.name + hex
    let m = info.mats.get(key)
    if (!m) { m = base.clone(); m.map = toneTexture(hex); info.mats.set(key, m) }
    return m
  }
  const handL = findBone(root, /^hand_?l$/i), handR = findBone(root, /^hand_?r$/i), head = findBone(root, /^head_?x$/i)
  const mixer = new THREE.AnimationMixer(root)
  const actions = new Map()
  const action = (name) => {
    if (!actions.has(name) && info.clips[name]) actions.set(name, mixer.clipAction(info.clips[name]))
    return actions.get(name)
  }
  let current = null, currentName = ''
  const me = {
    root, mixer, handL, handR, head,
    outfit: '',
    setOutfit(text) {
      if (text === me.outfit) return
      me.outfit = text
      const o = parseOutfit(text)
      const show = new Set(meshesOf(o))
      for (const [name, obj] of parts) obj.visible = show.has(name)
      for (const [mesh, base] of tinted) mesh.material = painted(base, COLORS[base.name === 'Tshirt' ? o.u : base.name === 'Pants' ? o.q : o.b])
    },
    /** Cambia de animación con fundido. `once`: no repite y se queda en el último cuadro. */
    play(name, { fade = 0.25, once = false, speed = 1, at } = {}) {
      const a = action(name)
      if (!a) return
      if (current === a && !once && at === undefined) return
      a.reset()
      a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity)
      a.clampWhenFinished = once
      a.timeScale = speed
      if (at !== undefined) a.time = at
      a.enabled = true
      if (current && current !== a) a.crossFadeFrom(current, fade, false)
      a.play()
      current = a; currentName = name
    },
    /** Pose congelada para sostener la papa arriba. */
    hold(fade = 0.2) {
      me.play(info.hold.clip, { fade, at: info.hold.t, speed: 0 })
      currentName = 'hold'
    },
    get anim() { return currentName },
    /** Punto entre las dos manos (donde va la papa). */
    handsCenter(v) {
      const a = new THREE.Vector3(), b = new THREE.Vector3()
      handL.getWorldPosition(a); handR.getWorldPosition(b)
      return v.copy(a).add(b).multiplyScalar(0.5)
    },
    update(dt) { mixer.update(dt) },
    dispose() {
      mixer.stopAllAction()
      root.traverse((o) => o.skeleton?.dispose()) // cada clon tiene sus texturas de huesos
    },
  }
  me.setOutfit(outfitText)
  me.play('Idle')
  mixer.update(Math.random() * 2) // que no respiren todos al mismo tiempo
  return me
}
