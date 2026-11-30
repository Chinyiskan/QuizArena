// Papa 3D: escena del proyector (three.js). Solo dibuja lo que manda el servidor (`state.pot`); no decide nada.
// three viene copiado en esta carpeta (three.module.min.js, r170) para no sumar dependencias al proyecto.
import * as THREE from './vendor/three.module.min.js'
import { play } from '../sound.ts'

const C = { ink: 0x120a24, edge: 0x1a1033, lime: 0xb6ff3b, pink: 0xff4fa3, cyan: 0x36e2ff, sun: 0xffd23f, violet: 0x9b6bff, fire: 0xff6b35, cream: 0xf6efdc }
const DESIGNS = {
  bloky: { color: C.sun, accent: C.cyan },
  orbi: { color: C.cyan, accent: C.pink },
  tubo: { color: C.lime, accent: C.violet },
  chispa: { color: C.pink, accent: C.sun },
}
const KEYS = Object.keys(DESIGNS)
const ALT = [C.violet, C.fire, C.cyan, C.lime, C.sun, C.pink, C.cream]
const RADIUS_MIN = 3.4
const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)]
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const avatarSrc = (v) => (typeof v === 'string' && v.startsWith('img:') ? `/avatars/${encodeURIComponent(v.slice(4))}` : '')

const CSS = `
.pz{position:absolute;inset:0;overflow:hidden;font-family:"DM Sans",system-ui,sans-serif;color:#f6efdc}
.pz canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.pz-labels{position:absolute;inset:0;pointer-events:none}
.pz-tag{position:absolute;left:0;top:0;display:flex;align-items:center;gap:5px;background:#f6efdc;color:#1a1033;border:3px solid #1a1033;border-radius:12px;padding:2px 9px 2px 3px;font:800 15px "Bricolage Grotesque",system-ui,sans-serif;white-space:nowrap;box-shadow:0 3px 0 #1a1033;transition:background .2s,opacity .5s}
.pz-tag img{width:26px;height:26px;border-radius:26%;object-fit:cover}
.pz-tag.holder{background:#ff6b35;animation:pz-pulse .45s infinite alternate}
.pz-tag.off{opacity:.45}
.pz-tag.out{opacity:0}
@keyframes pz-pulse{to{scale:1.12}}
.pz-hud{position:absolute;left:14px;bottom:14px;display:flex;gap:8px}
.pz-hud span{background:#2b1a55;border:3px solid #1a1033;border-radius:999px;padding:4px 12px;font-weight:700;font-size:15px}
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
.pz-tip small{display:block;font:700 14px "DM Sans",system-ui,sans-serif;opacity:.75}
.pz-banner{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%) scale(.6) rotate(-3deg);opacity:0;pointer-events:none;text-align:center;font:800 clamp(36px,6vw,72px)/1 "Bricolage Grotesque",system-ui,sans-serif;color:#ffd23f;text-shadow:4px 4px 0 #1a1033;transition:.3s cubic-bezier(.3,1.6,.5,1);width:min(900px,92%)}
.pz-banner.show{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(-3deg)}
.pz-banner.fire{color:#ff6b35}
.pz-banner small{display:block;font:700 clamp(15px,2vw,20px) "DM Sans",system-ui,sans-serif;color:#f6efdc;text-shadow:none;background:#2b1a55;border:3px solid #1a1033;border-radius:14px;padding:6px 12px;margin:12px auto 0;width:fit-content}
.pz-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
.pz-flash.go{animation:pz-flash .45s ease-out}
@keyframes pz-flash{0%{opacity:.85;background:#fff}40%{background:#ffd23f}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.pz *{animation:none!important;transition:none!important}}
`

