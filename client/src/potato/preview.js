// Papa 3D: vista previa del personaje en el celular (solo el stickman, sin bosque, para que cargue rápido).
import * as THREE from './vendor/three.module.min.js'
import { loadChar, makeStickman } from './stickman.js'

export function createPreview(container) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:pan-y'
  container.appendChild(canvas)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#dff1ff', '#5a7a3a', 1.4))
  const sun = new THREE.DirectionalLight('#fff0d6', 2.4); sun.position.set(2, 5, 4); sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 }); scene.add(sun)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8fc45a', roughness: 1 }))
  ground.receiveShadow = true; scene.add(ground)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.05, 8, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b6ff3b', emissive: '#b6ff3b', emissiveIntensity: 0.6 }))
  scene.add(rim)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
  camera.position.set(0, 1.35, 4.5); camera.lookAt(0, 0.92, 0)
  let man = null, pending = '', spin = 0, front = 0,  drag = null, info = null
  loadChar().then((i) => {
    info = i
    man = makeStickman(i, pending); front = 2.6
    scene.add(man.root)
    man.play('Wave', { once: true }); setTimeout(() => man?.anim === 'Wave' && man.play('Idle'), 1400)
  }).catch((e) => console.error('[papa 3D] vista previa', e))
  canvas.addEventListener('pointerdown', (e) => { drag = e.clientX; front = 0 })
  addEventListener('pointerup', () => (drag = null))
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
        if (front > 0) { front -= dt; spin += (Math.round(spin / (2 * Math.PI)) * 2 * Math.PI - spin) * Math.min(1, dt * 7) } // tras cada cambio, de frente para ver la prenda
        else spin += dt * 0.35
      }
      man.root.rotation.y = spin
    }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)
  return {
    setOutfit(text) {
      pending = text
      if (!man || text === man.outfit) return
      man.setOutfit(text); front = 2.6
      man.play('Cheers', { once: true, fade: 0.1 }); setTimeout(() => man?.anim === 'Cheers' && man.play('Idle'), 1300)
    },
    get ready() { return !!info },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); man?.dispose(); renderer.dispose(); canvas.remove() },
  }
}
