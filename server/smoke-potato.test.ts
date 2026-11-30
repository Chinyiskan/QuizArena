// Papa 3D contra el servidor vivo: turnos, respuesta oculta, pases solo a vecinos, explosiones, mecha secreta y podio. Uso: pnpm test:live
import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { BASE, H, hostSocket } from './test-auth.ts'

const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json())
const ack = (s: ReturnType<typeof io>, ...a: unknown[]) => new Promise<any>((res) => s.emit(...([a[0], ...a.slice(1), res] as [string, ...unknown[]])))
const questions = [
  ...Array.from({ length: 4 }, (_, i) => ({ id: `m${i}`, type: 'mcq', prompt: `M${i}`, time: 20, points: 1000, data: { options: ['a', 'b', 'c'], correct: 1 } })),
  ...Array.from({ length: 3 }, (_, i) => ({ id: `t${i}`, type: 'tf', prompt: `T${i}`, time: 15, points: 1000, data: { correct: true } })),
  { id: 'o', type: 'open', prompt: 'se salta', time: 20, points: 1000, data: { answers: ['x'] } },
]
const lesson = await post('/api/lessons', { title: 'Papa', emoji: 'flask', questions })
const { pin } = await post('/api/rooms', { lessonId: lesson.id })
const host = hostSocket()
let hs: any
host.on('state', (x) => (hs = x))
assert.ok(await ack(host, 'host:open', pin))
const names = ['Ana', 'Beto', 'Caro', 'Dani']
const wrong = new Set(['Caro', 'Dani']) // Caro y Dani fallan siempre
let asks = 0, passes = 0, leaks = 0, badPass = 0
const socks = names.map((name) => {
  const so = io(BASE)
  let me = ''
  so.on('state', (s: any) => {
    const p = s.pot
    if (!p || p.holder !== me) return
    if (p.stage === 'ask') {
      if (p.question.type === 'mcq' && p.question.data.correct !== -1) leaks++
      asks++
      const ok = !wrong.has(name)
      so.emit('player:answer', p.question.type === 'tf' ? ok : ok ? 1 : 0)
    }
    if (p.stage === 'pass') {
      passes++
      so.emit('player:pass', 'no-es-vecino') // debe ignorarse
      if (p.neighbors.length > 1 && p.neighbors[0] === p.neighbors[1]) badPass++
      setTimeout(() => so.emit('player:pass', p.neighbors[0]), 100)
    }
  })
  return { so, name, set: (id: string) => (me = id) }
})
for (const x of socks) x.set((await ack(x.so, 'player:join', pin, x.name, 'pix:fox', undefined)).id)
host.emit('host:style', pin, 'potato')
await new Promise((r) => setTimeout(r, 200))
assert.equal(hs.style, 'potato')
host.emit('host:next', pin)
await new Promise((r) => setTimeout(r, 300))
assert.equal(hs.phase, 'question')
assert.equal(hs.pot.qtotal, 7, 'solo V/F y opción múltiple')
assert.equal(hs.pot.seats.length, 4)
assert.ok(hs.players.filter((p: any) => !p.bot).slice(0, 4).every((p: any) => p.lives === 2), 'cada jugador empieza con 2 vidas')
const late = io(BASE)
const lateId = (await ack(late, 'player:join', pin, 'Tarde', 'pix:fox', undefined)).id
let sawFree = false, sawHit = false, hitOk = true
for (let i = 0; i < 3000 && hs.phase !== 'podium'; i++) { await new Promise((r) => setTimeout(r, 100)); if (hs.pot?.free) sawFree = true; if (hs.pot?.hit) { sawHit = true; const h = hs.players.find((p: any) => p.id === hs.pot.hit); if (!h || h.out !== undefined || h.lives !== 1 || !hs.pot.seats.includes(h.id)) hitOk = false }; assert.ok(!('fuseAt' in (hs.pot ?? {})), 'la mecha no viaja') }
assert.equal(hs.phase, 'podium', 'la partida termina sola')
assert.ok(sawHit, 'la primera explosión solo quita una vida')
assert.ok(hitOk, 'quien pierde una vida sigue en pie con 1 vida')
assert.equal(leaks, 0, 'la respuesta no viaja mientras se pregunta')
assert.equal(badPass, 0)
const winner = hs.players[0]
assert.ok(winner.out === undefined && winner.lives >= 1, 'el 1.º del podio sigue en pie')
assert.ok(hs.players.find((p: any) => p.id === lateId).out !== undefined, 'el que llegó tarde solo observa')
console.log(`ok papa 3D: ${asks} preguntas respondidas, ${passes} pases, mecha libre: ${sawFree}, ganó ${winner.name}`)
for (const x of [...socks.map((s) => s.so), late, host]) x.close()
