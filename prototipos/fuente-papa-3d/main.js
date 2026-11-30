// Papa caliente 3D · prototipo para QuizArena
// Todo corre en esta página: tú eliges un robot y juegas contra bots.
import * as THREE from 'three'

// ---------------------------------------------------------------- preguntas (Misión 40)
const QUESTIONS = [
  { q: 'BrowserRouter va en main.jsx, envolviendo a <App />.', opts: ['Verdadero', 'Falso'], ok: 0 },
  { q: '¿Qué prop de <Route> dice qué componente pintar?', opts: ['path', 'element', 'to'], ok: 1 },
  { q: 'Con React Router, cada cambio de página pide otro HTML al servidor.', opts: ['Verdadero', 'Falso'], ok: 1 },
  { q: '¿Cuál cambia de página SIN recargar?', opts: ['<a href>', '<Link>'], ok: 1 },
  { q: 'NavLink le pone la clase active al enlace de la página actual.', opts: ['Verdadero', 'Falso'], ok: 0 },
  { q: '¿Dónde se pinta la página hija dentro de un layout?', opts: ['<Outlet />', '<Route />', '<main />'], ok: 0 },
  { q: '¿Qué path atrapa las direcciones que no existen?', opts: ['"/"', '"*"', '"404"'], ok: 1 },
  { q: 'Si falta BrowserRouter, la pantalla queda en blanco.', opts: ['Verdadero', 'Falso'], ok: 0 },
  { q: 'Navegas con <a href>. El carrito guardado en App…', opts: ['se mantiene', 'se vacía'], ok: 1 },
  { q: '¿De qué paquete se importa Link?', opts: ['react', 'react-router', 'react-dom'], ok: 1 },
]
const Q_TIME = 10 // segundos para responder
const BOT_ACCURACY = 0.72

// ---------------------------------------------------------------- utilidades
const $ = (s) => document.querySelector(s)
const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)]
const shuffle = (xs) => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]] } return xs }
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const tweens = new Set()
function tween(ms, fn) {
  return new Promise((res) => { const t0 = performance.now(); tweens.add({ t0, ms, fn, res }) })
}
const C = { ink: 0x120a24, edge: 0x1a1033, lime: 0xb6ff3b, pink: 0xff4fa3, cyan: 0x36e2ff, sun: 0xffd23f, violet: 0x9b6bff, fire: 0xff6b35, cream: 0xf6efdc }

// ---------------------------------------------------------------- sonido (sintetizado, sin archivos)
let ac, master, muted = false
function audio() {
  if (ac) return
  ac = new (window.AudioContext || window.webkitAudioContext)()
  master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination)
}
function tone(freq, dur, type = 'square', vol = 0.15, slide = 0) {
  if (!ac || muted) return
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime
  o.type = type; o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur)
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(master); o.start(t); o.stop(t + dur)
}
function noise(dur, vol = 0.4, from = 2000, to = 200) {
  if (!ac || muted) return
  const n = ac.sampleRate * dur, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime
  s.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur)
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  s.connect(f).connect(g).connect(master); s.start(t)
}
const sfx = {
  tick: () => tone(880, 0.07, 'square', 0.08),
  pass: () => noise(0.3, 0.18, 600, 3000),
  catch: () => tone(520, 0.08, 'triangle', 0.2, 300),
  ok: () => { tone(660, 0.12, 'triangle', 0.2); setTimeout(() => tone(990, 0.2, 'triangle', 0.2), 90) },
  bad: () => tone(180, 0.35, 'sawtooth', 0.15, -80),
  boom: () => { noise(1.2, 0.9, 3000, 60); tone(90, 0.8, 'sine', 0.6, -60) },
  drop: () => tone(300, 0.25, 'triangle', 0.18, 500),
  select: () => tone(700, 0.08, 'square', 0.1, 200),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.22), i * 130)),
}

// ---------------------------------------------------------------- escena
const canvas = $('#scene')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
const scene = new THREE.Scene()
scene.background = new THREE.Color(C.ink)
scene.fog = new THREE.Fog(C.ink, 14, 30)
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
const CAM_HOME = new THREE.Vector3(0, 11, 12.5)
const camLook = new THREE.Vector3(0, 0.8, 0)
camera.position.copy(CAM_HOME)
let camShake = 0

scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x2a1450, 1.4))
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 10, 6); scene.add(sun)
const rim = new THREE.DirectionalLight(C.pink, 1.2); rim.position.set(-6, 4, -6); scene.add(rim)
const flashLight = new THREE.PointLight(C.fire, 0, 12); scene.add(flashLight)