export function createScene(container) {
  if (!document.getElementById('pz-css')) {
    const st = document.createElement('style'); st.id = 'pz-css'; st.textContent = CSS; document.head.appendChild(st)
  }
  const root = document.createElement('div'); root.className = 'pz'
  root.innerHTML = '<canvas></canvas><div class="pz-labels"></div><div class="pz-hud"></div><div class="pz-q"></div><div class="pz-tip"></div><div class="pz-banner"></div><div class="pz-flash"></div>'
  container.appendChild(root)
  const $ = (s) => root.querySelector(s)
  const canvas = $('canvas'), labelsEl = $('.pz-labels'), hud = $('.pz-hud'), qbox = $('.pz-q'), tip = $('.pz-tip'), banner = $('.pz-banner'), flash = $('.pz-flash')

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(C.ink)
  scene.fog = new THREE.Fog(C.ink, 16, 34)
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
  const camBase = new THREE.Vector3(0, 12, 14)
  const camLook = new THREE.Vector3(0, 3.6, 0)
  let camShake = 0

  scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x2a1450, 1.4))
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 10, 6); scene.add(sun)
  const rim = new THREE.DirectionalLight(C.pink, 1.2); rim.position.set(-6, 4, -6); scene.add(rim)
  const flashLight = new THREE.PointLight(C.fire, 0, 12); scene.add(flashLight)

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

  // escenario
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6, 0.6, 48), mat(0x2b1a55)); base.position.y = -0.3; scene.add(base)
    const top = new THREE.Mesh(new THREE.CircleGeometry(5.6, 48), mat(0x3a2470)); top.rotation.x = -Math.PI / 2; top.position.y = 0.005; scene.add(top)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.09, 8, 64), mat(C.lime, 1.4)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; scene.add(ring)
    const inner = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.18, 48), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.5 }))
    inner.rotation.x = -Math.PI / 2; inner.position.y = 0.01; scene.add(inner)
    const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.05, 6), new THREE.MeshBasicMaterial({ color: 0x5b3fa0 }), 140)
    const m4 = new THREE.Matrix4(), rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2)
    for (let i = 0; i < 140; i++) { const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 5.3; m4.makeTranslation(Math.cos(a) * r, 0.012, Math.sin(a) * r).multiply(rot); dots.setMatrixAt(i, m4) }
    scene.add(dots)
    const sg = new THREE.BufferGeometry(), sp = []
    for (let i = 0; i < 500; i++) { const a = rnd(0, Math.PI * 2), r = rnd(13, 28); sp.push(Math.cos(a) * r, rnd(-4, 14), Math.sin(a) * r) }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3))
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.7, fog: false })))
  }

  // ---------------- robots (hechos con código)
  function arm(r, side, shoulder, len, color, hand) {
    const pivot = new THREE.Group(); pivot.position.set(side * shoulder[0], shoulder[1], 0)
    part(pivot, new THREE.CapsuleGeometry(0.08, len, 4, 8), mat(color), [0, -len / 2 - 0.05, 0])
    part(pivot, hand, mat(0xdedede), [0, -len - 0.15, 0])
    r.body.add(pivot)
    return pivot
  }
  function makeRobot(type, color, accent) {
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body)
    const r = { root: g, body, eyes: [], glows: [], top: 2.1, handY: 1.0 }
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
      r.top = 2.25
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
    r.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }))
    r.shadow.rotation.x = -Math.PI / 2
    r.hand = new THREE.Object3D(); r.hand.position.set(0, r.handY + 0.15, 0.72); body.add(r.hand)
    r.phase = rnd(0, 10); r.raise = 0; r.blink = rnd(1, 4)
    scene.add(g); scene.add(r.shadow)
    return r
  }
  function animateRobot(r, t, dt) {
    r.body.position.y = (r.floaty ? 0.25 : 0) + Math.abs(Math.sin(t * 2.4 + r.phase)) * 0.05 + (r.floaty ? Math.sin(t * 2 + r.phase) * 0.08 : 0)
    r.body.rotation.z = Math.sin(t * 1.2 + r.phase) * 0.03
    const idle = Math.sin(t * 2 + r.phase) * 0.08
    r.armL.rotation.x = -r.raise * 1.25 + idle; r.armR.rotation.x = -r.raise * 1.25 - idle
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

  // ---------------- papa
  const potato = new THREE.Group()
  const potatoMat = mat(0xc98a45)
  const pb = part(potato, new THREE.SphereGeometry(0.32, 20, 14), potatoMat, [0, 0, 0], 1.1); pb.scale.set(1.25, 0.9, 0.95)
  for (let i = 0; i < 6; i++) {
    const a = rnd(0, Math.PI * 2), b = rnd(-0.8, 0.8)
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x7a4b1f))
    spot.position.set(Math.cos(a) * 0.36 * Math.cos(b), Math.sin(b) * 0.27, Math.sin(a) * 0.29 * Math.cos(b)); potato.add(spot)
  }
  part(potato, new THREE.CylinderGeometry(0.03, 0.03, 0.22), mat(C.edge), [0.05, 0.36, 0], 0).rotation.z = -0.3
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: C.sun })); spark.position.set(0.1, 0.48, 0); potato.add(spark)
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: C.fire, transparent: true, opacity: 0.45, depthWrite: false })); spark.add(halo)
  potato.scale.setScalar(1.3); potato.visible = false; scene.add(potato)
  const holderRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 32), new THREE.MeshBasicMaterial({ color: C.fire, transparent: true, opacity: 0.8, depthWrite: false }))
  holderRing.rotation.x = -Math.PI / 2; holderRing.visible = false; scene.add(holderRing)
  const COLD = new THREE.Color(0xc98a45), HOT = new THREE.Color(0xff2d1a)
  const pot = { holder: null, flying: false, heat: 0, mode: 'idle', t0: 0, total: 1 }

  // ---------------- partículas
  const bursts = []
  function burst({ at, n = 160, colors = [C.fire, C.sun, C.pink, 0xffffff], speed = 7, up = 4, life = 1.3, size = 0.28, gravity = 9 }) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = [], c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y, at.z], i * 3)
      const th = rnd(0, Math.PI * 2), ph = Math.acos(rnd(-1, 1)), s = rnd(0.3, 1) * speed
      vel.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * s, Math.abs(Math.cos(ph)) * s * 0.6 + rnd(0, up), Math.sin(ph) * Math.sin(th) * s))
      c.set(pick(colors)); col.set([c.r, c.g, c.b], i * 3)
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false })); scene.add(pts)
    bursts.push({ pts, vel, age: 0, life, gravity })
  }
  const shock = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: C.sun, transparent: true, side: THREE.DoubleSide, depthWrite: false }))
  shock.rotation.x = -Math.PI / 2; shock.visible = false; scene.add(shock)

  // ---------------- tweens
  const tweens = new Set()
  const tween = (ms, fn) => new Promise((res) => tweens.add({ t0: performance.now(), ms, fn, res }))

  // ---------------- jugadores
  const bots = new Map() // id -> { robot, label, name, avatar }
  let created = 0
  const v3 = new THREE.Vector3()
  function toScreen(obj, yOff) {
    v3.copy(obj.position); v3.y += yOff; v3.project(camera)
    return { x: (v3.x * 0.5 + 0.5) * root.clientWidth, y: (-v3.y * 0.5 + 0.5) * root.clientHeight }
  }
  function ensure(id, info) {
    let b = bots.get(id)
    if (b) return b
    const i = created++, type = KEYS[i % 4], color = i < 4 ? DESIGNS[type].color : ALT[i % ALT.length]
    const robot = makeRobot(type, color, DESIGNS[type].accent)
    robot.root.position.set(0, 12, 0)
    const label = document.createElement('div'); label.className = 'pz-tag'
    const src = avatarSrc(info?.avatar)
    label.innerHTML = `${src ? `<img src="${src}" alt="">` : ''}<span>${esc(info?.name ?? '?')}</span>`
    labelsEl.appendChild(label)
    b = { robot, label, name: info?.name ?? '?', avatar: info?.avatar, seated: false }
    bots.set(id, b)
    return b
  }

  function seat(ids, ms) {
    const n = ids.length, R = Math.max(RADIUS_MIN, 2.6 + n * 0.16)
    return Promise.all(ids.map((id, i) => {
      const b = bots.get(id); if (!b) return null
      const a = Math.PI / 2 + (i + 0.5) * (Math.PI * 2) / n
      const to = new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R)
      const r = b.robot.root
      if (!b.seated) {
        // entra cayendo desde arriba
        b.seated = true
        r.position.set(to.x, 10, to.z); r.lookAt(0, 10, 0)
        return new Promise((res) => setTimeout(res, i * 110)).then(() => tween(600, (k) => r.position.setY(10 * (1 - k * k))))
      }
      if (!ms) { r.position.copy(to); r.lookAt(0, 0, 0); return null }
      const from = r.position.clone()
      return tween(ms, (k) => { r.position.lerpVectors(from, to, ease(k)); r.lookAt(0, 0, 0) })
    }))
  }

  function setHolder(id) {
    for (const [k, b] of bots) b.robot.raise = k === id ? 1 : 0
    pot.holder = bots.get(id) ?? null
  }

  async function dropTo(id) {
    const b = bots.get(id); if (!b) return
    pot.flying = true; pot.holder = null; potato.visible = true
    for (const x of bots.values()) x.robot.raise = 0
    b.robot.raise = 1
    play('drop')
    const to = new THREE.Vector3()
    await tween(800, (k) => { b.robot.hand.getWorldPosition(to); potato.position.set(to.x, to.y + (1 - ease(k)) * 8, to.z); potato.rotation.x = k * 8 })
    pot.flying = false; setHolder(id)
  }

  async function passTo(fromId, toId) {
    const a = bots.get(fromId), b = bots.get(toId)
    if (!b) return
    if (!a || !potato.visible) return dropTo(toId)
    pot.flying = true; potato.visible = true
    const p0 = new THREE.Vector3(), p1 = new THREE.Vector3()
    a.robot.hand.getWorldPosition(p0)
    a.robot.raise = 0.3
    play('click')
    await tween(560, (k) => {
      b.robot.hand.getWorldPosition(p1)
      potato.position.lerpVectors(p0, p1, k); potato.position.y += Math.sin(k * Math.PI) * 1.6; potato.rotation.z = k * 10
    })
    pot.flying = false; setHolder(toId)
  }

  async function explode(id, seats) {
    const b = bots.get(id)
    if (!b) return seat(seats, 700)
    const r = b.robot, at = new THREE.Vector3()
    r.hand.getWorldPosition(at)
    potato.visible = false; pot.holder = null; pot.heat = 0; pot.mode = 'idle'
    play('boom'); camShake = 0.45
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go')
    flashLight.position.copy(at); flashLight.intensity = 60
    tween(600, (k) => (flashLight.intensity = 60 * (1 - k)))
    burst({ at }); burst({ at, n: 60, colors: [0x444444, 0x777777], speed: 3, up: 3, life: 1.6, size: 0.5, gravity: -1 })
    shock.visible = true; shock.position.set(at.x, 0.05, at.z)
    tween(500, (k) => { shock.scale.setScalar(1 + k * 5); shock.material.opacity = 1 - k }).then(() => (shock.visible = false))
    b.label.classList.add('out')
    const out = r.root.position.clone().setY(0).normalize(), from = r.root.position.clone()
    r.raise = 1
    await tween(1300, (k) => {
      r.root.position.set(from.x + out.x * k * 9, Math.sin(k * Math.PI * 0.9) * 5, from.z + out.z * k * 9)
      r.root.rotation.x += 0.25; r.root.rotation.z += 0.18; r.root.scale.setScalar(1 - k * 0.6)
    })
    r.root.visible = false; r.shadow.visible = false; b.gone = true
    await seat(seats, 700)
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
    qbox.innerHTML = `<div class="pz-who"><span class="pz-dot"></span>Responde ${whoHtml(p.holder)}</div><h2>${esc(q.prompt)}</h2>
      <div class="pz-opts" style="--n:${Math.min(opts.length, 4)}">${opts.map((o, i) => `<div class="pz-opt pz-o${i % 4}"><span class="pz-shape"></span>${esc(o)}</div>`).join('')}</div>
      <div class="pz-bar"><i></i></div>`
    qbox.classList.add('show')
  }
  function showResult(p) {
    const q = p.question; if (!q) return
    if (!qbox.classList.contains('show') || !qbox.querySelector('.pz-opt')) showQuestion({ ...p, question: q })
    const els = qbox.querySelectorAll('.pz-opt'), right = rightOf(q), chosen = idxOf(q, p.pick)
    qbox.querySelector('.pz-opts').classList.add('done')
    els[right]?.classList.add('right')
    if (chosen >= 0 && chosen !== right) els[chosen]?.classList.add('wrong')
    if (chosen >= 0) els[chosen]?.insertAdjacentHTML('beforeend', `<em>${esc(bots.get(p.holder)?.name ?? '')}</em>`)
    const bar = qbox.querySelector('.pz-bar'); if (bar) bar.style.visibility = 'hidden'
    const name = esc(bots.get(p.holder)?.name ?? '')
    qbox.querySelector('.pz-who').innerHTML = p.ok ? `<span class="pz-dot ok"></span>¡${name} acertó! Ahora la pasa` : chosen < 0 ? `<span class="pz-dot"></span>A ${name} se le acabó el tiempo…` : `<span class="pz-dot"></span>${name} falló…`
    play(p.ok ? 'right' : 'wrong')
  }
  const hideQ = () => qbox.classList.remove('show')
  function showTip(p) {
    const names = p.neighbors.map((id) => esc(bots.get(id)?.name ?? '')).join(' o ')
    tip.innerHTML = `${esc(bots.get(p.holder)?.name ?? '')} decide a quién pasarla<small>${p.free ? '¡Rápido, la mecha es secreta!' : `Puede elegir a ${names}`}</small><div class="pz-bar"><i></i></div>`
    tip.classList.add('show')
  }
  const hideTip = () => tip.classList.remove('show')

  let stageDeadline = 0, stageTotal = 1, lastSec = 0
  function startTimer(ms) { stageDeadline = performance.now() + ms; stageTotal = Math.max(1, ms); lastSec = Math.ceil(ms / 1000) }

  // ---------------- estado del servidor -> animaciones
  let lastSeq = -1, first = true, seatsKey = ''
  function update(s) {
    const p = s.pot
    if (!p) return
    const info = new Map(s.players.map((x) => [x.id, x]))
    for (const id of p.seats) ensure(id, info.get(id))
    if (p.boom) ensure(p.boom, info.get(p.boom))
    for (const [id, b] of bots) b.label.classList.toggle('off', info.get(id)?.online === false)
    hud.innerHTML = `<span>${p.free ? 'Sin preguntas: mecha secreta' : `Pregunta ${Math.min(p.qn + (p.stage === 'ask' ? 1 : 0), p.qtotal)}/${p.qtotal}`}</span><span>En pie: ${p.seats.length}</span>`
    if (first) {
      first = false
      seatsKey = p.seats.join()
      seat(p.seats, 0)
      if (p.stage !== 'drop' && p.stage !== 'boom' && p.stage !== 'fly') { potato.visible = true; setHolder(p.holder) }
    }
    if (p.seq === lastSeq) return
    lastSeq = p.seq
    const key = p.seats.join()
    if (p.stage !== 'boom' && key !== seatsKey) { seatsKey = key; seat(p.seats, 600) }
    startTimer(p.leftMs)
    switch (p.stage) {
      case 'drop':
        hideQ(); hideTip()
        pot.mode = p.free ? 'free' : 'idle'; pot.heat = 0; pot.t0 = performance.now()
        dropTo(p.holder)
        break
      case 'ask':
        hideTip()
        if (!pot.flying && pot.holder !== bots.get(p.holder)) { potato.visible = true; setHolder(p.holder) }
        showQuestion(p)
        pot.mode = 'ask'
        play('start')
        break
      case 'result':
        pot.mode = 'idle'; pot.heat = p.ok ? 0.15 : 1
        showResult(p)
        break
      case 'pass':
        setTimeout(hideQ, p.free ? 0 : 200)
        if (!pot.flying && pot.holder !== bots.get(p.holder)) { potato.visible = true; setHolder(p.holder) }
        if (p.free && pot.mode !== 'free') { pot.mode = 'free'; pot.t0 = performance.now() }
        showTip(p)
        break
      case 'fly':
        hideTip()
        passTo(p.from, p.holder)
        break
      case 'boom':
        hideQ(); hideTip()
        seatsKey = key
        explode(p.boom, p.seats)
        break
      case 'intro':
        hideQ(); hideTip()
        say('¡Se acabaron las preguntas!<small>Ahora la mecha es secreta. Pásala rápido.</small>', 'fire', 3000)
        pot.mode = 'free'; pot.t0 = performance.now()
        break
    }
  }

  // ---------------- bucle
  const clock = new THREE.Clock()
  let raf = 0
  function resize() {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h; camera.fov = camera.aspect < 0.8 ? 62 : 42; camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize); resize()
  function frame() {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime, now = performance.now()
    for (const tw of tweens) { const k = Math.min(1, (now - tw.t0) / tw.ms); tw.fn(k); if (k >= 1) { tweens.delete(tw); tw.res() } }
    for (const b of bots.values()) if (!b.gone) animateRobot(b.robot, t, dt)
    // barra de tiempo y calor de la papa
    const left = Math.max(0, stageDeadline - now)
    for (const bar of root.querySelectorAll('.pz-q.show .pz-bar i, .pz-tip.show .pz-bar i')) bar.style.transform = `scaleX(${left / stageTotal})`
    if (pot.mode === 'ask') {
      pot.heat = Math.min(1, 1 - left / stageTotal)
      const s = Math.ceil(left / 1000)
      if (s < lastSec) { lastSec = s; if (s <= 3 && s > 0) play('tick') }
    } else if (pot.mode === 'free') pot.heat = Math.min(0.85, ((now - pot.t0) / 10000) ** 2 + Math.random() * 0.12)
    const h = pot.heat
    potatoMat.color.copy(COLD).lerp(HOT, h)
    potatoMat.emissive.copy(HOT); potatoMat.emissiveIntensity = h * 0.6 * (0.7 + 0.3 * Math.sin(t * (6 + h * 20)))
    halo.scale.setScalar(1 + Math.sin(t * 30) * 0.3)
    if (!pot.flying && pot.holder) {
      pot.holder.robot.hand.getWorldPosition(potato.position)
      const sh = 0.02 + h * h * 0.08
      potato.position.x += rnd(-sh, sh); potato.position.y += rnd(-sh, sh); potato.rotation.y += 0.02
    }
    const hr = pot.holder?.robot
    holderRing.visible = !!hr && potato.visible && !pot.flying
    if (hr) { holderRing.position.set(hr.root.position.x, 0.03, hr.root.position.z); holderRing.scale.setScalar(1 + Math.sin(t * 8) * 0.08) }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.age += dt
      const pa = b.pts.geometry.attributes.position
      for (let k = 0; k < b.vel.length; k++) {
        b.vel[k].y -= b.gravity * dt
        pa.array[k * 3] += b.vel[k].x * dt; pa.array[k * 3 + 1] += b.vel[k].y * dt; pa.array[k * 3 + 2] += b.vel[k].z * dt
        if (pa.array[k * 3 + 1] < 0.02 && b.gravity > 2) { pa.array[k * 3 + 1] = 0.02; b.vel[k].multiplyScalar(0.5); b.vel[k].y *= -0.3 }
      }
      pa.needsUpdate = true
      b.pts.material.opacity = Math.max(0, 1 - b.age / b.life)
      if (b.age > b.life) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bursts.splice(i, 1) }
    }
    camShake *= 0.9
    camera.position.set(camBase.x + Math.sin(t * 0.25) * 0.6 + rnd(-camShake, camShake), camBase.y + rnd(-camShake, camShake), camBase.z + Math.cos(t * 0.2) * 0.3)
    camera.lookAt(camLook)
    for (const [id, b] of bots) {
      const sc = toScreen(b.robot.root, b.robot.top + 0.35)
      b.label.style.transform = `translate(${sc.x}px, ${sc.y}px) translate(-50%, -100%)`
      b.label.classList.toggle('holder', pot.holder === b && potato.visible)
      void id
    }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    update,
    dispose() {
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
      clearTimeout(bannerT)
      renderer.dispose()
      root.remove()
    },
  }
}
