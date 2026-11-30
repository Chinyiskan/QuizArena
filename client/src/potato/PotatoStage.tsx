// Papa 3D en el proyector: la escena 3D (bosque + personajes) se carga aparte (three pesa) solo cuando hace falta.
import { useEffect, useRef, type ReactNode } from 'react'
import type { LiveView } from '../lib.ts'
import type { PotatoScene } from './scene.js'

/** Monta la escena 3D en un contenedor y le pasa cada estado nuevo. */
export function PotatoView({ s, mode = 'game', className = '', phone = false, onAnswer }: { s: LiveView; mode?: 'game' | 'lobby'; className?: string; phone?: boolean; onAnswer?: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const scene = useRef<PotatoScene | null>(null)
  const last = useRef(s)
  last.current = s
  const cb = useRef(onAnswer)
  cb.current = onAnswer
  useEffect(() => {
    let dead = false
    import('./scene.js').then((m) => {
      if (dead || !box.current) return
      scene.current = m.createScene(box.current, { mode, phone, onAnswer: phone ? (i: number) => cb.current?.(i) : null })
      scene.current.update(last.current)
    })
    return () => { dead = true; scene.current?.dispose(); scene.current = null }
  }, [mode, phone])
  useEffect(() => scene.current?.update(s), [s])
  return <div ref={box} className={`relative ${className}`} />
}

/** La partida: escena a pantalla completa con la barra del profe arriba. */
export default function PotatoStage({ s, header }: { s: LiveView; header: ReactNode }) {
  return (
    <div className="fixed inset-0 bg-ink">
      <PotatoView s={s} className="!absolute inset-0" />
      <div className="relative z-10 bg-ink/70 px-4 py-2 backdrop-blur-sm">{header}</div>
    </div>
  )
}