// material "caricatura": 3 tonos + contorno grueso (casco invertido)
const grad = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1)
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true
const mat = (color, glow = 0) => new THREE.MeshToonMaterial({ color, gradientMap: grad, emissive: glow ? color : 0, emissiveIntensity: glow })
const OUTLINE = new THREE.MeshBasicMaterial({ color: C.edge, side: THREE.BackSide })
function part(parent, geo, m, pos = [0, 0, 0], outline = 1.08) {
  const mesh = new THREE.Mesh(geo, m)
  mesh.position.set(...pos)
  if (outline) { const o = new THREE.Mesh(geo, OUTLINE); o.scale.setScalar(outline); mesh.add(o) }
  parent.add(mesh)
  return mesh
}

// escenario: plataforma circular con borde neón y estrellas
{
  const base = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.6, 48), mat(0x2b1a55))
  base.position.y = -0.3; scene.add(base)
  const top = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48), mat(0x3a2470))
  top.rotation.x = -Math.PI / 2; top.position.y = 0.005; scene.add(top)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.09, 8, 64), mat(C.lime, 1.4))
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; scene.add(ring)
  const inner = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.18, 48), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.5 }))
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.01; scene.add(inner)
  // puntitos de fondo como en QuizArena
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.05, 6), new THREE.MeshBasicMaterial({ color: 0x5b3fa0 }), 120)
  const m4 = new THREE.Matrix4(), rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2)
  for (let i = 0; i < 120; i++) { const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 4.9; m4.makeTranslation(Math.cos(a) * r, 0.012, Math.sin(a) * r).multiply(rot); dots.setMatrixAt(i, m4) }
  scene.add(dots)
  const sg = new THREE.BufferGeometry(), sp = []
  for (let i = 0; i < 500; i++) { const a = rnd(0, Math.PI * 2), r = rnd(12, 26); sp.push(Math.cos(a) * r, rnd(-4, 14), Math.sin(a) * r) }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3))
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.7, fog: false })))
}

// ---------------------------------------------------------------- robots
const DESIGNS = {
  bloky: { name: 'Bloky', desc: 'Cuadrado y terco', color: C.sun, accent: C.cyan },
  orbi: { name: 'Orbi', desc: 'Flota y todo lo ve', color: C.cyan, accent: C.pink },
  tubo: { name: 'Tubo', desc: 'Cerebro a la vista', color: C.lime, accent: C.violet },
  chispa: { name: 'Chispa', desc: 'Pequeña y eléctrica', color: C.pink, accent: C.sun },
}
const ALT_COLORS = [C.violet, C.fire, C.cyan, C.lime, C.sun, C.pink]

function arm(r, side, shoulder, len, color, hand) {
  const pivot = new THREE.Group(); pivot.position.set(side * shoulder[0], shoulder[1], shoulder[2] ?? 0)
  part(pivot, new THREE.CapsuleGeometry(0.08, len, 4, 8), mat(color), [0, -len / 2 - 0.05, 0])
  part(pivot, hand, mat(0xdedede), [0, -len - 0.15, 0])
  r.body.add(pivot)
  return pivot
}

