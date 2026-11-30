// Papa 3D 2.0: escena del proyector (three.js). Solo dibuja lo que manda el servidor (`state.pot`); no decide nada.
// Modos: 'game' (la partida) y 'lobby' (el vestidor: los personajes de los que ya entraron).
import * as THREE from './vendor/three.module.min.js'
import { play } from '../sound.ts'
import { loadChar, loadForest, makeStickman } from './stickman.js'
import { buildForest, glowTexture } from './forest.js'

const CLEAR = 7.5 // radio del claro
const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)]
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const avatarSrc = (v) => (typeof v === 'string' && v.startsWith('img:') ? `/avatars/${encodeURIComponent(v.slice(4))}` : '')
const IDLES = ['Idle', 'Idle', 'Idle2']

const CSS = `
.pz{position:absolute;inset:0;overflow:hidden;font-family:"DM Sans",system-ui,sans-serif;color:#f6efdc}
.pz canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.pz-labels{position:absolute;inset:0;pointer-events:none}
.pz-tag{position:absolute;left:0;top:0;display:flex;align-items:center;gap:5px;background:#f6efdc;color:#1a1033;border:3px solid #1a1033;border-radius:12px;padding:2px 9px 2px 3px;font:800 15px "Bricolage Grotesque",system-ui,sans-serif;white-space:nowrap;box-shadow:0 3px 0 #1a1033;transition:background .2s,opacity .5s}
.pz-tag img{width:26px;height:26px;border-radius:26%;object-fit:cover}
.pz-tag.holder{background:#ff6b35;animation:pz-pulse .45s infinite alternate}
.pz-tag.off{opacity:.45}
.pz-tag.out{opacity:0}
.pz-lives{color:#ff3b6b;font-size:13px;letter-spacing:1px;line-height:1}
.pz-tag.hit{animation:pz-hitflash .7s}
@keyframes pz-hitflash{0%,100%{background:#f6efdc}30%{background:#ff6b6b}}
@keyframes pz-pulse{to{scale:1.12}}
.pz-hud{position:absolute;left:14px;bottom:14px;display:flex;gap:8px}
.pz-hud span{background:#2b1a55e6;border:3px solid #1a1033;border-radius:999px;padding:4px 12px;font-weight:700;font-size:15px}
.pz-q{position:absolute;left:50%;top:74px;transform:translate(-50%,-30px);opacity:0;width:min(760px,calc(100% - 24px));background:#f6efdc;color:#1a1033;border:3px solid #1a1033;border-radius:20px;box-shadow:0 7px 0 #1a1033;padding:12px 16px;transition:.3s}
.pz-q.show{opacity:1;transform:translate(-50%,0) rotate(-.6deg)}
.pz-who{font-weight:700;font-size:15px;display:flex;align-items:center;gap:8px}
.pz-who img{width:28px;height:28px;border-radius:26%}
.pz-dot{width:12px;height:12px;border-radius:50%;background:#ff6b35;border:2px solid #1a1033;animation:pz-pulse .4s infinite alternate}.pz-dot.ok{background:#b6ff3b;animation:none}
.pz-q h2{margin:4px 0 8px;font:800 clamp(20px,2.8vw,30px)/1.15 "Bricolage Grotesque",system-ui,sans-serif}
.pz-opts{display:grid;gap:8px;grid-template-columns:repeat(var(--n),1fr)}
.pz-opt{position:relative;display:flex;align-items:center;gap:8px;border:3px solid #1a1033;border-radius:14px;padding:11px 12px;font:800 19px "Bricolage Grotesque",system-ui,sans-serif;box-shadow:0 4px 0 #1a1033;transition:filter .2s,transform .2s}
.pz-o0{background:#36e2ff}.pz-o1{background:#ff4fa3}.pz-o2{background:#ffd23f}.pz-o3{background:#9b6bff}
.pz-shape{width:18px;height:18px;flex:none;background:#1a1033}
.pz-o0 .pz-shape{clip-path:polygon(50% 0,100% 100%,0 100%)}.pz-o1 .pz-shape{border-radius:50%}.pz-o2 .pz-shape{clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.pz-opts.done .pz-opt:not(.right):not(.wrong){filter:grayscale(1) opacity(.45)}
.pz-opt.right{background:#b6ff3b;transform:scale(1.04);outline:4px solid #b6ff3b;outline-offset:2px}
.pz-opt.wrong{background:#ff3b30;color:#f6efdc;animation:pz-shake .3s 2}
.pz-opt em{position:absolute;right:8px;top:-13px;font:700 12px "DM Sans",system-ui,sans-serif;font-style:normal;background:#1a1033;color:#f6efdc;border-radius:6px;padding:1px 6px}
@keyframes pz-shake{25%{translate:-5px}75%{translate:5px}}
.pz-bar{height:8px;border:2px solid #1a1033;border-radius:99px;margin-top:10px;overflow:hidden;background:#fff}
.pz-bar i{display:block;height:100%;background:linear-gradient(90deg,#ff6b35,#ffd23f);transform-origin:left}
.pz-tip{position:absolute;left:50%;bottom:20px;transform:translate(-50%,30px);opacity:0;transition:.25s;background:#2b1a55;border:3px solid #1a1033;border-radius:16px;padding:8px 16px;font:800 20px "Bricolage Grotesque",system-ui,sans-serif;text-align:center;min-width:300px}
.pz-tip.show{opacity:1;transform:translate(-50%,0)}
.pz-phone .pz-tip{display:none}
.pz-phone .pz-hud{bottom:auto;top:8px;left:8px}.pz-phone .pz-hud span{font-size:12px;padding:2px 9px}
.pz-phone .pz-q{top:6px;width:min(640px,calc(100% - 150px));padding:6px 10px;border-radius:14px;box-shadow:0 4px 0 #1a1033;pointer-events:auto}
.pz-phone .pz-q h2{font-size:clamp(14px,3.4vh,20px);margin:2px 0 5px}.pz-phone .pz-who{font-size:12px}.pz-phone .pz-who img{width:20px;height:20px}
.pz-phone .pz-opt{padding:6px 8px;font-size:clamp(13px,3.2vh,17px);cursor:pointer}.pz-phone .pz-bar{margin-top:6px}
.pz-tip small{display:block;font:700 14px "DM Sans",system-ui,sans-serif;opacity:.75}
.pz-banner{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%) scale(.6) rotate(-3deg);opacity:0;pointer-events:none;text-align:center;font:800 clamp(36px,6vw,72px)/1 "Bricolage Grotesque",system-ui,sans-serif;color:#ffd23f;text-shadow:4px 4px 0 #1a1033;transition:.3s cubic-bezier(.3,1.6,.5,1);width:min(900px,92%)}
.pz-banner.show{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(-3deg)}
.pz-banner.fire{color:#ff6b35}
.pz-banner.win{color:#b6ff3b;top:20%}
.pz-banner small{display:block;font:700 clamp(15px,2vw,20px) "DM Sans",system-ui,sans-serif;color:#f6efdc;text-shadow:none;background:#2b1a55;border:3px solid #1a1033;border-radius:14px;padding:6px 12px;margin:12px auto 0;width:fit-content}
.pz-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
.pz-flash.go{animation:pz-flash .45s ease-out}
@keyframes pz-flash{0%{opacity:.85;background:#fff}40%{background:#ffd23f}100%{opacity:0}}
.pz-loading{position:absolute;inset:0;display:grid;place-items:center;background:#120a24;color:#f6efdc;font:800 28px "Bricolage Grotesque",system-ui,sans-serif;transition:opacity .8s}
.pz-loading.done{opacity:0;pointer-events:none}
.pz-loading small{display:block;font:700 14px "DM Sans",system-ui,sans-serif;opacity:.7;text-align:center;margin-top:6px}
.pz-loading .pz-bar{width:260px}
.pz-tag.new{animation:pz-pop .5s cubic-bezier(.3,1.6,.5,1)}
@keyframes pz-pop{from{scale:0}}
.pz-lobby-tip{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);background:#2b1a55e6;border:3px solid #1a1033;border-radius:999px;padding:4px 14px;font:700 15px "DM Sans",system-ui,sans-serif;white-space:nowrap}
@media (prefers-reduced-motion:reduce){.pz *{animation:none!important;transition:none!important}}
`

