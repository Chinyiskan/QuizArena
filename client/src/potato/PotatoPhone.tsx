// Papa 3D en el celular (horizontal): ves la misma escena 3D que el proyector. Si tienes la papa, usas los botones de los lados;
// si se activa y te toca la pregunta, tocas la respuesta en la tarjeta de arriba.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { socket, type LiveView } from '../lib.ts'
import { buzz, play } from '../sound.ts'
import { Avatar } from '../ui.tsx'
import { Flame, Back, Next } from '../icons.tsx'

const PotatoView = lazy(() => import('./PotatoStage.tsx').then((m) => ({ default: m.PotatoView })))
type Pot = NonNullable<LiveView['pot']>

function useLeft(p: Pot, at: number) {
  const [now, setNow] = useState(performance.now())
  useEffect(() => { const t = setInterval(() => setNow(performance.now()), 100); return () => clearInterval(t) }, [])
  const total = p.stage === 'ask' ? 12000 : p.stage === 'pass' ? (p.free ? 2500 : 4000) : 1
  return Math.max(0, Math.min(1, (at + p.leftMs - now) / total))
}

function usePortrait() {
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.innerHeight > window.innerWidth)
  useEffect(() => {
    const f = () => setV(window.innerHeight > window.innerWidth)
    window.addEventListener('resize', f)
    window.addEventListener('orientationchange', f)
    return () => { window.removeEventListener('resize', f); window.removeEventListener('orientationchange', f) }
  }, [])
  return v
}

async function goLandscape() {
  try {
    await document.documentElement.requestFullscreen?.()
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')
  } catch { /* iPhone no deja: se gira a mano */ }
}

export default function PotatoPhone({ s, meId, at }: { s: LiveView; meId: string; at: number }) {
  const p = s.pot!
  const byId = (id?: string) => s.players.find((x) => x.id === id)
  const out = byId(meId)?.out !== undefined
  const mine = p.holder === meId
  const left = useLeft(p, at)
  const portrait = usePortrait()
  const [sentSeq, setSentSeq] = useState(-1)
  const sent = sentSeq === p.seq
  const q = p.question

  const prev = useRef(-1)
  useEffect(() => {
    if (prev.current === p.seq) return
    prev.current = p.seq
    if (mine && (p.stage === 'drop' || p.stage === 'fly')) (buzz([60, 40, 60]), play('drop'))
    if (mine && p.stage === 'ask') buzz([200, 60, 200])
    if (p.stage === 'boom' && p.boom === meId) (play('boom'), buzz([400, 80, 200]))
    if (p.stage === 'boom' && p.hit === meId) (play('wrong'), buzz([250, 60, 120]))
    if (p.stage === 'result' && mine) play(p.ok ? 'right' : 'wrong')
  }, [p.seq])

  const stateRef = useRef({ mine, stage: p.stage, sent, q, seq: p.seq })
  stateRef.current = { mine, stage: p.stage, sent, q, seq: p.seq }
  const answer = (i: number) => {
    const c = stateRef.current
    if (!c.mine || c.stage !== 'ask' || c.sent || !c.q) return
    socket.emit('player:answer', c.q.type === 'tf' ? i === 0 : i)
    setSentSeq(c.seq)
    play('submit')
  }
  const pass = (id: string) => { if (!sent) (socket.emit('player:pass', id), setSentSeq(p.seq), play('click')) }

  const holder = byId(p.holder)
  const canPass = mine && p.stage === 'pass' && !sent
  const nb = p.neighbors
  return (
    <div className="fixed inset-0 z-50 bg-ink">
      <Suspense fallback={<div className="grid h-full place-items-center font-display text-xl text-paper">Cargando la arena 3D…</div>}>
        <PotatoView s={s} phone className="!absolute inset-0" onAnswer={answer} />
      </Suspense>

      {!out && (byId(meId)?.lives ?? 1) > 0 && <div className="pointer-events-none absolute right-2 top-2 rounded-full border-[3px] border-edge bg-ink/80 px-3 py-1 text-sm font-bold text-paper">Vidas: {byId(meId)?.lives ?? 1}</div>}
      {out && <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border-[3px] border-edge bg-ink/80 px-4 py-1 text-sm font-bold text-paper">Ya explotaste: mira cómo termina</div>}
      {mine && p.stage === 'ask' && !sent && <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 animate-pulse rounded-full border-[3px] border-edge bg-fire px-4 py-1 font-display text-lg text-white">¡Se activó! Toca tu respuesta</div>}
      {mine && p.stage === 'ask' && sent && <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border-[3px] border-edge bg-ink/80 px-4 py-1 font-bold text-paper">Respuesta enviada…</div>}
      {!mine && !out && p.stage === 'pass' && holder && <div className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border-[3px] border-edge bg-ink/80 px-3 py-1 text-sm font-bold text-paper"><Avatar value={holder.avatar} size={24} />{holder.name} la tiene</div>}

      {mine && p.stage === 'pass' && (
        <>
          <div className="pointer-events-none absolute bottom-1 left-1/2 w-40 -translate-x-1/2 text-center">
            <div className="font-display text-lg text-white drop-shadow-[0_2px_0_var(--color-edge)]"><Flame className="mr-1 inline" />¡Pásala!</div>
            <div className="h-2 overflow-hidden rounded-full border-2 border-edge bg-white"><div className="h-full origin-left bg-fire" style={{ transform: `scaleX(${left})` }} /></div>
          </div>
          {nb.map((id, i) => {
            const n = byId(id)
            const side = nb.length === 1 ? 'right-3' : i === 0 ? 'left-3' : 'right-3'
            return (
              <button key={id} disabled={!canPass} onClick={() => pass(id)}
                className={`btn absolute bottom-3 ${side} flex !h-20 w-36 items-center justify-center gap-2 !px-2 ${i ? 'btn-cyan' : 'btn-pink'} ${canPass ? '' : 'opacity-50'}`}>
                {i === 0 && nb.length > 1 && <Back />}
                <span className="flex min-w-0 flex-col items-center"><Avatar value={n?.avatar ?? ''} size={36} /><b className="max-w-24 truncate text-sm">{n?.name}</b></span>
                {(i === 1 || nb.length === 1) && <Next />}
              </button>
            )
          })}
        </>
      )}

      {portrait && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-ink/95 p-6 text-center text-paper">
          <div className="space-y-4">
            <div className="mx-auto h-16 w-10 rotate-90 rounded-lg border-4 border-paper" />
            <h1 className="text-3xl">Gira el celular</h1>
            <p className="font-bold opacity-80">La papa se juega en horizontal. Desactiva el bloqueo de rotación si no gira.</p>
            <button className="btn" onClick={goLandscape}>Pantalla completa</button>
          </div>
        </div>
      )}
    </div>
  )
}