function makeRobot(type, color, accent) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body)
  const r = { root, body, eyes: [], glows: [], type, top: 2.1, handY: 1.0 }
  const main = mat(color), white = mat(C.cream), dark = mat(C.edge), glow = mat(accent, 1.6)
  if (type === 'bloky') {
    for (const s of [-1, 1]) part(body, new THREE.BoxGeometry(0.28, 0.3, 0.8), dark, [s * 0.32, 0.15, 0])
    part(body, new THREE.BoxGeometry(0.9, 0.75, 0.7), main, [0, 0.72, 0])
    r.glows.push(part(body, new THREE.BoxGeometry(0.4, 0.2, 0.05), glow, [0, 0.78, 0.36], 0))
    part(body, new THREE.BoxGeometry(0.82, 0.6, 0.66), white, [0, 1.45, 0])
    part(body, new THREE.BoxGeometry(0.64, 0.28, 0.06), dark, [0, 1.47, 0.33], 0)
    for (const s of [-1, 1]) r.eyes.push(part(body, new THREE.BoxGeometry(0.12, 0.14, 0.04), glow, [s * 0.15, 1.47, 0.37], 0))
    part(body, new THREE.CylinderGeometry(0.03, 0.03, 0.3), dark, [0, 1.9, 0], 0)
    r.glows.push(part(body, new THREE.SphereGeometry(0.09, 12, 8), glow, [0, 2.08, 0], 1.25))
    r.armL = arm(r, -1, [0.55, 1.0], 0.45, color, new THREE.BoxGeometry(0.2, 0.2, 0.2))
    r.armR = arm(r, 1, [0.55, 1.0], 0.45, color, new THREE.BoxGeometry(0.2, 0.2, 0.2))
    r.top = 2.25; r.handY = 1.0
  } else if (type === 'orbi') {
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 32), glow)
    ringM.rotation.x = Math.PI / 2; ringM.position.y = 0.3; body.add(ringM); r.glows.push(ringM); r.hover = ringM
    part(body, new THREE.SphereGeometry(0.62, 28, 20), main, [0, 1.1, 0])
    const eyeW = part(body, new THREE.SphereGeometry(0.3, 20, 14), white, [0, 1.2, 0.5], 1.1); eyeW.scale.z = 0.5
    const iris = part(body, new THREE.SphereGeometry(0.15, 16, 10), glow, [0, 1.2, 0.64], 0); iris.scale.z = 0.4
    r.eyes.push(eyeW)
    for (const s of [-1, 1]) { const ear = part(body, new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16), white, [s * 0.62, 1.15, 0]); ear.rotation.z = Math.PI / 2 }
    part(body, new THREE.ConeGeometry(0.12, 0.3, 10), mat(accent), [0, 1.82, 0])
    r.armL = arm(r, -1, [0.6, 0.95], 0.35, C.cream, new THREE.SphereGeometry(0.12, 12, 8))
    r.armR = arm(r, 1, [0.6, 0.95], 0.35, C.cream, new THREE.SphereGeometry(0.12, 12, 8))
    r.top = 2.1; r.handY = 0.95; r.floaty = true
  } else if (type === 'tubo') {
    for (const s of [-1, 1]) {
      part(body, new THREE.CylinderGeometry(0.07, 0.07, 0.45), dark, [s * 0.2, 0.3, 0])
      part(body, new THREE.BoxGeometry(0.24, 0.1, 0.34), mat(accent), [s * 0.2, 0.05, 0.05])
    }
    part(body, new THREE.CylinderGeometry(0.42, 0.42, 0.9, 24), main, [0, 0.95, 0])
    const band = part(body, new THREE.TorusGeometry(0.43, 0.04, 6, 32), glow, [0, 0.62, 0], 0); band.rotation.x = Math.PI / 2; r.glows.push(band)
    part(body, new THREE.BoxGeometry(0.46, 0.28, 0.06), dark, [0, 1.08, 0.4], 0)
    for (const s of [-1, 1]) r.eyes.push(part(body, new THREE.SphereGeometry(0.06, 10, 8), glow, [s * 0.11, 1.08, 0.44], 0))
    const brain = part(body, new THREE.SphereGeometry(0.24, 16, 12), mat(C.pink, 0.5), [0, 1.5, 0]); brain.scale.y = 0.8
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshToonMaterial({ color: C.cyan, gradientMap: grad, transparent: true, opacity: 0.35 }))
    dome.position.y = 1.4; body.add(dome)
    r.armL = arm(r, -1, [0.5, 1.2], 0.5, C.cream, new THREE.ConeGeometry(0.1, 0.22, 4))
    r.armR = arm(r, 1, [0.5, 1.2], 0.5, C.cream, new THREE.ConeGeometry(0.1, 0.22, 4))
    r.top = 2.0; r.handY = 1.1
  } else {
    part(body, new THREE.SphereGeometry(0.26, 16, 12), dark, [0, 0.26, 0])
    part(body, new THREE.CapsuleGeometry(0.34, 0.25, 6, 16), main, [0, 0.8, 0])
    part(body, new THREE.SphereGeometry(0.55, 28, 20), white, [0, 1.55, 0])
    const face = part(body, new THREE.SphereGeometry(0.42, 24, 16), dark, [0, 1.53, 0.2], 0); face.scale.z = 0.75
    for (const s of [-1, 1]) {
      const e = part(body, new THREE.SphereGeometry(0.1, 12, 10), glow, [s * 0.16, 1.58, 0.52], 0); e.scale.set(0.8, 1.2, 0.5); r.eyes.push(e)
      part(body, new THREE.SphereGeometry(0.06, 10, 8), mat(C.pink, 0.8), [s * 0.3, 1.42, 0.45], 0)
      const ant = new THREE.Group(); ant.position.set(s * 0.25, 1.95, 0); ant.rotation.z = -s * 0.35; body.add(ant)
      part(ant, new THREE.CylinderGeometry(0.03, 0.03, 0.4), dark, [0, 0.2, 0], 0)
      r.glows.push(part(ant, new THREE.SphereGeometry(0.08, 10, 8), glow, [0, 0.42, 0], 1.25))
    }
    r.armL = arm(r, -1, [0.4, 0.95], 0.3, color, new THREE.SphereGeometry(0.1, 10, 8))
    r.armR = arm(r, 1, [0.4, 0.95], 0.3, color, new THREE.SphereGeometry(0.1, 10, 8))
    r.top = 2.55; r.handY = 0.95
  }
  // sombra redonda barata (sin shadow maps)
  r.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }))
  r.shadow.rotation.x = -Math.PI / 2
  r.hand = new THREE.Object3D(); r.hand.position.set(0, r.handY + 0.15, 0.72); body.add(r.hand)
  r.phase = rnd(0, 10); r.raise = 0; r.blink = rnd(1, 4); r.dance = 0
  return r
}

function addRobot(r) { scene.add(r.root); scene.add(r.shadow) }
function removeRobot(r) { scene.remove(r.root); scene.remove(r.shadow) }