export function createScene(container, { mode = 'game', phone = false, onAnswer = null } = {}) {
  const lobby = mode === 'lobby'
  if (!document.getElementById('pz-css2')) {
    const st = document.createElement('style'); st.id = 'pz-css2'; st.textContent = CSS; document.head.appendChild(st)
  }
  const root = document.createElement('div'); root.className = phone ? 'pz pz-phone' : 'pz'
  root.innerHTML = '<canvas></canvas><div class="pz-labels"></div><div class="pz-hud"></div><div class="pz-q"></div><div class="pz-tip"></div><div class="pz-banner"></div><div class="pz-flash"></div><div class="pz-loading">Entrando al bosque…<small>cargando personajes y árboles</small></div>'
  container.appendChild(root)
  const $ = (s) => root.querySelector(s)
  const canvas = $('canvas'), labelsEl = $('.pz-labels'), hud = $('.pz-hud'), qbox = $('.pz-q'), tip = $('.pz-tip'), banner = $('.pz-banner'), flash = $('.pz-flash'), loading = $('.pz-loading')
  if (lobby) { hud.remove(); qbox.remove(); tip.remove() }
  if (phone && onAnswer) qbox.addEventListener('click', (e) => { const el = e.target.closest?.('.pz-opt'); if (el) onAnswer([...qbox.querySelectorAll('.pz-opt')].indexOf(el)) })

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  let ratio = Math.min(devicePixelRatio, lobby || phone ? 1.25 : 1.5) // baja sola si el equipo no da (ver adapt)
  renderer.setPixelRatio(ratio)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200)
  // cámara: base + objetivo; se mueve suave (damp) hacia donde está la acción
  const cam = lobby
    ? { pos: new THREE.Vector3(0, 6, 13), look: new THREE.Vector3(0, 1.3, 0), tPos: new THREE.Vector3(0, 4.6, 11), tLook: new THREE.Vector3(0, 1.3, 0) }
    : { pos: new THREE.Vector3(0, 12, 15), look: new THREE.Vector3(0, 1, 0), tPos: new THREE.Vector3(0, 8.6, 11.6), tLook: new THREE.Vector3(0, 1.1, 0.4) }
  const HOME = { pos: cam.tPos.clone(), look: cam.tLook.clone() }
  let shake = 0
  camera.position.copy(cam.pos)

  let info = null, forest = null
  const tweens = new Set()
  const tween = (ms, fn) => new Promise((res) => tweens.add({ t0: performance.now(), ms, fn, res }))
  const later = (ms, fn) => setTimeout(fn, ms)

  // ---------------- papa
  const potato = new THREE.Group()
  const potatoMat = new THREE.MeshStandardMaterial({ color: 0xc98a45, roughness: 0.85 })
  const OUT = new THREE.MeshBasicMaterial({ color: 0x1a1033, side: THREE.BackSide })
  {
    const geo = new THREE.SphereGeometry(0.3, 24, 16)
    const pos = geo.attributes.position, v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); v.multiplyScalar(1 + 0.06 * Math.sin(v.x * 17) * Math.cos(v.z * 13)); pos.setXYZ(i, v.x * 1.3, v.y * 0.92, v.z) }
    geo.computeVertexNormals()
    const body = new THREE.Mesh(geo, potatoMat); body.castShadow = true; potato.add(body)
    const o = new THREE.Mesh(geo, OUT); o.scale.setScalar(1.07); potato.add(o)
    const spotM = new THREE.MeshStandardMaterial({ color: 0x7a4b1f, roughness: 1 })
    for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), spotM); const a = rnd(0, 6.28), b = rnd(-0.9, 0.9); s.position.set(Math.cos(a) * Math.cos(b) * 0.39, Math.sin(b) * 0.27, Math.sin(a) * Math.cos(b) * 0.3); potato.add(s) }
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 6), new THREE.MeshStandardMaterial({ color: 0x3a2a1a })); fuse.position.set(0.04, 0.36, 0); fuse.rotation.z = -0.35; potato.add(fuse)
  }
  const sparkAt = new THREE.Object3D(); sparkAt.position.set(0.09, 0.48, 0); potato.add(sparkAt)
  const sparkGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,210,90,1)'), blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffd23f' }))
  sparkGlow.scale.setScalar(0.5); sparkAt.add(sparkGlow)
  const potLight = new THREE.PointLight('#ff7a2e', 0, 5, 1.6)
  potato.add(potLight)
  potato.visible = false
  scene.add(potato)
  const COLD = new THREE.Color(0xc98a45), HOT = new THREE.Color(0xff2d1a)
  const pot = { holder: null, flying: false, heat: 0, mode: 'idle', t0: 0 }
  // chispas de la mecha
  const SP = 60, spPos = new Float32Array(SP * 3), spVel = [], spLife = new Float32Array(SP)
  for (let i = 0; i < SP; i++) spVel.push(new THREE.Vector3())
  const sparks = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(spPos, 3)), new THREE.PointsMaterial({ size: 0.09, color: '#ffcc55', map: glowTexture('rgba(255,220,120,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  sparks.frustumCulled = false
  scene.add(sparks)
  let spNext = 0
  // aro de fuego bajo quien tiene la papa
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff6b35', transparent: true, opacity: 0.85, depthWrite: false }))
  ring.position.y = 0.03; ring.visible = false; scene.add(ring)

  // ---------------- partículas (explosión, humo, confeti, destellos)
  const bursts = []
  const TEX = { glow: glowTexture('rgba(255,255,255,1)'), smoke: glowTexture('rgba(255,255,255,0.9)') }
  function burst({ at, n = 140, colors = ['#ff6b35', '#ffd23f', '#ff4fa3', '#ffffff'], speed = 7, up = 4, life = 1.3, size = 0.3, gravity = 9, additive = true, tex = TEX.glow, grow = 0 }) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = [], c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y, at.z], i * 3)
      const th = rnd(0, Math.PI * 2), ph = Math.acos(rnd(-1, 1)), s = rnd(0.3, 1) * speed
      vel.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * s, Math.abs(Math.cos(ph)) * s * 0.6 + rnd(0, up), Math.sin(ph) * Math.sin(th) * s))
      c.set(pick(colors)); col.set([c.r, c.g, c.b], i * 3)
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    const mat = new THREE.PointsMaterial({ size, vertexColors: true, map: tex, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending })
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts)
    bursts.push({ pts, vel, age: 0, life, gravity, size, grow })
  }
  // humo: sprites que crecen y se desvanecen
  const puffs = []
  function smoke(at, n = 12, color = '#8d8894', scale = 1) {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.smoke, color, transparent: true, depthWrite: false, opacity: 0.85 }))
      sp.position.copy(at).add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(-0.2, 0.4), rnd(-0.4, 0.4)))
      sp.scale.setScalar(rnd(0.6, 1.1) * scale)
      scene.add(sp)
      puffs.push({ sp, v: new THREE.Vector3(rnd(-1.4, 1.4), rnd(0.8, 2.2), rnd(-1.4, 1.4)), age: 0, life: rnd(1.3, 2.2), s0: sp.scale.x })
    }
  }
  const shock = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, depthWrite: false }))
  shock.visible = false; scene.add(shock)
  const flashLight = new THREE.PointLight('#ff8a3d', 0, 14, 1.5); scene.add(flashLight)

  // en el celular no hay sombras proyectadas: una mancha bajo cada personaje
  const footGeo = phone ? new THREE.CircleGeometry(0.55, 20).rotateX(-Math.PI / 2) : null
  const footMat = phone ? new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false }) : null

  // ---------------- jugadores
  const bots = new Map() // id -> { man, label, name, avatar, seated, gone }
  const v3 = new THREE.Vector3(), headV = new THREE.Vector3()
  const W = () => root.clientWidth || innerWidth, H = () => root.clientHeight || innerHeight
  function toScreen(p) { v3.copy(p).project(camera); return { x: (v3.x * 0.5 + 0.5) * W(), y: (-v3.y * 0.5 + 0.5) * H(), z: v3.z } }
  function ensure(id, p) {
    let b = bots.get(id)
    if (b) {
      if (p?.outfit && p.outfit !== b.man.outfit) { b.man.setOutfit(p.outfit); if (lobby) dressUp(b) }
      return b
    }
    const man = makeStickman(info, p?.outfit ?? '')
    man.idle = pick(IDLES); man.play(man.idle)
    man.root.position.set(0, 14, 0)
    if (phone) { const f = new THREE.Mesh(footGeo, footMat); f.position.y = 0.02; man.root.add(f) }
    scene.add(man.root)
    const label = document.createElement('div'); label.className = 'pz-tag new'
    const src = avatarSrc(p?.avatar)
    label.innerHTML = `${src ? `<img src="${src}" alt="">` : ''}<span>${esc(p?.name ?? '?')}</span><i class="pz-lives"></i>`
    labelsEl.appendChild(label)
    b = { man, label, name: p?.name ?? '?', avatar: p?.avatar, seated: false, gone: false, spot: new THREE.Vector3() }
    bots.set(id, b)
    return b
  }
  function dressUp(b) {
    const at = b.man.root.position.clone().setY(1.2)
    burst({ at, n: 40, colors: ['#b6ff3b', '#36e2ff', '#ff4fa3', '#ffd23f'], speed: 2.5, up: 1.5, life: 0.9, size: 0.22, gravity: 2 })
    b.man.play('Cheers', { once: true })
    later(1600, () => b.man.anim === 'Cheers' && b.man.play(b.man.idle))
    play('pick')
  }
  function removeBot(id) {
    const b = bots.get(id); if (!b) return
    scene.remove(b.man.root); b.man.dispose(); b.label.remove(); bots.delete(id)
  }

  /** Lugar de cada uno: en el juego, un círculo mirando al centro; en el vestidor, filas mirando a la cámara. */
  function spots(ids) {
    const n = ids.length
    if (!lobby) {
      const R = Math.min(CLEAR - 1.4, Math.max(3.1, 1.9 + n * 0.42))
      return ids.map((_, i) => { const a = Math.PI / 2 + (i + 0.5) * (Math.PI * 2) / n; return { p: new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R), look: new THREE.Vector3(0, 0, 0) } })
    }
    const perRow = n <= 7 ? n : Math.ceil(n / 2)
    return ids.map((_, i) => {
      const row = Math.floor(i / perRow), k = i % perRow, inRow = Math.min(perRow, n - row * perRow)
      const gap = Math.min(1.7, 11 / Math.max(1, inRow))
      const x = (k - (inRow - 1) / 2) * gap
      const p = new THREE.Vector3(x + (row % 2) * gap * 0.5, 0, 2.2 - row * 2.2 - Math.abs(x) * 0.08)
      return { p, look: new THREE.Vector3(p.x * 0.6, 0, 20) }
    })
  }
  function seat(ids, ms) {
    const sp = spots(ids)
    return Promise.all(ids.map((id, i) => {
      const b = bots.get(id); if (!b) return null
      const r = b.man.root, { p, look } = sp[i]
      b.spot.copy(p)
      if (!b.seated) {
        b.seated = true
        r.position.set(p.x, 9, p.z); r.lookAt(look.x, 9, look.z)
        return new Promise((res) => later(i * 90, res)).then(async () => {
          b.man.play('Jump', { once: true, fade: 0.05, at: 0.55 })
          await tween(650, (k) => r.position.setY(9 * (1 - k * k)))
          play('drop'); shake = Math.max(shake, 0.05)
          smoke(new THREE.Vector3(p.x, 0.15, p.z), 6, '#e9dcb4', 0.6)
          later(500, () => { if (b.man.anim === 'Jump') b.man.play(lobby ? 'Wave' : b.man.idle, { once: lobby }); if (lobby) later(1300, () => b.man.anim === 'Wave' && b.man.play(b.man.idle)) })
        })
      }
      const from = r.position.clone(), q0 = r.quaternion.clone()
      const tmp = new THREE.Object3D(); tmp.position.copy(p); tmp.lookAt(look); const q1 = tmp.quaternion.clone()
      if (!ms) { r.position.copy(p); r.quaternion.copy(q1); return null }
      if (from.distanceTo(p) > 0.3) b.man.play('Run', { fade: 0.15 })
      return tween(ms, (k) => { r.position.lerpVectors(from, p, ease(k)); r.quaternion.slerpQuaternions(q0, q1, ease(k)) }).then(() => { if (b.man.anim === 'Run') b.man.play(b.man.idle) })
    }))
  }

  // ---------------- la papa entre jugadores
  function setHolder(id) {
    for (const [k, b] of bots) {
      if (b.gone) continue
      const rr = b.man.root.rotation
      if (rr.order !== 'YXZ') rr.reorder('YXZ')
      rr.x = 0; rr.z = 0 // sin el temblor de cuando tenía la papa
      if (k === id) b.man.hold()
      else if (b.man.anim === 'hold') b.man.play(b.man.idle)
    }
    pot.holder = bots.get(id) ?? null
  }
  const handsOf = (b, v) => { b.man.root.updateMatrixWorld(true); b.man.handsCenter(v); v.y += 0.25; return v }

  async function dropTo(id) {
    const b = bots.get(id); if (!b) return
    pot.flying = true; pot.holder = null; potato.visible = true
    b.man.hold(0.15)
    play('drop')
    const to = new THREE.Vector3()
    await tween(850, (k) => { handsOf(b, to); potato.position.set(to.x, to.y + (1 - ease(k)) * 9, to.z); potato.rotation.x = k * 9 })
    pot.flying = false; setHolder(id)
    shake = Math.max(shake, 0.08)
  }

  async function passTo(fromId, toId) {
    const a = bots.get(fromId), b = bots.get(toId)
    if (!b) return
    if (!a || !potato.visible) return dropTo(toId)
    pot.flying = true; potato.visible = true
    const p0 = new THREE.Vector3(), p1 = new THREE.Vector3()
    potato.getWorldPosition(p0)
    a.man.play('Push', { once: true, fade: 0.08, at: 0.7, speed: 1.6 })
    later(700, () => a.man.anim === 'Push' && a.man.play(a.man.idle))
    play('click')
    await tween(620, (k) => {
      handsOf(b, p1)
      potato.position.lerpVectors(p0, p1, k); potato.position.y += Math.sin(k * Math.PI) * 2
      potato.rotation.z = k * 12; potato.rotation.x = k * 5
    })
    pot.flying = false; setHolder(toId)
    play('drop')
  }

  function hitEffect(id, left) {
    const b = bots.get(id)
    if (!b) return
    const at = new THREE.Vector3()
    handsOf(b, at)
    potato.visible = false; pot.holder = null; pot.heat = 0; pot.mode = 'idle'
    play('boom'); shake = 0.35
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go')
    burst({ at, n: 90, speed: 6, up: 4 })
    smoke(at, 6, '#9a95a0', 0.6)
    b.label.classList.remove('hit'); void b.label.offsetWidth; b.label.classList.add('hit')
    b.man.play('Sad', { fade: 0.15 })
    later(1400, () => b.man.anim === 'Sad' && b.man.play(b.man.idle))
    say(`${esc(b.name)} pierde una vida<small>${left === 1 ? 'Le queda 1' : 'Le quedan ' + left}</small>`, 'fire', 1800)
  }

  async function explode(id, seats) {
    const b = bots.get(id)
    if (!b) return seat(seats, 800)
    const r = b.man.root, at = new THREE.Vector3()
    handsOf(b, at)
    potato.visible = false; pot.holder = null; pot.heat = 0; pot.mode = 'idle'
    play('boom'); shake = 0.6
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go')
    flashLight.position.copy(at); flashLight.intensity = 80
    tween(700, (k) => (flashLight.intensity = 80 * (1 - k)))
    burst({ at, n: 180, speed: 8, up: 5 })
    burst({ at, n: 50, colors: ['#ffffff', '#ffe9a8'], speed: 3, up: 2, life: 0.5, size: 0.9 })
    smoke(at, 10, '#9a95a0', 0.75)
    shock.visible = true; shock.position.set(at.x, 0.06, at.z)
    tween(600, (k) => { shock.scale.setScalar(1 + k * 7); shock.material.opacity = 1 - k }).then(() => (shock.visible = false))
    b.label.classList.add('out')
    // los demás se asustan
    for (const [k, o] of bots) if (k !== id && !o.gone) later(rnd(60, 260), () => { o.man.play('Jump', { once: true, fade: 0.1, at: 0.45 }); later(900, () => o.man.anim === 'Jump' && o.man.play(o.man.idle)) })
    // sale volando hacia el bosque, dando vueltas
    b.man.play('Float', { fade: 0.1 })
    const out = r.position.clone().setY(0).normalize(), from = r.position.clone()
    if (out.lengthSq() < 0.01) out.set(0, 0, -1)
    const spin = rnd(0.12, 0.2)
    await tween(1500, (k) => {
      r.position.set(from.x + out.x * k * 16, Math.sin(k * Math.PI * 0.85) * 7 + k * 2, from.z + out.z * k * 16)
      r.rotation.x += spin; r.rotation.z += spin * 0.7
    })
    burst({ at: r.position.clone(), n: 30, colors: ['#ffffff', '#ffd23f'], speed: 2, up: 1, life: 0.6, size: 0.6 })
    r.visible = false; b.gone = true
    await seat(seats, 800)
  }

  // ---------------- textos sobre la escena
  let bannerT
  function say(html, cls = '', ms = 2600) {
    clearTimeout(bannerT)
    banner.className = 'pz-banner show ' + cls; banner.innerHTML = html
    bannerT = setTimeout(() => banner.classList.remove('show'), ms)
  }
  const optionsOf = (q) => (q.type === 'tf' ? ['Verdadero', 'Falso'] : q.data.options)
  const idxOf = (q, v) => (q.type === 'tf' ? (v === true ? 0 : v === false ? 1 : -1) : typeof v === 'number' ? v : -1)
  const rightOf = (q) => (q.type === 'tf' ? (q.data.correct ? 0 : 1) : q.data.correct)
  function whoHtml(id) {
    const b = bots.get(id); if (!b) return ''
    const src = avatarSrc(b.avatar)
    return `${src ? `<img src="${src}" alt="">` : ''}<b>${esc(b.name)}</b>`
  }
  function showQuestion(p) {
    const q = p.question; if (!q) return
    const opts = optionsOf(q)
    qbox.innerHTML = `<div class="pz-who"><span class="pz-dot"></span>¡Se activó! Responde ${whoHtml(p.holder)}</div><h2>${esc(q.prompt)}</h2>
      <div class="pz-opts" style="--n:${Math.min(opts.length, 4)}">${opts.map((o, i) => `<div class="pz-opt pz-o${i % 4}"><span class="pz-shape"></span>${esc(o)}</div>`).join('')}</div>
      <div class="pz-bar"><i></i></div>`
    qbox.classList.add('show')
  }
  function showResult(p) {
    const q = p.question; if (!q) return
    if (!qbox.classList.contains('show') || !qbox.querySelector('.pz-opt')) showQuestion(p)
    const els = qbox.querySelectorAll('.pz-opt'), right = rightOf(q), chosen = idxOf(q, p.pick)
    qbox.querySelector('.pz-opts').classList.add('done')
    els[right]?.classList.add('right')
    if (chosen >= 0 && chosen !== right) els[chosen]?.classList.add('wrong')
    if (chosen >= 0) els[chosen]?.insertAdjacentHTML('beforeend', `<em>${esc(bots.get(p.holder)?.name ?? '')}</em>`)
    const bar = qbox.querySelector('.pz-bar'); if (bar) bar.style.visibility = 'hidden'
    const name = esc(bots.get(p.holder)?.name ?? '')
    qbox.querySelector('.pz-who').innerHTML = p.ok ? `<span class="pz-dot ok"></span>¡${name} acertó! ¡La papa sigue!` : chosen < 0 ? `<span class="pz-dot"></span>A ${name} se le acabó el tiempo…` : `<span class="pz-dot"></span>${name} falló…`
    play(p.ok ? 'right' : 'wrong')
  }
  const hideQ = () => qbox.classList.remove('show')
  function showTip(p) {
    const names = p.neighbors.map((id) => esc(bots.get(id)?.name ?? '')).join(' o ')
    tip.innerHTML = `${esc(bots.get(p.holder)?.name ?? '')} decide a quién pasarla<small>${p.free ? '¡Rápido, la mecha es secreta!' : `Puede elegir a ${names}. ¡Puede activarse en cualquier momento!`}</small><div class="pz-bar"><i></i></div>`
    tip.classList.add('show')
  }
  const hideTip = () => tip.classList.remove('show')

  let stageDeadline = 0, stageTotal = 1, lastSec = 0
  function startTimer(ms) { stageDeadline = performance.now() + ms; stageTotal = Math.max(1, ms); lastSec = Math.ceil(ms / 1000) }

  // ---------------- cámara: a quién mirar
  let focus = null // bot en foco (pregunta) o null = vista general
  let winner = null
  function aimCamera(dt) {
    if (lobby) {
      const n = [...bots.values()].filter((b) => !b.gone).length
      cam.tPos.set(0, 4.4 + Math.min(n, 14) * 0.1, 9.5 + Math.min(n, 14) * 0.3)
    } else if (winner) {
      const p = winner.man.root.position
      cam.tLook.set(p.x, 1.4, p.z)
      cam.tPos.set(p.x * 0.6, 3.4, p.z * 0.6 + 6.5)
    } else if (focus && !focus.gone) {
      const p = focus.man.root.position
      cam.tLook.set(HOME.look.x + p.x * 0.35, HOME.look.y, HOME.look.z + p.z * 0.3)
      cam.tPos.set(HOME.pos.x + p.x * 0.3, HOME.pos.y - 1.3, HOME.pos.z - 1.6 + p.z * 0.15)
    } else { cam.tPos.copy(HOME.pos); cam.tLook.copy(HOME.look) }
    cam.pos.x = damp(cam.pos.x, cam.tPos.x, 2.2, dt); cam.pos.y = damp(cam.pos.y, cam.tPos.y, 2.2, dt); cam.pos.z = damp(cam.pos.z, cam.tPos.z, 2.2, dt)
    cam.look.x = damp(cam.look.x, cam.tLook.x, 2.6, dt); cam.look.y = damp(cam.look.y, cam.tLook.y, 2.6, dt); cam.look.z = damp(cam.look.z, cam.tLook.z, 2.6, dt)
  }

  // ---------------- estado del servidor -> animaciones
  let lastSeq = -1, first = true, seatsKey = '', pending = null, lobbyKey = ''
  function apply(s) {
    if (lobby) return applyLobby(s)
    const p = s.pot
    if (!p) return
    const byId = new Map(s.players.map((x) => [x.id, x]))
    for (const id of p.seats) ensure(id, byId.get(id))
    for (const id of p.seats) { const b = bots.get(id), v = byId.get(id)?.lives ?? 1, el = b?.label.querySelector('.pz-lives'); if (el && el.dataset.v !== String(v)) { el.dataset.v = String(v); el.textContent = '\u25CF'.repeat(v) } } // una bolita por vida
    if (p.boom) ensure(p.boom, byId.get(p.boom))
    for (const [id, b] of bots) b.label.classList.toggle('off', byId.get(id)?.online === false)
    hud.innerHTML = `<span>${p.free ? 'Sin preguntas: mecha secreta' : `Pregunta ${Math.min(Math.max(1, p.qn + (p.stage === 'ask' ? 1 : 0)), p.qtotal)}/${p.qtotal}`}</span><span>En pie: ${p.seats.length}</span>`
    if (first) {
      first = false
      seatsKey = p.seats.join()
      seat(p.seats, 0)
      if (p.stage !== 'drop' && p.stage !== 'boom' && p.stage !== 'fly') later(1200, () => { potato.visible = true; setHolder(p.holder) })
    }
    if (p.seq === lastSeq) return
    lastSeq = p.seq
    const key = p.seats.join()
    if (p.stage !== 'boom' && key !== seatsKey) { seatsKey = key; seat(p.seats, 700) }
    startTimer(p.leftMs)
    const holder = bots.get(p.holder)
    switch (p.stage) {
      case 'drop':
        hideQ(); hideTip(); focus = null
        pot.mode = 'free'; pot.heat = 0; pot.t0 = performance.now()
        dropTo(p.holder)
        break
      case 'ask':
        hideTip()
        if (!pot.flying && pot.holder !== holder) { potato.visible = true; setHolder(p.holder) }
        showQuestion(p)
        pot.mode = 'ask'; focus = holder ?? null
        play('start')
        break
      case 'result':
        pot.mode = 'idle'; pot.heat = p.ok ? 0.15 : 1
        showResult(p)
        if (holder) {
          if (p.ok) {
            holder.man.play('Cheers', { once: true, fade: 0.15 })
            for (const [k, o] of bots) if (k !== p.holder && !o.gone) o.man.play('Clap', { fade: 0.2 })
            later(1500, () => { for (const [k, o] of bots) if (k !== p.holder && o.man.anim === 'Clap') o.man.play(o.man.idle) })
          } else holder.man.play('Sad', { fade: 0.2, speed: 1.3 })
        }
        break
      case 'pass':
        setTimeout(hideQ, p.free ? 0 : 150)
        focus = null
        if (!pot.flying && holder && (pot.holder !== holder || holder.man.anim !== 'hold')) { potato.visible = true; setHolder(p.holder) }
        if (pot.mode !== 'free') { pot.mode = 'free'; pot.t0 = performance.now() }
        showTip(p)
        break
      case 'fly':
        hideTip(); focus = null
        passTo(p.from, p.holder)
        break
      case 'boom':
        hideQ(); hideTip(); focus = null
        seatsKey = key
        if (p.hit) { hitEffect(p.hit, byId.get(p.hit)?.lives ?? 1); break } // le quedaba otra vida: sigue en pie
        explode(p.boom, p.seats)
        if (p.seats.length === 1) later(1300, () => celebrate(bots.get(p.seats[0])))
        break
      case 'intro':
        hideQ(); hideTip(); focus = null
        say('¡Se acabaron las preguntas!<small>Ahora la mecha es secreta. Pásala rápido.</small>', 'fire', 3000)
        pot.mode = 'free'; pot.t0 = performance.now()
        break
    }
  }
  function celebrate(b) {
    if (!b) return
    winner = b
    b.man.play('Dance', { fade: 0.3 })
    play('confetti')
    say(`¡${esc(b.name)} gana!<small>Último en pie</small>`, 'win', 4000)
    for (let i = 0; i < 5; i++) later(i * 280, () => burst({ at: new THREE.Vector3(b.man.root.position.x + rnd(-2, 2), 6, b.man.root.position.z + rnd(-1, 1)), n: 110, colors: ['#b6ff3b', '#ff4fa3', '#36e2ff', '#ffd23f', '#9b6bff'], speed: 3.5, up: 2, life: 2.8, size: 0.2, gravity: 3, additive: false }))
  }

  // vestidor: entra quien se conecta, sale quien se va, se viste en vivo
  function applyLobby(s) {
    const here = s.players.filter((p) => p.online !== false)
    const ids = here.map((p) => p.id)
    for (const p of here) ensure(p.id, p)
    for (const id of [...bots.keys()]) if (!ids.includes(id)) removeBot(id)
    const key = ids.join()
    if (key !== lobbyKey) { lobbyKey = key; seat(ids, 600) }
  }

  function update(s) {
    if (!info) { pending = s; return }
    apply(s)
  }

  // ---------------- carga
  ;(async () => {
    try {
      const [ch, models] = await Promise.all([loadChar(), loadForest()])
      info = ch
      forest = buildForest(scene, models, { clear: CLEAR, renderer, lite: phone })
      loading.classList.add('done')
      if (pending) { const s = pending; pending = null; apply(s) }
    } catch (e) {
      console.error('[papa 3D] no se pudieron cargar los modelos', e)
      loading.innerHTML = 'No se pudo cargar el bosque<small>Revisa que existan public/potato/char.glb y forest.glb</small>'
    }
  })()

  // ---------------- bucle
  const clock = new THREE.Clock()
  let raf = 0
  function resize() {
    renderer.setSize(W(), H(), false)
    camera.aspect = W() / H(); camera.fov = camera.aspect < 0.8 ? 60 : 40; camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize); ro.observe(root); resize()
  const tmpV = new THREE.Vector3()
  // si van menos de ~45 cuadros por segundo, se baja la resolución un escalón (mínimo 0.75)
  let slow = 0, frames = 0
  function adapt(real) {
    if (real > 0.5) return // volvió de otra pestaña: no cuenta
    slow += real; frames++
    if (frames < 90) return
    if (slow / frames > 0.022 && ratio > 0.75) { ratio = Math.max(0.75, ratio - 0.2); renderer.setPixelRatio(ratio); resize() }
    slow = 0; frames = 0
  }
  function frame() {
    raf = requestAnimationFrame(frame)
    const real = clock.getDelta()
    const dt = Math.min(real, 0.05), t = clock.elapsedTime, now = performance.now()
    if (forest) adapt(real)
    for (const tw of tweens) { const k = Math.min(1, (now - tw.t0) / tw.ms); tw.fn(k); if (k >= 1) { tweens.delete(tw); tw.res() } }
    for (const b of bots.values()) if (!b.gone) b.man.update(dt)
    forest?.update(dt, t)
    if (!lobby) {
      // barra de tiempo y calor de la papa
      const left = Math.max(0, stageDeadline - now)
      for (const bar of root.querySelectorAll('.pz-q.show .pz-bar i, .pz-tip.show .pz-bar i')) bar.style.transform = `scaleX(${left / stageTotal})`
      if (pot.mode === 'ask') {
        pot.heat = Math.min(1, 1 - left / stageTotal)
        const sec = Math.ceil(left / 1000)
        if (sec < lastSec) { lastSec = sec; if (sec <= 3 && sec > 0) play('tick') }
      } else if (pot.mode === 'free') pot.heat = Math.min(0.85, ((now - pot.t0) / 10000) ** 2 + Math.random() * 0.12)
      const h = pot.heat
      potatoMat.color.copy(COLD).lerp(HOT, h)
      potatoMat.emissive.copy(HOT); potatoMat.emissiveIntensity = h * 0.7 * (0.65 + 0.35 * Math.sin(t * (6 + h * 22)))
      potLight.intensity = potato.visible ? 1.5 + h * 6 : 0
      sparkGlow.scale.setScalar(0.45 + Math.sin(t * 40) * 0.12 + h * 0.3)
      if (!pot.flying && pot.holder && !pot.holder.gone) {
        handsOf(pot.holder, potato.position)
        const sh = 0.01 + h * h * 0.07
        potato.position.x += rnd(-sh, sh); potato.position.y += rnd(-sh, sh)
        potato.rotation.y += 0.03
        // quien la tiene tiembla más cuanto más caliente. Orden YXZ: primero hacia dónde mira, luego el balanceo
        // (con el orden por defecto, quien mira hacia el fondo queda como (π, 0, π) y al tocar z se voltea de cabeza)
        const rr = pot.holder.man.root.rotation
        if (rr.order !== 'YXZ') rr.reorder('YXZ')
        rr.x = 0; rr.z = Math.sin(t * 38) * h * h * 0.05
      }
      const hr = pot.holder?.man.root
      ring.visible = !!hr && potato.visible && !pot.flying
      if (hr) { ring.position.set(hr.position.x, 0.03, hr.position.z); ring.scale.setScalar(1 + Math.sin(t * 8) * 0.08); ring.material.color.setHSL(0.05 - h * 0.05, 1, 0.55) }
      // chispas de la mecha
      if (potato.visible) {
        sparkAt.getWorldPosition(tmpV)
        for (let k = 0; k < 2 + Math.floor(h * 4); k++) {
          const i = spNext++ % SP
          spPos[i * 3] = tmpV.x; spPos[i * 3 + 1] = tmpV.y; spPos[i * 3 + 2] = tmpV.z
          spVel[i].set(rnd(-1, 1), rnd(0.5, 2.2), rnd(-1, 1)); spLife[i] = rnd(0.25, 0.6)
        }
      }
      for (let i = 0; i < SP; i++) {
        if (spLife[i] <= 0) { spPos[i * 3 + 1] = -99; continue }
        spLife[i] -= dt; spVel[i].y -= 6 * dt
        spPos[i * 3] += spVel[i].x * dt; spPos[i * 3 + 1] += spVel[i].y * dt; spPos[i * 3 + 2] += spVel[i].z * dt
      }
      sparks.geometry.attributes.position.needsUpdate = true
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const f = puffs[i]; f.age += dt
      f.v.multiplyScalar(1 - 1.8 * dt)
      f.sp.position.addScaledVector(f.v, dt)
      f.sp.scale.setScalar(f.s0 * (1 + f.age * 1.2))
      f.sp.material.opacity = 0.7 * Math.max(0, 1 - f.age / f.life)
      if (f.age > f.life) { scene.remove(f.sp); f.sp.material.dispose(); puffs.splice(i, 1) }
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.age += dt
      const pa = b.pts.geometry.attributes.position
      for (let k = 0; k < b.vel.length; k++) {
        b.vel[k].y -= b.gravity * dt
        if (b.gravity < 0) b.vel[k].multiplyScalar(1 - 1.5 * dt)
        pa.array[k * 3] += b.vel[k].x * dt; pa.array[k * 3 + 1] += b.vel[k].y * dt; pa.array[k * 3 + 2] += b.vel[k].z * dt
        if (pa.array[k * 3 + 1] < 0.02 && b.gravity > 2) { pa.array[k * 3 + 1] = 0.02; b.vel[k].multiplyScalar(0.5); b.vel[k].y *= -0.3 }
      }
      pa.needsUpdate = true
      b.pts.material.opacity = Math.max(0, 1 - b.age / b.life)
      if (b.gravity < 0) b.pts.material.size = b.size * (1 + b.age * 1.5)
      if (b.age > b.life) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bursts.splice(i, 1) }
    }
    aimCamera(dt)
    shake *= 0.88
    camera.position.set(cam.pos.x + Math.sin(t * 0.23) * 0.35 + rnd(-shake, shake), cam.pos.y + rnd(-shake, shake), cam.pos.z + Math.cos(t * 0.19) * 0.2)
    camera.lookAt(cam.look)
    let nth = 0
    for (const b of bots.values()) {
      if (b.gone) continue
      const raise = lobby && nth++ % 2 ? 30 : 0 // en el vestidor los nombres se alternan para no encimarse
      if (b.man.head) { b.man.head.getWorldPosition(headV); headV.y += lobby ? 1.05 : 1.25 } else headV.copy(b.man.root.position).setY(3)
      const sc = toScreen(headV)
      const top = lobby || phone ? 34 : 100 // en la partida del profe la barra de arriba tapaba los nombres del fondo
      b.label.style.transform = `translate(${sc.x}px, ${Math.max(top, sc.y - raise)}px) translate(-50%, -100%)`
      b.label.classList.toggle('holder', pot.holder === b && potato.visible)
    }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    update,
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearTimeout(bannerT)
      for (const b of bots.values()) b.man.dispose()
      renderer.dispose()
      renderer.forceContextLoss() // los celulares solo aguantan unos pocos contextos 3D
      root.remove()
    },
  }
}
