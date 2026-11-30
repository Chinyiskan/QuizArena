// Papa 3D con bots de prueba: el profe juega solo con su celular contra bots del servidor. Uso: pnpm test:live
import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { BASE, H, hostSocket } from './test-auth.ts'

const post = (p: string, b: unknown) => fetch(BASE + p, { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json())
const ack = (s: ReturnType<typeof io>, ...a: unknown[]) => new Promise<any>((res) => s.emit(...([a[0], ...a.slice(1), res] as [string, ...unknown[]])))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const questions = [
  ...Array.from({ length: 3 }, (_, i) => ({ id: `m${i}`, type: 'mcq', prompt: `M${i}`, time: 20, points: 1000, data: { options: ['a', 'b', 'c'], correct: 2 } })),
  ...Array.from({ length: 3 }, (_, i) => ({ id: `t${i}`, type: 'tf', prompt: `T${i}`, time: 15, points: 1000, data: { correct: false } })),
]
const lesson = await post('/api/lessons', { title: 'Papa bots', emoji: 'flask', questions })
const { pin } = await post('/api/rooms', { lessonId: lesson.id })
const host = hostSocket()
let hs: any
host.on('state', (x) => (hs = x))
assert.ok(await ack(host, 'host:open', pin))
host.emit('host:bots', pin, 3)
await wait(200)
assert.equal(hs.players.filter((p: any) => p.bot).length, 0, 'en estilo clásico no hay bots')
host.emit('host:style', pin, 'potato')
host.emit('host:bots', pin, 4)
await wait(200)
assert.equal(hs.players.filter((p: any) => p.bot).length, 4)
host.emit('host:bots', pin, 99)
await wait(150)
assert.equal(hs.players.filter((p: any) => p.bot).length, 6, 'tope de 6')
host.emit('host:bots', pin, 4)
await wait(150)
assert.equal(hs.players.filter((p: any) => p.bot).length, 4)
// el profe entra desde el celular y siempre acierta
const me = io(BASE)
let myId = ''
me.on('state', (s: any) => {
  const p = s.pot
  if (!p || p.holder !== myId) return
  if (p.stage === 'ask') me.emit('player:answer', p.question.type === 'tf' ? false : 2)
  if (p.stage === 'pass') me.emit('player:pass', p.neighbors[0])
})
myId = (await ack(me, 'player:join', pin, 'Profe', 'pix:fox', undefined)).id
await wait(200)
host.emit('host:next', pin)
let botAnswers = 0, lastSeq = -1
for (let i = 0; i < 3000 && hs.phase !== 'podium'; i++) {
  await wait(100)
  const p = hs.pot
  if (p && p.seq !== lastSeq) { lastSeq = p.seq; if (p.stage === 'result' && hs.players.find((x: any) => x.id === p.holder)?.bot) botAnswers++ }
}
assert.equal(hs.phase, 'podium', 'la partida termina con bots')
assert.ok(botAnswers > 0, 'los bots responden')
host.emit('host:style', pin, 'classic')
await wait(150)
const reps = await fetch(BASE + '/api/reports', { headers: H }).then((r) => r.json())
const rep = (Array.isArray(reps) ? reps : reps.reports ?? []).find((x: any) => x.title === 'Papa bots')
assert.ok(rep, 'hay reporte')
const full = await fetch(BASE + '/api/reports/' + rep.id, { headers: H }).then((r) => r.json())
assert.deepEqual(full.players.map((p: any) => p.name), ['Profe'], 'los bots no salen en el reporte')
console.log(`ok papa 3D con bots: ${botAnswers} respuestas de bots, ganó ${hs.players[0].name}${rep ? ', reporte sin bots' : ''}`)
me.close(); host.close()