function animateRobot(r, t, dt) {
  const speed = r.dance ? 10 : 2.4
  r.body.position.y = (r.floaty ? 0.25 : 0) + Math.abs(Math.sin(t * speed + r.phase)) * (r.dance ? 0.35 : 0.05) + (r.floaty ? Math.sin(t * 2 + r.phase) * 0.08 : 0)
  r.body.rotation.z = Math.sin(t * speed * 0.5 + r.phase) * (r.dance ? 0.15 : 0.03)
  const idle = Math.sin(t * 2 + r.phase) * 0.08
  r.armL.rotation.x = -r.raise * 1.25 + idle + (r.dance ? Math.sin(t * 10) * 1.2 - 1.5 : 0)
  r.armR.rotation.x = -r.raise * 1.25 - idle + (r.dance ? Math.cos(t * 10) * 1.2 - 1.5 : 0)
  r.armL.rotation.z = -r.raise * 0.35; r.armR.rotation.z = r.raise * 0.35
  r.blink -= dt
  const closed = r.blink < 0.12 && r.blink > 0
  for (const e of r.eyes) e.scale.y = closed ? 0.1 : e.userData.sy ?? (e.userData.sy = e.scale.y)
  if (r.blink < 0) r.blink = rnd(2, 5)
  for (const g of r.glows) g.material.emissiveIntensity = 1.3 + Math.sin(t * 4 + r.phase) * 0.4
  if (r.hover) r.hover.scale.setScalar(1 + Math.sin(t * 6) * 0.06)
  r.shadow.position.set(r.root.position.x, 0.02, r.root.position.z)
  r.shadow.visible = r.root.visible && r.root.position.y < 1
}

// ---------------------------------------------------------------- papa
const potato = new THREE.Group()
const potatoMat = mat(0xc98a45)
const potatoBody = part(potato, new THREE.SphereGeometry(0.32, 20, 14), potatoMat, [0, 0, 0], 1.1)
potatoBody.scale.set(1.25, 0.9, 0.95)
potato.scale.setScalar(1.3)
for (let i = 0; i < 6; i++) {
  const a = rnd(0, Math.PI * 2), b = rnd(-0.8, 0.8)
  const spot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x7a4b1f))
  spot.position.set(Math.cos(a) * 0.36 * Math.cos(b), Math.sin(b) * 0.27, Math.sin(a) * 0.29 * Math.cos(b)); potato.add(spot)
}
part(potato, new THREE.CylinderGeometry(0.03, 0.03, 0.22), mat(C.edge), [0.05, 0.36, 0], 0).rotation.z = -0.3
const spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: C.sun }))
spark.position.set(0.1, 0.48, 0); potato.add(spark)
const sparkHalo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: C.fire, transparent: true, opacity: 0.45, depthWrite: false }))
spark.add(sparkHalo)
potato.visible = false; scene.add(potato)
const potatoState = { holder: null, flying: false, heat: 0 }
const holderRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 32), new THREE.MeshBasicMaterial({ color: C.fire, transparent: true, opacity: 0.8, depthWrite: false }))
holderRing.rotation.x = -Math.PI / 2; holderRing.visible = false; scene.add(holderRing)
const COLD = new THREE.Color(0xc98a45), HOT = new THREE.Color(0xff2d1a)

function updatePotato(t) {
  const h = potatoState.heat
  potatoMat.color.copy(COLD).lerp(HOT, h)
  potatoMat.emissive.copy(HOT); potatoMat.emissiveIntensity = h * 0.6 * (0.7 + 0.3 * Math.sin(t * (6 + h * 20)))
  sparkHalo.scale.setScalar(1 + Math.sin(t * 30) * 0.3)
  if (!potatoState.flying && potatoState.holder) {
    potatoState.holder.robot.hand.getWorldPosition(potato.position)
    const shake = 0.02 + h * h * 0.08
    potato.position.x += rnd(-shake, shake); potato.position.y += rnd(-shake, shake)
    potato.rotation.y += 0.02
  }
  const hr = potatoState.holder?.robot
  holderRing.visible = !!hr && potato.visible && !potatoState.flying
  if (hr) { holderRing.position.set(hr.root.position.x, 0.03, hr.root.position.z); holderRing.scale.setScalar(1 + Math.sin(t * 8) * 0.08) }
}

