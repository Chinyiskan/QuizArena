// Papa 3D: el estudiante viste a su personaje desde el celular (en el lobby). Se ve en 3D aquí y en la pantalla del profe.
import { useEffect, useRef, useState } from 'react'
import { socket } from '../lib.ts'
import { play } from '../sound.ts'
import { COLORS, SLOTS, outfitToString, parseOutfit, randomOutfit, wear, type Outfit } from '../../../shared/outfit.ts'
import { Back, Next, Shuffle } from '../icons.tsx'
import type { PotatoPreview, PreviewView } from './preview.js'

const SAVED = 'qa-outfit' // el traje se recuerda entre partidas en este celular
const VIEW_OF: Partial<Record<keyof Outfit, PreviewView>> = { f: 'head', g: 'head', h: 'head', p: 'legs', q: 'legs', s: 'legs' }
const ROWS: { k: keyof Outfit; color?: keyof Outfit }[] = [
  { k: 'h' }, { k: 'g' }, { k: 'f' }, { k: 't', color: 'u' }, { k: 'p', color: 'q' }, { k: 's' }, { k: 'w' }, { k: 'c' },
]

function Swatches({ value, onPick, label }: { value: number; onPick: (i: number) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {COLORS.map((c, i) => (
        <button key={c} type="button" role="radio" aria-checked={i === value} aria-label={`${label} ${i + 1}`} onClick={() => (onPick(i), play('pick'))}
          className={`h-7 w-7 rounded-full border-[3px] border-edge transition-transform ${i === value ? 'scale-125 outline-4 outline-offset-1 outline-pink' : ''}`} style={{ background: c }} />
      ))}
    </div>
  )
}

export default function PotatoDresser({ current }: { current?: string }) {
  const [o, setO] = useState<Outfit>(() => {
    try { const saved = localStorage.getItem(SAVED); if (saved) return parseOutfit(saved) } catch {}
    return parseOutfit(current ?? '', randomOutfit())
  })
  const box = useRef<HTMLDivElement>(null)
  const prev = useRef<PotatoPreview | null>(null)
  const [failed, setFailed] = useState(false)
  const text = outfitToString(o)
  const view = useRef<PreviewView>('full') // la cámara se acerca a lo que se está cambiando
  const last = useRef(text)
  last.current = text

  // enviar al servidor (y recordar) cada vez que cambia
  useEffect(() => {
    socket.emit('player:outfit', text)
    try { localStorage.setItem(SAVED, text) } catch {}
    prev.current?.setOutfit(text, view.current)
  }, [text])

  useEffect(() => {
    let dead = false
    import('./preview.js').then((m) => {
      if (dead || !box.current) return
      try { prev.current = m.createPreview(box.current); prev.current.setOutfit(last.current, view.current) } catch { setFailed(true) }
      // la arena 3D se descarga desde el lobby, no cuando arranca la partida
      import('./PotatoStage.tsx').catch(() => {})
      import('./scene.js').catch(() => {})
    }, () => setFailed(true))
    return () => { dead = true; prev.current?.dispose(); prev.current = null }
  }, [])

  const set = (k: keyof Outfit, v: number) => { view.current = VIEW_OF[k] ?? 'full'; setO((x) => wear(x, k, v)) } // los .btn ya suenan solos al tocarlos
  const step = (k: keyof Outfit, d: number) => { const n = SLOTS[k].count; set(k, (o[k] + d + n) % n) }

  return (
    <section className="card space-y-3 bg-paper p-3 text-edge">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-2xl">Viste a tu personaje</h2>
        <button type="button" className="btn btn-cyan !px-3 !py-1.5" onClick={() => { view.current = 'full'; setO(randomOutfit()) }}><Shuffle /> Sorpréndeme</button>
      </div>
      {/* fija arriba al bajar: así se ve el cambio aunque estés eligiendo zapatos */}
      <div ref={box} className="sticky top-2 z-10 h-56 overflow-hidden rounded-2xl border-[3px] border-edge bg-gradient-to-b from-[#9fd8ff] to-[#e9f7d8]">
        {failed && <p className="grid h-full place-items-center p-4 text-center text-sm font-bold">Tu celular no puede mostrar el 3D, pero igual te verás así en la pantalla del profe.</p>}
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-bold uppercase opacity-60">Color</p>
        <Swatches value={o.b} onPick={(i) => set('b', i)} label="Color del cuerpo" />
      </div>
      <div className="divide-y-2 divide-edge/10">
        {ROWS.map(({ k, color }) => {
          const slot = SLOTS[k], v = o[k]
          const shown = slot.none ? (v === 0 ? 'Sin' : `${v}/${slot.count - 1}`) : `${v + 1}/${slot.count}`
          return (
            <div key={k} className="space-y-1.5 py-2">
              <div className="flex items-center gap-2">
                <b className="flex-1 font-display text-lg">{slot.label}</b>
                <button type="button" className="btn !px-3 !py-1" aria-label={`${slot.label}: anterior`} onClick={() => step(k, -1)}><Back /></button>
                <span className="w-14 text-center font-bold tabular-nums">{shown}</span>
                <button type="button" className="btn !px-3 !py-1" aria-label={`${slot.label}: siguiente`} onClick={() => step(k, 1)}><Next /></button>
              </div>
              {k === 'f' && <p className="text-xs font-bold opacity-70">Cambian las cejas; al elegir cara se quitan las gafas.</p>}
              {k === 'c' && v > 0 && <p className="text-xs font-bold opacity-70">Si cambias la cara o la ropa, el disfraz se quita.</p>}
              {color && v > 0 && <Swatches value={o[color]} onPick={(i) => set(color, i)} label={SLOTS[color].label} />}
            </div>
          )
        })}
      </div>
      <p className="text-center text-xs font-bold opacity-60">Mira la pantalla del profe: ahí aparece tu personaje con lo que elijas.</p>
    </section>
  )
}
