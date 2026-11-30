// Papa 3D: vista previa del personaje en el celular (solo el stickman, sin bosque, para que cargue rápido).
import * as THREE from './vendor/three.module.min.js'
import { loadChar, loadForest, makeStickman } from './stickman.js'

// cámara según lo que se está cambiando: [altura a la que mira, altura de la cámara, distancia]
const VIEWS = { full: [0.92, 1.35, 4.5], head: [1.55, 1.65, 2.5], legs: [0.5, 0.9, 2.8] }

export function createPreview(container) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:pan-y'
  container.appendChild(canvas)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#dff1ff', '#5a7a3a', 1.4))
  const sun = new THREE.DirectionalLight('#fff0d6', 2.4); sun.position.set(2, 5, 4); scene.add(sun)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8fc45a', roughness: 1 }))
  scene.add(ground)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.05, 8, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b6ff3b', emissive: '#b6ff3b', emissiveIntensity: 0.6 }))
  scene.add(rim)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
  let view = VIEWS.full
  const cam = [...view]
  let man = null, pending = '', spin = 0, front = 0, drag = null, dead = false
  loadChar().then((info) => {
    if (dead) return
    man = makeStickman(info, pending); front = 2.6
    scene.add(man.root)
    man.play('Wave', { once: true }); setTimeout(() => man?.anim === 'Wave' && man.play('Idle'), 1400)
    loadForest().catch(() => {}) // de una vez, para que la partida arranque sin esperar
  }).catch((e) => console.error('[papa 3D] vista previa', e))
  const up = () => (drag = null)
  canvas.addEventListener('pointerdown', (e) => { drag = e.clientX; front = 0 })
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
  canvas.addEventListener('pointermove', (e) => { if (drag !== null) { spin += (e.clientX - drag) * 0.012; drag = e.clientX } })
  const clock = new THREE.Clock()
  let raf = 0
  const ro = new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
  })
  ro.observe(container)
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(clock.getDelta(), 0.05)
    if (man) {
      man.update(dt)
      if (drag === null) {
        // tras cada cambio (y mientras se mira de cerca) de frente, para ver la prenda
        if (front > 0 || view !== VIEWS.full) { front -= dt; spin += (Math.round(spin / (2 * Math.PI)) * 2 * Math.PI - spin) * Math.min(1, dt * 7) }
        else spin += dt * 0.35
      }
      man.root.rotation.y = spin
    }
    const k = Math.min(1, dt * 6)
    for (let i = 0; i < 3; i++) cam[i] += (view[i] - cam[i]) * k
    camera.position.set(0, cam[1], cam[2]); camera.lookAt(0, cam[0], 0)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)
  return {
    setOutfit(text, next = 'full') {
      view = VIEWS[next]
      pending = text
      if (!man || text === man.outfit) return
      man.setOutfit(text); front = 2.6
      if (view !== VIEWS.full) return man.play('Idle') // de cerca, celebrar taparía la prenda
      man.play('Cheers', { once: true, fade: 0.1 }); setTimeout(() => man?.anim === 'Cheers' && man.play('Idle'), 1300)
    },
    dispose() {
      dead = true
      cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      man?.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove()
    },
  }
}