// ---------------------------------------------------------------- partículas (explosión y confeti)
const bursts = []
function burst({ at, n = 160, colors = [C.fire, C.sun, C.pink, 0xffffff], speed = 7, up = 4, life = 1.3, size = 0.28, gravity = 9 }) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = []
  const c = new THREE.Color()
  for (let i = 0; i < n; i++) {
    pos.set([at.x, at.y, at.z], i * 3)
    const th = rnd(0, Math.PI * 2), ph = Math.acos(rnd(-1, 1)), s = rnd(0.3, 1) * speed
    vel.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * s, Math.abs(Math.cos(ph)) * s * 0.6 + rnd(0, up), Math.sin(ph) * Math.sin(th) * s))
    c.set(pick(colors)); col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const m = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false })
  const pts = new THREE.Points(g, m); scene.add(pts)
  bursts.push({ pts, vel, age: 0, life, gravity })
}
function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.age += dt
    const p = b.pts.geometry.attributes.position
    for (let k = 0; k < b.vel.length; k++) {
      b.vel[k].y -= b.gravity * dt
      p.array[k * 3] += b.vel[k].x * dt; p.array[k * 3 + 1] += b.vel[k].y * dt; p.array[k * 3 + 2] += b.vel[k].z * dt
      if (p.array[k * 3 + 1] < 0.02 && b.gravity > 2) { p.array[k * 3 + 1] = 0.02; b.vel[k].multiplyScalar(0.5); b.vel[k].y *= -0.3 }
    }
    p.needsUpdate = true
    b.pts.material.opacity = Math.max(0, 1 - b.age / b.life)
    if (b.age > b.life) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bursts.splice(i, 1) }
  }
}
const shock = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: C.sun, transparent: true, side: THREE.DoubleSide, depthWrite: false }))
shock.rotation.x = -Math.PI / 2; shock.visible = false; scene.add(shock)

// ---------------------------------------------------------------- etiquetas HTML sobre cada robot
const labelsEl = $('#labels')
function makeLabel(p) {
  const el = document.createElement('div')
  el.className = 'tag' + (p.you ? ' you' : '')
  el.innerHTML = `<b>${p.name}</b>${p.you ? '<i>TÚ</i>' : ''}`
  labelsEl.appendChild(el); p.label = el
}
const v3 = new THREE.Vector3()
function toScreen(obj, yOff) {
  v3.copy(obj.position); v3.y += yOff; v3.project(camera)
  return { x: (v3.x * 0.5 + 0.5) * innerWidth, y: (-v3.y * 0.5 + 0.5) * innerHeight }
}

// ---------------------------------------------------------------- bucle
const clock = new THREE.Clock()
let showcase = [], players = []
function resize() {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.fov = camera.aspect < 0.8 ? 62 : 42 // celular vertical: más campo de visión
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize); resize()

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime
  const now = performance.now()
  for (const tw of tweens) { const k = Math.min(1, (now - tw.t0) / tw.ms); tw.fn(k); if (k >= 1) { tweens.delete(tw); tw.res() } }
  for (const r of showcase) animateRobot(r, t, dt)
  for (const p of players) { if (p.robot.root.visible) animateRobot(p.robot, t, dt) }
  updatePotato(t); updateBursts(dt)
  // cámara con balanceo leve + sacudida
  camShake *= 0.9
  camera.position.x = camBase.x + Math.sin(t * 0.25) * 0.6 + rnd(-camShake, camShake)
  camera.position.y = camBase.y + rnd(-camShake, camShake)
  camera.position.z = camBase.z + Math.cos(t * 0.2) * 0.3
  camera.lookAt(camLook)
  for (const p of players) {
    if (!p.label) continue
    const s = toScreen(p.robot.root, p.robot.top + 0.35)
    p.label.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`
    p.label.classList.toggle('holder', potatoState.holder === p && potato.visible)
  }
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
const camBase = new THREE.Vector3(0, 4.2, 9.5)
camLook.set(0, 1.3, 0)
requestAnimationFrame(frame)
document.addEventListener('visibilitychange', () => clock.getDelta())

// ---------------------------------------------------------------- lobby
let chosen = 'bloky'
function buildShowcase() {
  const keys = Object.keys(DESIGNS)
  keys.forEach((k, i) => {
    const d = DESIGNS[k], r = makeRobot(k, d.color, d.accent)
    r.root.position.set((i - 1.5) * 2.2, 0, 1.2)
    r.root.lookAt(r.root.position.x * 0.3, 0, 12)
    r.key = k; addRobot(r); showcase.push(r)
  })
  const cards = $('#cards')
  keys.forEach((k) => {
    const d = DESIGNS[k], b = document.createElement('button')
    b.className = 'pick'; b.dataset.k = k
    b.style.setProperty('--c', '#' + d.color.toString(16).padStart(6, '0'))
    b.innerHTML = `<b>${d.name}</b><span>${d.desc}</span>`
    b.onclick = () => selectDesign(k)
    cards.appendChild(b)
  })
  selectDesign('bloky', true)
}
function selectDesign(k, quiet) {
  chosen = k
  if (!quiet) { audio(); sfx.select() }
  document.querySelectorAll('.pick').forEach((b) => b.classList.toggle('on', b.dataset.k === k))
  for (const r of showcase) {
    r.dance = r.key === k ? 1 : 0
    const s = r.key === k ? 1.15 : 0.9
    tween(250, (e) => r.root.scale.setScalar(r.root.scale.x + (s - r.root.scale.x) * e))
  }
}
let count = 6
document.querySelectorAll('.count button').forEach((b) => {
  b.onclick = () => { count = +b.dataset.n; audio(); sfx.select(); document.querySelectorAll('.count button').forEach((x) => x.classList.toggle('on', x === b)) }
})
$('#mute').onclick = () => { muted = !muted; $('#mute').textContent = muted ? 'Sonido: no' : 'Sonido: sí' }
buildShowcase()

// ---------------------------------------------------------------- juego
const BOT_NAMES = shuffle(['Byte', 'Kuma-2', 'Gizmo', 'Tuerca', 'Volt', 'Nano', 'Píxel', 'Chip', 'Diodo', 'Ram'])
const RADIUS = 3.6
let human = null // resolver de la decisión humana en curso
const hud = $('#hud'), banner = $('#banner'), qbox = $('#question'), dirs = $('#dirs')

function say(text, cls = '', ms = 1800) {
  banner.className = 'banner show ' + cls; banner.innerHTML = text
  return sleep(ms).then(() => banner.classList.remove('show'))
}
const alive = () => players.filter((p) => p.alive)
function setHud(qi) {
  hud.innerHTML = `<span>${qi === null ? 'Sin preguntas' : `Pregunta ${Math.min(qi + 1, QUESTIONS.length)}/${QUESTIONS.length}`}</span><span>En pie: ${alive().length}</span>`
}

function seat(list, ms = 0) {
  const n = list.length
  const jobs = list.map((p, i) => {
    const a = Math.PI / 2 + (i + 0.5) * (Math.PI * 2) / n
    const from = p.robot.root.position.clone(), to = new THREE.Vector3(Math.cos(a) * RADIUS, 0, Math.sin(a) * RADIUS)
    p.angle = a
    if (!ms) { p.robot.root.position.copy(to); p.robot.root.lookAt(0, 0, 0); return null }
    return tween(ms, (k) => { p.robot.root.position.lerpVectors(from, to, ease(k)); p.robot.root.lookAt(0, 0, 0) })
  })
  return Promise.all(jobs)
}
function neighbors(p) {
  const list = alive().sort((a, b) => a.angle - b.angle), i = list.indexOf(p), n = list.length
  const A = list[(i + 1) % n], B = list[(i - 1 + n) % n]
  // izquierda/derecha según cómo se ve en pantalla
  return toScreen(A.robot.root, 1).x < toScreen(B.robot.root, 1).x ? { left: A, right: B } : { left: B, right: A }
}

async function dropPotato(p) {
  potatoState.holder = null; potatoState.flying = true; potatoState.heat = 0; potato.visible = true
  const to = new THREE.Vector3(); p.robot.raise = 1
  sfx.drop()
  await tween(700, (k) => { p.robot.hand.getWorldPosition(to); potato.position.set(to.x, to.y + (1 - ease(k)) * 8, to.z); potato.rotation.x = k * 8 })
  potatoState.flying = false; potatoState.holder = p; sfx.catch()
}

async function pass(from, to) {
  potatoState.flying = true; potatoState.holder = to
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  from.robot.hand.getWorldPosition(a)
  sfx.pass()
  from.robot.raise = 0.3
  await tween(520, (k) => {
    to.robot.hand.getWorldPosition(b)
    potato.position.lerpVectors(a, b, k); potato.position.y += Math.sin(k * Math.PI) * 1.6
    potato.rotation.z = k * 10
  })
  from.robot.raise = 0; to.robot.raise = 1
  potatoState.flying = false; sfx.catch()
}

async function explode(p) {
  const r = p.robot, at = new THREE.Vector3()
  r.hand.getWorldPosition(at)
  potato.visible = false; potatoState.holder = null; potatoState.heat = 0
  sfx.boom(); camShake = 0.45
  $('#flash').classList.remove('go'); void $('#flash').offsetWidth; $('#flash').classList.add('go')
  flashLight.position.copy(at); flashLight.intensity = 60
  tween(600, (k) => (flashLight.intensity = 60 * (1 - k)))
  burst({ at }); burst({ at, n: 60, colors: [0x444444, 0x777777], speed: 3, up: 3, life: 1.6, size: 0.5, gravity: -1 })
  shock.visible = true; shock.position.set(at.x, 0.05, at.z)
  tween(500, (k) => { shock.scale.setScalar(1 + k * 5); shock.material.opacity = 1 - k }).then(() => (shock.visible = false))
  p.alive = false; p.label.classList.add('out')
  // sale volando hacia afuera dando vueltas
  const out = r.root.position.clone().setY(0).normalize(), from = r.root.position.clone()
  r.raise = 1
  await tween(1300, (k) => {
    r.root.position.set(from.x + out.x * k * 9, Math.sin(k * Math.PI * 0.9) * 5, from.z + out.z * k * 9)
    r.root.rotation.x += 0.25; r.root.rotation.z += 0.18
    r.root.scale.setScalar(1 - k * 0.6)
  })
  r.root.visible = false; r.shadow.visible = false
  await seat(alive(), 700)
}

// pregunta: todos la ven, solo responde quien tiene la papa
async function ask(p, q, qi) {
  setHud(qi)
  const you = p.you
  qbox.innerHTML = `
    <div class="who"><span class="dot"></span>${you ? '¡Tienes la papa! Responde' : `Responde <b>${p.name}</b>`}</div>
    <h2>${escapeHtml(q.q)}</h2>
    <div class="opts n${q.opts.length}">${q.opts.map((o, i) => `<button class="opt o${i}" data-i="${i}" ${you ? '' : 'disabled'}><span class="shape"></span>${escapeHtml(o)}<kbd>${i + 1}</kbd></button>`).join('')}</div>
    <div class="bar"><i></i></div>`
  qbox.classList.add('show')
  const bar = qbox.querySelector('.bar i'), t0 = performance.now()
  let lastSec = Q_TIME
  const timer = setInterval(() => {
    const left = Q_TIME - (performance.now() - t0) / 1000
    bar.style.transform = `scaleX(${Math.max(0, left / Q_TIME)})`
    potatoState.heat = Math.min(1, 1 - left / Q_TIME)
    const s = Math.ceil(left)
    if (s < lastSec) { lastSec = s; if (s <= 3 && s > 0) sfx.tick() }
  }, 50)
  let choice
  if (you) {
    choice = await new Promise((res) => {
      const done = (v) => { clearTimeout(to); human = null; res(v) }
      const to = setTimeout(() => done(-1), Q_TIME * 1000)
      human = (v) => done(v)
      qbox.querySelectorAll('.opt').forEach((b) => (b.onclick = () => done(+b.dataset.i)))
    })
  } else {
    await sleep(rnd(1500, 5500))
    choice = Math.random() < BOT_ACCURACY ? q.ok : pick(q.opts.map((_, i) => i).filter((i) => i !== q.ok))
  }
  clearInterval(timer)
  const btns = qbox.querySelectorAll('.opt')
  btns.forEach((b) => (b.disabled = true))
  btns[q.ok].classList.add('right')
  if (choice >= 0 && choice !== q.ok) btns[choice].classList.add('wrong')
  if (choice >= 0) btns[choice].insertAdjacentHTML('beforeend', `<em>${you ? 'tú' : p.name}</em>`)
  const ok = choice === q.ok
  ok ? sfx.ok() : sfx.bad()
  qbox.querySelector('.who').innerHTML = ok ? `<span class="dot ok"></span>¡${you ? 'Acertaste' : p.name + ' acertó'}! Pasa la papa` : choice < 0 ? `<span class="dot"></span>Se acabó el tiempo…` : `<span class="dot"></span>${you ? 'Fallaste' : p.name + ' falló'}…`
  await sleep(ok ? 900 : 1400)
  if (ok) potatoState.heat = 0.15
  return ok
}

async function chooseDir(p, ms, quickBot) {
  const { left, right } = neighbors(p)
  if (left === right) return left
  if (!p.you) { await sleep(quickBot ? rnd(350, 1100) : rnd(500, 1200)); return Math.random() < 0.5 ? left : right }
  dirs.innerHTML = `<button data-d="l"><kbd>←</kbd> ${left.name}</button><button data-d="r">${right.name} <kbd>→</kbd></button><div class="bar"><i></i></div>`
  dirs.classList.add('show')
  const bar = dirs.querySelector('.bar i'), t0 = performance.now()
  const iv = setInterval(() => (bar.style.transform = `scaleX(${Math.max(0, 1 - (performance.now() - t0) / ms)})`), 50)
  const d = await new Promise((res) => {
    const done = (v) => { clearTimeout(to); human = null; res(v) }
    const to = setTimeout(() => done(Math.random() < 0.5 ? 'l' : 'r'), ms)
    human = (v) => done(v)
    dirs.querySelectorAll('button').forEach((b) => (b.onclick = () => done(b.dataset.d)))
  })
  clearInterval(iv); dirs.classList.remove('show')
  return d === 'l' ? left : right
}

addEventListener('keydown', (e) => {
  if (!human) return
  if (dirs.classList.contains('show')) { if (e.key === 'ArrowLeft') human('l'); if (e.key === 'ArrowRight') human('r'); return }
  const n = +e.key
  if (n >= 1 && n <= 3 && qbox.querySelectorAll('.opt')[n - 1]) human(n - 1)
})

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

async function newPotatoFor() {
  const list = alive()
  const p = pick(list)
  await dropPotato(p)
  return p
}

async function play() {
  audio()
  $('#lobby').classList.add('hide')
  const cf = camBase.clone(), lf = camLook.clone()
  tween(1200, (k) => { camBase.lerpVectors(cf, CAM_HOME, ease(k)); camLook.lerpVectors(lf, new THREE.Vector3(0, 2.6, 0), ease(k)) })
  for (const r of showcase) removeRobot(r)
  showcase = []
  for (const p of players) { removeRobot(p.robot); p.label?.remove() }
  players = []
  // jugadores: tú + bots
  const keys = Object.keys(DESIGNS)
  const name = ($('#name').value.trim() || 'Tú').slice(0, 12)
  players.push({ name, you: true, design: chosen, color: DESIGNS[chosen].color })
  for (let i = 1; i < count; i++) {
    const design = keys[i % 4] === chosen ? keys[(i + 1) % 4] : keys[i % 4]
    players.push({ name: BOT_NAMES[i - 1], design, color: i < 4 ? DESIGNS[design].color : ALT_COLORS[i % ALT_COLORS.length] })
  }
  shuffle(players)
  for (const p of players) {
    const d = DESIGNS[p.design]
    p.robot = makeRobot(p.design, p.color, d.accent)
    p.robot.root.position.set(0, 12, 0)
    p.alive = true; addRobot(p.robot); makeLabel(p)
  }
  // entran cayendo al círculo
  const targets = players.map((p, i) => Math.PI / 2 + (i + 0.5) * (Math.PI * 2) / players.length)
  await Promise.all(players.map((p, i) => sleep(i * 120).then(() => {
    const a = targets[i]; p.angle = a
    const x = Math.cos(a) * RADIUS, z = Math.sin(a) * RADIUS
    p.robot.root.position.set(x, 10, z); p.robot.root.lookAt(0, 10, 0)
    return tween(600, (k) => p.robot.root.position.setY(10 * (1 - k * k))).then(() => { sfx.catch(); camShake = 0.08 })
  })))
  setHud(0)
  await say('¡Papa caliente!<small>Si te llega la papa, responde. Aciertas: la pasas. Fallas: BOOM.</small>', '', 2600)

  // --- ronda con preguntas
  const qs = shuffle([...QUESTIONS])
  let holder = await newPotatoFor()
  let qi = 0
  while (alive().length > 1 && qi < qs.length) {
    const ok = await ask(holder, qs[qi], qi)
    qi++
    qbox.classList.remove('show')
    if (ok) {
      const to = await chooseDir(holder, 4000)
      await pass(holder, to)
      holder = to
    } else {
      await explode(holder)
      if (alive().length <= 1) break
      setHud(qi)
      await sleep(400)
      holder = await newPotatoFor()
    }
  }

  // --- sin preguntas: mecha secreta hasta que quede uno
  if (alive().length > 1) {
    setHud(null)
    await say('¡Se acabaron las preguntas!<small>Ahora la mecha es secreta. Pásala rápido.</small>', 'fire', 2600)
    while (alive().length > 1) {
      if (!potato.visible) holder = await newPotatoFor()
      const fuse = rnd(4, 11) * 1000, t0 = performance.now()
      let boom = false
      while (!boom) {
        const leftMs = fuse - (performance.now() - t0)
        if (leftMs <= 0) break
        const heatIv = setInterval(() => (potatoState.heat = Math.min(0.85, ((performance.now() - t0) / fuse) ** 2 + Math.random() * 0.1)), 80)
        const decision = chooseDir(holder, 2200, true)
        const expired = sleep(leftMs).then(() => 'boom')
        const res = await Promise.race([decision, expired])
        clearInterval(heatIv)
        if (res === 'boom') { boom = true; if (human) human(null); dirs.classList.remove('show'); break }
        await pass(holder, res)
        holder = res
      }
      await explode(holder)
      setHud(null)
      await sleep(300)
    }
  }
  await win(alive()[0])
}

async function win(p) {
  qbox.classList.remove('show'); dirs.classList.remove('show'); potato.visible = false
  sfx.win()
  p.robot.dance = 1; p.robot.raise = 0
  const from = p.robot.root.position.clone()
  await tween(800, (k) => { p.robot.root.position.lerpVectors(from, new THREE.Vector3(0, 0, 0), ease(k)); p.robot.root.lookAt(camera.position.x, 0, camera.position.z) })
  const camFrom = camBase.clone(), camTo = new THREE.Vector3(0, 3.4, 8), lookFrom = camLook.clone()
  tween(1200, (k) => { camBase.lerpVectors(camFrom, camTo, ease(k)); camLook.lerpVectors(lookFrom, new THREE.Vector3(0, 2.6, 0), ease(k)) })
  for (let i = 0; i < 4; i++) setTimeout(() => burst({ at: new THREE.Vector3(rnd(-2, 2), 5, rnd(-1, 1)), n: 120, colors: [C.lime, C.pink, C.cyan, C.sun, C.violet], speed: 4, up: 2, life: 2.6, size: 0.18, gravity: 3 }), i * 350)
  banner.className = 'banner show win'
  banner.innerHTML = `${p.you ? '¡Ganaste!' : `Ganó ${p.name}`}<small>Último robot en pie</small>`
  const again = document.createElement('button')
  again.className = 'btn again'; again.textContent = 'Jugar otra vez'; again.onclick = () => location.reload()
  document.body.appendChild(again)
}

$('#start').onclick = () => play()
