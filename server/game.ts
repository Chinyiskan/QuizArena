import { randomInt, randomUUID } from 'node:crypto'
import type { Server } from 'socket.io'
import { answerLabel, grade, hideAnswer, score, type Lesson, type Question } from '../shared/questions.ts'
import { STEAL_MIN_LEFT, STYLES, bombOver, hideWrong, pickBombs, rollDrop, stealAmount, type Power, type Style } from '../shared/powers.ts'
import { hwRooms, reports } from './db.ts'
import { outfitToString, parseOutfit, randomOutfit, seedOf } from '../shared/outfit.ts'

export type Phase = 'lobby' | 'question' | 'reveal' | 'podium'
export type Mode = 'live' | 'homework'
type Result = { credit: number; gained: number; pick?: string } // pick: texto de lo que respondió (solo si falló; para el panel del profe)
type Player = {
  id: string; name: string; avatar: string; score: number; streak: number; online: boolean
  key?: string // secreta: solo la conoce el celular del jugador; el id es público (va en el ranking) y no basta para reconectarse
  // solo modo tarea: avance propio de cada estudiante
  pos: number // pregunta actual
  awaiting: boolean // ya respondió la actual y ve la retroalimentación
  results: Result[] // results[i] = resultado de la pregunta i (se llena en orden)
  // solo modo en vivo: poder guardado (máx. 1) y poder activado para la pregunta en curso
  power?: Power
  armed?: Power
  out?: number // papa caliente: pregunta en la que explotó (desde ahí, solo observa)
  lastAt?: number // tarea: última actividad (para ver quién lleva rato quieto)
  outfit?: string // papa 3D: traje del personaje (shared/outfit.ts)
  bot?: boolean // papa 3D: jugador de prueba que maneja el servidor (no sale en reportes)
  lives?: number // papa 3D: vidas que le quedan (empieza con 2: aguanta una explosión)
}
type Answer = { value: unknown; at: number; credit: number } // credit: se califica al llegar, así el profe ve bien/mal EN VIVO

type Room = {
  pin: string
  lesson: Lesson
  mode: Mode
  closed: boolean // tarea cerrada por el profe: ya no se aceptan respuestas
  startedAt: number
  reportId?: string // id estable del reporte de esta sala (se actualiza en vez de duplicarse)
  touched: number
  phase: Phase
  index: number
  endsAt: number
  qStart: number // cuándo empezó la pregunta actual (endsAt cambia si el profe da más tiempo)
  players: Map<string, Player>
  answers: Map<string, Answer> // playerId -> respuesta de la pregunta actual
  gained: Map<string, number> // puntos ganados en la pregunta actual (para el reveal)
  credit: Map<string, number> // fracción 0..1 acertada (1 = perfecta, entre 0 y 1 = parcial)
  dist?: number[] // cuántos eligieron cada opción (solo tipos de opciones)
  timer?: NodeJS.Timeout
  // modo automático (en vivo): tras cada reveal avanza solo después de `pauseMs`
  style: Style // clásico, con poderes o papa caliente; se elige en el lobby
  bombs: Set<string> // papa caliente: quién tiene bomba en la pregunta actual. SECRETO: nunca viaja mientras se responde
  booms: string[] // explotaron en este reveal
  defused: string[] // tenían bomba y acertaron
  steals: Map<string, { from: string; amount: number; blocked?: boolean }> // robos de este reveal (ladrón -> víctima)
  hides: Map<string, number[]> // 50/50: opciones ocultas por jugador en la pregunta actual (viajan solo por su canal personal)
  drops: Map<string, Power> // poderes que cayeron en este reveal
  auto: boolean
  pauseMs: number
  autoAt: number
  autoTimer?: NodeJS.Timeout // también la cuenta de la tabla de posiciones
  boardUntil: number // fin de la tabla de posiciones (0 = no se está mostrando); sigue siendo phase 'reveal'
  pot?: Pot // papa 3D: estado de la ronda (solo con style 'potato')
}

// ---------- Papa 3D: la papa pasa de mano en mano; quien la tiene responde ----------
type PotStage = 'drop' | 'ask' | 'result' | 'pass' | 'fly' | 'boom' | 'intro'
type Pot = {
  seats: string[] // en pie, en el orden del círculo
  holder: string
  from?: string // quién la lanzó (para animar el vuelo)
  stage: PotStage
  endsAt: number
  qs: number[] // índices de preguntas rápidas (V/F y opción múltiple) de la lección
  qn: number // cuántas ya se preguntaron
  free: boolean // se acabaron las preguntas: la próxima vez que se active, explota sin pregunta
  fuseAt: number // SECRETO: cuándo explota en modo libre (0 = sin mecha)
  boomPending: boolean // la mecha se acabó mientras volaba: explota al llegar
  pick?: unknown
  ok?: boolean
  boom?: string
  hit?: string // alguien recibió una explosión pero le quedaba otra vida: sigue en pie
  outs: number // cuántos han explotado (para el orden del podio)
  seq: number // cambia en cada etapa: el cliente anima al verlo cambiar
  timer?: NodeJS.Timeout
  fuse?: NodeJS.Timeout
}
const POT_LIVES = 2 // vidas por jugador: la primera explosión solo quita una
const POT = { hit: 2000, drop: 1400, ask: 12000, okShow: 1700, badShow: 2800, pass: 4000, freePass: 2500, fly: 700, boom: 2600, intro: 3200, win: 4500, points: 100 }
// mecha secreta: entre 5 y 12 s (las pruebas automáticas la acortan con PAPA_FUSE_MS=min,rango)
const [FUSE_MIN, FUSE_RANGE] = (process.env.PAPA_FUSE_MS ?? '5000,7000').split(',').map(Number)
export const POT_MIN = 2 // con menos no hay a quién pasarla (lo ideal son 4 o más)

const BOARD_MS = 5000

const rooms = new Map<string, Room>()
let io: Server
// Sal secreta del barajado: con la semilla pública (id de la pregunta) se podía deshacer el barajado y deducir la respuesta.
const SALT = randomUUID()

const newRoom = (pin: string, lesson: Lesson, mode: Mode): Room => ({
  pin, lesson, mode, closed: false, startedAt: Date.now(), touched: Date.now(), phase: 'lobby', index: -1, endsAt: 0, qStart: 0,
  players: new Map(), answers: new Map(), gained: new Map(), credit: new Map(),
  style: 'powers', bombs: new Set(), booms: [], defused: [], steals: new Map(), hides: new Map(), drops: new Map(),
  auto: false, pauseMs: 8000, autoAt: 0, boardUntil: 0,
})

export function initGame(server: Server) {
  io = server
  // las tareas sobreviven a un reinicio del servidor (pueden durar horas o días)
  for (const [pin, body] of hwRooms.all()) {
    try {
      const b = JSON.parse(body)
      const r = newRoom(pin, b.lesson, 'homework')
      r.closed = b.closed
      r.startedAt = b.startedAt ?? r.startedAt
      r.reportId = b.reportId
      for (const p of b.players) r.players.set(p.id, { ...p, online: false })
      rooms.set(pin, r)
    } catch (e) {
      console.error(`[tarea ${pin}] no se pudo cargar, se omite`, e) // una fila dañada no debe impedir que arranque el servidor
    }
  }
}
export const getRoom = (pin: string) => rooms.get(pin)

/** Foto de resultados: una fila por estudiante, una columna por pregunta (null = no participó). */
export function reportOf(r: Room) {
  r.reportId ??= `${r.startedAt.toString(36)}-${r.pin}`
  const qs = r.lesson.questions
  return {
    id: r.reportId,
    at: r.startedAt,
    title: r.lesson.title,
    mode: r.mode,
    closed: r.mode === 'homework' ? r.closed : r.phase === 'podium',
    questions: qs.map((x) => ({ prompt: x.prompt, type: x.type })),
    players: [...r.players.values()]
      .filter((p) => !p.bot) // los bots de prueba no cuentan
      .sort((a, b) => b.score - a.score)
      .map((p) => ({ name: p.name, avatar: p.avatar, score: p.score, results: qs.map((_, i) => p.results[i]?.credit ?? null) })),
  }
}
function saveReport(r: Room) {
  const rep = reportOf(r)
  if (rep.players.some((p) => p.results.some((c) => c !== null))) reports.save(rep) // sin respuestas no hay nada que reportar
}

const persist = (r: Room) => {
  if (r.mode !== 'homework') return
  hwRooms.save(r.pin, JSON.stringify({ lesson: r.lesson, closed: r.closed, startedAt: r.startedAt, reportId: r.reportId, players: [...r.players.values()].map(({ online, ...p }) => p) }))
  saveReport(r) // la tarea queda en Reportes desde la primera respuesta y se va actualizando
}

export function createRoom(lesson: Lesson, mode: Mode = 'live'): string {
  // limpieza: partidas en vivo abandonadas hace más de 12 h
  for (const [k, v] of rooms) if (v.mode === 'live' && Date.now() - v.touched > 12 * 3600e3) closeRoom(k)
  let pin: string
  do pin = String(randomInt(100000, 1000000))
  while (rooms.has(pin))
  const r = newRoom(pin, lesson, mode)
  rooms.set(pin, r)
  persist(r)
  return pin
}

export const listRooms = () =>
  [...rooms.values()].map((r) => ({ pin: r.pin, title: r.lesson.title, mode: r.mode, players: r.players.size, closed: r.closed || r.phase === 'podium' }))

/** ¿Es una reconexión legítima? Hace falta el id Y la clave secreta (las tareas guardadas antes de existir la clave solo traen id). */
export function isReturning(r: Room, id: unknown, key: unknown) {
  const p = typeof id === 'string' ? r.players.get(id) : undefined
  return !!p && (p.key === undefined || p.key === key)
}

/** `id` solo si ya se comprobó con `isReturning`. */
export function addPlayer(room: Room, name: string, avatar: string, id?: string): Player | 'locked' {
  const back = id !== undefined && room.players.get(id)
  if (back) return ((back.key ??= randomUUID()), back) // reconexión
  if (room.mode === 'homework' ? room.closed : room.phase === 'podium') return 'locked' // en vivo: entrada tardía hasta el podio
  const pid = randomUUID()
  const p: Player = { id: pid, key: randomUUID(), name: name.slice(0, 20), avatar, score: 0, streak: 0, online: true, pos: 0, awaiting: false, results: [], lastAt: Date.now(), outfit: outfitToString(randomOutfit(seedOf(pid))) }
  if (room.mode === 'live' && room.style === 'bomb' && room.index >= 0) p.out = room.index // papa caliente ya empezada: entra a observar
  if (room.mode === 'live' && room.style === 'potato' && room.phase !== 'lobby') p.out = 0 // papa 3D ya empezada: entra a observar
  room.players.set(p.id, p)
  persist(room)
  return p
}

const q = (r: Room): Question | undefined => r.lesson.questions[r.index]

/** Estado público (en vivo): nunca incluye la respuesta correcta mientras se responde. */
export function view(r: Room) {
  const cur = q(r)
  // papa caliente: primero los vivos, luego quien explotó más tarde; el puntaje desempata
  const alive = (p: Player) => (r.style === 'bomb' || r.style === 'potato' ? (p.out ?? Infinity) : 0)
  // solo lo público de cada jugador: nada de clave, poderes guardados/activados ni resultados (eso va por el canal personal, `me`)
  const leaderboard = [...r.players.values()]
    .sort((a, b) => alive(b) - alive(a) || b.score - a.score)
    .map(({ id, name, avatar, score, streak, online, out, outfit, bot, lives }) => ({ id, name, avatar, score, streak, online, out, outfit, bot, lives }))
  return {
    mode: 'live' as const,
    pin: r.pin,
    title: r.lesson.title,
    phase: r.phase,
    index: r.index,
    total: r.lesson.questions.length,
    // ms restantes (no un timestamp): el reloj del celular del estudiante no coincide con el del servidor
    leftMs: r.phase === 'question' ? Math.max(0, r.endsAt - Date.now()) : 0,
    question: cur && (r.phase === 'question' ? hideAnswer(cur, SALT) : cur),
    answered: r.answers.size,
    players: leaderboard,
    // en reveal/podio cada jugador ve cuánto ganó y si acertó
    gained: r.phase === 'reveal' ? Object.fromEntries(r.gained) : {},
    credit: r.phase === 'reveal' ? Object.fromEntries(r.credit) : {},
    dist: r.phase === 'reveal' ? r.dist : undefined,
    style: r.style,
    powers: r.style === 'powers',
    bombs: r.style === 'bomb' && r.phase === 'question' ? r.bombs.size : 0, // solo cuántas, nunca quién
    alive: [...r.players.values()].filter((p) => p.out === undefined).length,
    booms: r.phase === 'reveal' ? r.booms : [],
    defused: r.phase === 'reveal' ? r.defused : [],
    steals: r.phase === 'reveal' ? Object.fromEntries(r.steals) : {},
    drops: r.phase === 'reveal' ? Object.fromEntries(r.drops) : {},
    auto: r.auto,
    pauseMs: r.pauseMs,
    // ms restantes para pasar solos a la siguiente (como leftMs: relativo, no un timestamp)
    autoLeftMs: r.phase === 'reveal' && r.auto ? Math.max(0, r.autoAt - Date.now()) : 0,
    // ms restantes de la tabla de posiciones entre el reveal y la siguiente pregunta (0 = no se muestra)
    boardMs: r.phase === 'reveal' ? Math.max(0, r.boardUntil - Date.now()) : 0,
    pot: r.pot && potView(r, r.pot),
  }
}

// ---------- Modo tarea: cada estudiante avanza a su ritmo ----------

/** Vista personal: la solución solo aparece DESPUÉS de que el estudiante respondió esa pregunta. */
export function hwPlayerView(r: Room, p: Player) {
  const total = r.lesson.questions.length
  const stage = p.pos >= total || (r.closed && !p.awaiting) ? ('done' as const) : p.awaiting ? ('feedback' as const) : ('answer' as const)
  const cur = r.lesson.questions[p.pos]
  const answered = p.results.length
  return {
    mode: 'homework' as const,
    title: r.lesson.title,
    total, pos: p.pos, stage, closed: r.closed, score: p.score, streak: p.streak,
    question: stage === 'answer' ? hideAnswer(cur, SALT) : stage === 'feedback' ? cur : undefined,
    result: stage === 'feedback' ? p.results[p.pos] : undefined,
    review: stage === 'done' ? r.lesson.questions.map((x, i) => ({ prompt: x.prompt, credit: p.results[i]?.credit ?? null })) : undefined,
    accuracy: answered ? p.results.reduce((a, x) => a + x.credit, 0) / answered : 0,
  }
}

/** Panel del profe: progreso de cada estudiante y qué preguntas costaron más. */
export function hwHostView(r: Room) {
  const total = r.lesson.questions.length
  const ps = [...r.players.values()]
  const players = ps
    .map((p) => ({
      id: p.id, name: p.name, avatar: p.avatar, score: p.score, online: p.online,
      pos: p.pos, idleMs: p.lastAt ? Date.now() - p.lastAt : null, // relativo, como leftMs: los relojes no coinciden
      answered: p.results.length, finished: p.results.length >= total,
      accuracy: p.results.length ? p.results.reduce((a, x) => a + x.credit, 0) / p.results.length : 0,
    }))
    .sort((a, b) => b.score - a.score)
  const qstats = r.lesson.questions.map((x, i) => {
    const rs = ps.flatMap((p) => (p.results[i] ? [p.results[i].credit] : []))
    // las equivocaciones más repetidas ("flexbox" mal escrito 5 veces, la opción B 7 veces…)
    const wrong = new Map<string, number>()
    for (const p of ps) { const k = p.results[i]?.pick; if (k) wrong.set(k, (wrong.get(k) ?? 0) + 1) }
    return { prompt: x.prompt, answered: rs.length, accuracy: rs.length ? rs.reduce((a, c) => a + c, 0) / rs.length : null, wrong: topWrong(wrong) }
  })
  return { mode: 'homework' as const, pin: r.pin, title: r.lesson.title, total, closed: r.closed, players, qstats, reportId: r.reportId }
}

export function emitHw(r: Room, p?: Player) {
  io.to(`${r.pin}:host`).emit('state', hwHostView(r))
  if (p) io.to(`${r.pin}:p:${p.id}`).emit('hw', hwPlayerView(r, p))
}

export function hwAnswer(r: Room, p: Player, value: unknown) {
  const cur = r.lesson.questions[p.pos]
  if (r.mode !== 'homework' || r.closed || p.awaiting || !cur) return
  const ok = grade(cur, value)
  p.streak = ok === 1 ? p.streak + 1 : 0
  const gained = ok > 0 ? Math.round(score(cur.points, 1, Math.max(0, p.streak - 1)) * ok) : 0 // sin reloj: velocidad máxima
  p.score += gained
  p.results[p.pos] = { credit: ok, gained, pick: ok < 1 ? answerLabel(cur, value) : undefined }
  p.awaiting = true
  p.lastAt = Date.now()
  persist(r)
  emitHw(r, p)
}

export function hwNext(r: Room, p: Player) {
  if (r.mode !== 'homework' || !p.awaiting) return
  p.awaiting = false
  p.pos++
  p.lastAt = Date.now()
  persist(r)
  emitHw(r, p)
}

export function hwLock(r: Room) {
  if (r.mode !== 'homework') return
  r.closed = true
  persist(r)
  for (const p of r.players.values()) emitHw(r, p)
  emitHw(r)
}

/** Lo privado de cada jugador en vivo: su poder, el que activó y si ya respondió esta pregunta (índice, o -1). */
export const meOf = (r: Room, p: Player) => ({ power: p.power, armed: p.armed, answered: r.answers.has(p.id) ? r.index : -1 })

const topWrong = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, n]) => ({ label, n }))

/**
 * Lo que SOLO ve el profe en vivo (canal `pin:host`): quién respondió, cómo le va a cada uno mientras la pregunta sigue abierta
 * y la pregunta CON su solución (a los estudiantes `state` se la oculta). Los estudiantes nunca reciben esto.
 */
export function dashOf(r: Room) {
  const cur = q(r)
  const wrong = new Map<string, number>()
  const credit: Record<string, number> = {}
  const picks: Record<string, string> = {} // qué respondió cada uno (texto, solo donde se lee como frase)
  const secs: Record<string, number> = {} // en cuántos segundos respondió
  for (const [id, a] of r.answers) {
    credit[id] = a.credit
    secs[id] = Math.max(0, Math.round((a.at - r.qStart) / 100) / 10)
    const label = cur ? answerLabel(cur, a.value) : undefined
    if (label) picks[id] = label
    if (label && a.credit < 1) wrong.set(label, (wrong.get(label) ?? 0) + 1)
  }
  return {
    answered: [...r.answers.keys()],
    credit,
    picks,
    secs,
    key: r.phase === 'question' || r.phase === 'reveal' ? cur : undefined,
    dist: cur ? distOf(cur, r.answers) : undefined, // cuántos eligieron cada opción, EN VIVO (a los estudiantes solo les llega al revelar)
    wrong: topWrong(wrong),
    reportId: r.reportId,
  }
}

export function broadcast(r: Room) {
  r.touched = Date.now()
  if (r.mode === 'homework') return void io.to(`${r.pin}:host`).emit('state', hwHostView(r))
  io.to(r.pin).emit('state', view(r))
  if (io.sockets.adapter.rooms.get(`${r.pin}:host`)?.size) io.to(`${r.pin}:host`).emit('dash', dashOf(r))
  for (const p of r.players.values()) io.to(`${r.pin}:p:${p.id}`).emit('me', meOf(r, p)) // 'me' llega después de 'state' (mismo socket, en orden)
}

/** El profe saca a un jugador (nombre ofensivo, bromista). Puede volver a entrar, pero con otro nombre y desde 0. */
export function kick(r: Room, id: string) {
  if (!r.players.delete(id)) return false
  r.answers.delete(id)
  r.bombs.delete(id)
  if (r.pot) potKick(r, r.pot, id)
  r.hides.delete(id)
  persist(r)
  if (r.mode === 'homework') emitHw(r)
  else if (r.phase === 'question' && r.style !== 'potato' && allIn(r)) reveal(r)
  else broadcast(r)
  return true
}

// ---------- Modo en vivo ----------

/** Cuántos eligieron cada opción: mcq/multi por índice; tf como [verdadero, falso]. */
function distOf(q: Question, answers: Map<string, Answer>): number[] | undefined {
  if (q.type !== 'mcq' && q.type !== 'multi' && q.type !== 'tf') return
  const d = q.type === 'tf' ? [0, 0] : q.data.options.map(() => 0)
  for (const { value } of answers.values()) {
    const picks = q.type === 'tf' ? [value === true ? 0 : value === false ? 1 : -1] : [value].flat()
    for (const i of new Set(picks)) if (Number.isInteger(i) && d[i as number] !== undefined) d[i as number]++
  }
  return d
}

function reveal(r: Room) {
  if (r.phase !== 'question') return
  clearTimeout(r.timer)
  const cur = q(r)!
  r.gained.clear()
  r.credit.clear()
  r.drops.clear()
  r.steals.clear()
  r.booms = []
  r.defused = []
  r.dist = distOf(cur, r.answers)
  const leader = [...r.players.values()].sort((a, b) => b.score - a.score)[0] // el 1.º ANTES de esta pregunta (objetivo del robo)
  const leaderScore = leader?.score ?? 0
  const fast = new Set<string>() // acertaron perfecto con tiempo de sobra (condición del robo)
  for (const p of r.players.values()) {
    if (p.out !== undefined) continue // eliminado en papa caliente: solo observa (en el reporte queda "no participó")
    const a = r.answers.get(p.id)
    const ok = a ? a.credit : 0 // ya calificada al llegar
    r.credit.set(p.id, ok)
    p.streak = ok === 1 ? p.streak + 1 : p.armed === 'shield' ? p.streak : 0 // la racha solo sube con respuestas perfectas; el escudo la protege
    const left = a ? (r.endsAt - a.at) / (cur.time * 1000) : 0
    if (ok === 1 && left >= STEAL_MIN_LEFT) fast.add(p.id)
    let pts = ok > 0 ? Math.round(score(cur.points, left, Math.max(0, p.streak - 1)) * ok) : 0 // parcial: proporcional
    if (p.armed === 'x2') pts *= 2
    if (p.armed === 'bet') pts = ok === 1 ? pts * 3 : -Math.min(p.score, cur.points) // apuesta: x3 o pierdes lo que valía (sin bajar de 0)
    p.score += pts
    r.gained.set(p.id, pts)
    p.results[r.index] = { credit: ok, gained: pts }
  }
  // robos: después de sumar, contra el 1.º de antes de la pregunta; el escudo activo del 1.º los bloquea
  for (const p of r.players.values()) {
    if (p.armed !== 'steal' || !leader || p.id === leader.id || !fast.has(p.id)) continue
    if (leader.armed === 'shield') { r.steals.set(p.id, { from: leader.id, amount: 0, blocked: true }); continue }
    const amount = Math.min(stealAmount(leaderScore), leader.score)
    leader.score -= amount
    p.score += amount
    r.gained.set(p.id, (r.gained.get(p.id) ?? 0) + amount)
    r.gained.set(leader.id, (r.gained.get(leader.id) ?? 0) - amount)
    r.steals.set(p.id, { from: leader.id, amount })
  }
  // papa caliente: quien tenía bomba y no acertó perfecto, explota
  for (const id of r.bombs) {
    const p = r.players.get(id)
    if (!p || p.out !== undefined) continue
    if (r.credit.get(id) === 1) r.defused.push(id)
    else (p.out = r.index, r.booms.push(id))
  }
  if (r.style === 'powers' && r.index < r.lesson.questions.length - 1) {
    // reparto de poderes: se rankea con los puntos ya sumados; quien ya guarda uno no recibe otro
    const ranked = [...r.players.values()].sort((a, b) => b.score - a.score)
    ranked.forEach((p, rank) => {
      const drop = !p.power && rollDrop(rank, ranked.length, r.credit.get(p.id) === 1)
      if (drop) (p.power = drop, r.drops.set(p.id, drop))
    })
  }
  r.phase = 'reveal'
  scheduleAuto(r)
  broadcast(r)
}

/** Modo automático: tras el reveal espera exactamente `pauseMs` y avanza solo (luego vienen los 5 s de la tabla de posiciones). */
function scheduleAuto(r: Room) {
  clearTimeout(r.autoTimer)
  if (!r.auto || r.phase !== 'reveal') return
  const ms = r.pauseMs
  r.autoAt = Date.now() + ms
  r.autoTimer = setTimeout(() => next(r), ms)
}

export function setAuto(r: Room, auto: boolean, secs?: number) {
  if (r.mode !== 'live') return
  r.auto = auto
  if (secs !== undefined && Number.isFinite(secs)) r.pauseMs = Math.max(1, Math.min(60, Math.round(secs))) * 1000
  if (r.phase === 'reveal' && !r.boardUntil) auto ? scheduleAuto(r) : clearTimeout(r.autoTimer)
  broadcast(r)
}

export function setStyle(r: Room, style: string) {
  if (r.mode !== 'live' || r.phase !== 'lobby' || !Object.hasOwn(STYLES, style)) return // solo antes de empezar: cambiar las reglas a mitad sería injusto
  r.style = style as Style
  if (r.style !== 'powers') for (const p of r.players.values()) p.power = undefined
  if (r.style !== 'potato') for (const p of r.players.values()) if (p.bot) r.players.delete(p.id) // los bots solo juegan la papa 3D
  broadcast(r)
}

/** Usa el poder guardado en la pregunta en curso (antes de responder). */
export function usePower(r: Room, playerId: string) {
  const p = r.players.get(playerId), cur = q(r)
  if (r.mode !== 'live' || r.style !== 'powers' || r.phase !== 'question' || !p?.power || !cur || r.answers.has(playerId) || p.armed) return
  if (p.power === 'fifty') {
    const hide = cur.type === 'mcq' ? hideWrong(cur.data.options.length, cur.data.correct) : []
    if (!hide.length) return // no aplica a esta pregunta: no se gasta
    r.hides.set(playerId, hide)
    io.to(`${r.pin}:p:${playerId}`).emit('hide', { index: r.index, hide })
  } else p.armed = p.power
  p.power = undefined
  broadcast(r)
}

export const hidesOf = (r: Room, playerId: string) => (r.phase === 'question' ? r.hides.get(playerId) : undefined)

/** "Siguiente" del profe. Un doble clic (o un clic justo cuando avanza el automático) cerraba la pregunta recién abierta. */
export function hostNext(r: Room) {
  const cur = q(r)
  if (r.phase === 'question' && cur && Date.now() - r.qStart < 1500) return
  next(r)
}

/** El profe da más tiempo a la pregunta en curso (máx. 5 min en total desde ahora). */
export function addTime(r: Room, secs: number) {
  if (r.mode !== 'live' || r.phase !== 'question' || r.style === 'potato' || !(secs > 0)) return
  r.endsAt = Math.min(r.endsAt + Math.min(secs, 60) * 1000, Date.now() + 300_000)
  clearTimeout(r.timer)
  r.timer = setTimeout(() => reveal(r), r.endsAt - Date.now() + 300)
  broadcast(r)
}

export function next(r: Room) {
  if (r.mode !== 'live') return
  if (r.style === 'potato') return void (r.phase === 'lobby' && potStart(r)) // la papa 3D avanza sola
  clearTimeout(r.autoTimer)
  if (r.phase === 'question') return reveal(r) // "siguiente" durante la pregunta = cerrar y mostrar
  if (r.phase === 'podium') return
  // entre el reveal y la siguiente pregunta: 5 s de tabla de posiciones (un segundo "siguiente" del profe la salta)
  if (r.phase === 'reveal' && !r.boardUntil && r.index < r.lesson.questions.length - 1) {
    r.boardUntil = Date.now() + BOARD_MS
    r.autoTimer = setTimeout(() => next(r), BOARD_MS)
    return broadcast(r)
  }
  r.boardUntil = 0
  r.index++
  r.answers.clear()
  r.hides.clear()
  r.bombs.clear()
  for (const p of r.players.values()) p.armed = undefined
  const alive = [...r.players.values()].filter((p) => p.out === undefined)
  if (r.index >= r.lesson.questions.length || (r.style === 'bomb' && bombOver(alive.length, r.players.size))) {
    r.phase = 'podium'
    saveReport(r)
  } else {
    r.phase = 'question'
    if (r.style === 'bomb') r.bombs = new Set(pickBombs(alive.map((p) => p.id)))
    const cur = q(r)!
    r.qStart = Date.now()
    r.endsAt = r.qStart + cur.time * 1000
    r.timer = setTimeout(() => reveal(r), cur.time * 1000 + 300) // 300ms de gracia por latencia
  }
  broadcast(r)
}

export function answer(r: Room, playerId: string, value: unknown) {
  if (r.style === 'potato') return potAnswer(r, playerId, value)
  if (r.mode !== 'live' || r.phase !== 'question' || !r.players.has(playerId) || r.answers.has(playerId) || r.players.get(playerId)!.out !== undefined) return
  r.answers.set(playerId, { value, at: Math.min(Date.now(), r.endsAt), credit: grade(q(r)!, value) })
  if (allIn(r)) return reveal(r)
  broadcast(r)
}

/** ¿Ya respondieron todos los que pueden responder (en línea y sin explotar)? */
const allIn = (r: Room) => [...r.players.values()].every((p) => !p.online || p.out !== undefined || r.answers.has(p.id))

export function setOnline(r: Room, playerId: string, online: boolean) {
  const p = r.players.get(playerId)
  if (!p) return
  p.online = online
  // si el único que faltaba se fue, no hay que esperar al reloj
  if (!online && r.mode === 'live' && r.phase === 'question' && r.style !== 'potato' && r.answers.size && allIn(r)) reveal(r)
}

export function closeRoom(pin: string) {
  const r = rooms.get(pin)
  if (r) {
    clearTimeout(r.timer)
    clearTimeout(r.autoTimer)
    clearTimeout(r.pot?.timer)
    clearTimeout(r.pot?.fuse)
    if (r.mode === 'live') saveReport(r) // si el profe termina antes del podio, igual se guarda lo jugado
  }
  rooms.delete(pin)
  hwRooms.remove(pin)
}

// ---------- Papa 3D ----------
const quick = (x: Question) => x.type === 'tf' || x.type === 'mcq'
const pickOne = <T,>(xs: T[]) => xs[randomInt(xs.length)]

function potStart(r: Room) {
  const ids = [...r.players.values()].filter((p) => p.online && p.out === undefined).map((p) => p.id)
  if (ids.length < POT_MIN) return
  for (let i = ids.length - 1; i > 0; i--) { const j = randomInt(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]] }
  for (const p of r.players.values()) if (!ids.includes(p.id)) p.out = 0 // desconectados al empezar: observan
  const qs = r.lesson.questions.flatMap((x, i) => (quick(x) ? [i] : []))
  for (const id of ids) { const pl = r.players.get(id); if (pl) pl.lives = POT_LIVES }
  r.pot = { seats: ids, holder: '', stage: 'drop', endsAt: 0, qs, qn: 0, free: qs.length === 0, fuseAt: 0, boomPending: false, outs: 0, seq: 0 }
  r.phase = 'question'
  r.index = -1
  potDrop(r, r.pot)
}

function potSet(r: Room, pt: Pot, stage: PotStage, ms: number, then: () => void) {
  clearTimeout(pt.timer)
  pt.stage = stage
  pt.seq++
  pt.endsAt = Date.now() + ms
  pt.timer = setTimeout(then, ms)
  broadcast(r)
  botTurn(r, pt)
}

/** Cae una papa nueva sobre alguien al azar. */
function potDrop(r: Room, pt: Pot) {
  pt.holder = pickOne(pt.seats)
  pt.from = undefined
  pt.boom = undefined
  pt.hit = undefined
  potSet(r, pt, 'drop', POT.drop, () => potCaught(r, pt))
}

/** Alguien acaba de recibir la papa: la mecha secreta corre mientras se la pasan. Si ya se acabó, se activa. */
function potCaught(r: Room, pt: Pot) {
  if (!pt.fuseAt) potFuse(r, pt)
  if (pt.boomPending) return potDetonate(r, pt)
  potSet(r, pt, 'pass', pt.free ? POT.freePass : POT.pass, () => potPass(r, pt, pickOne(neighbors(pt))))
}

/** La mecha se acabó en manos de quien la tiene: con preguntas pendientes le toca responder; sin preguntas, BOOM. */
function potDetonate(r: Room, pt: Pot) {
  clearTimeout(pt.fuse)
  pt.fuseAt = 0
  pt.boomPending = false
  if (pt.free || pt.qn >= pt.qs.length) { pt.free = true; return potBoom(r, pt, pt.holder) }
  r.index = pt.qs[pt.qn]
  pt.pick = undefined
  pt.ok = undefined
  r.qStart = Date.now()
  potSet(r, pt, 'ask', POT.ask, () => potResult(r, pt, undefined))
}

function potFuse(r: Room, pt: Pot) {
  clearTimeout(pt.fuse)
  pt.boomPending = false
  const ms = FUSE_MIN + randomInt(FUSE_RANGE)
  pt.fuseAt = Date.now() + ms
  pt.fuse = setTimeout(() => (pt.stage === 'pass' ? potDetonate(r, pt) : (pt.boomPending = true)), ms)
}

const neighbors = (pt: Pot) => {
  const i = pt.seats.indexOf(pt.holder), n = pt.seats.length
  return [...new Set([pt.seats[(i - 1 + n) % n], pt.seats[(i + 1) % n]])].filter((id) => id !== pt.holder)
}

function potAnswer(r: Room, playerId: string, value: unknown) {
  const pt = r.pot
  if (!pt || pt.stage !== 'ask' || playerId !== pt.holder) return
  potResult(r, pt, value)
}

function potResult(r: Room, pt: Pot, value: unknown) {
  const cur = r.lesson.questions[r.index]
  const p = r.players.get(pt.holder)
  let ok = false
  try { ok = value !== undefined && !!cur && grade(cur, value) === 1 } catch { ok = false }
  pt.pick = value
  pt.ok = ok
  pt.qn++
  if (p) {
    p.results[r.index] = { credit: ok ? 1 : 0, gained: ok ? POT.points : 0, pick: !ok && value !== undefined && cur ? answerLabel(cur, value) : undefined }
    if (ok) p.score += POT.points
  }
  potSet(r, pt, 'result', ok ? POT.okShow : POT.badShow, () => {
    if (!ok) return potBoom(r, pt, pt.holder)
    if (pt.qn >= pt.qs.length) { pt.free = true; return potSet(r, pt, 'intro', POT.intro, () => potCaught(r, pt)) } // era la última pregunta
    potCaught(r, pt) // sobrevivió: la papa sigue y la mecha arranca de nuevo
  })
}

/** El que tiene la papa eligió a quién pasarla (solo a sus vecinos). */
export function potChoose(r: Room, playerId: string, target: string) {
  const pt = r.pot
  if (!pt || pt.stage !== 'pass' || playerId !== pt.holder || !neighbors(pt).includes(target)) return
  potPass(r, pt, target)
}

function potPass(r: Room, pt: Pot, target: string | undefined) {
  if (!target) return potBoom(r, pt, pt.holder)
  pt.from = pt.holder
  pt.holder = target
  potSet(r, pt, 'fly', POT.fly, () => potCaught(r, pt))
}

function potBoom(r: Room, pt: Pot, id: string) {
  clearTimeout(pt.fuse)
  pt.fuseAt = 0
  pt.boomPending = false
  const p = r.players.get(id)
  if (p && (p.lives ?? 1) > 1) { // le queda otra vida: la explosión le quita una y sigue en pie
    p.lives = (p.lives ?? POT_LIVES) - 1
    pt.hit = id
    pt.boom = undefined
    return potSet(r, pt, 'boom', POT.hit, () => potDrop(r, pt))
  }
  pt.hit = undefined
  pt.boom = id
  if (p) { p.lives = 0; p.out = ++pt.outs }
  pt.seats = pt.seats.filter((x) => x !== id)
  potSet(r, pt, 'boom', pt.seats.length <= 1 ? POT.boom + POT.win : POT.boom, () => (pt.seats.length <= 1 ? potEnd(r, pt) : potDrop(r, pt))) // el último: tiempo para que el ganador baile
}

function potEnd(r: Room, pt: Pot) {
  clearTimeout(pt.timer)
  clearTimeout(pt.fuse)
  const w = r.players.get(pt.seats[0])
  if (w) w.score += POT.points * 2 // premio al último en pie
  r.phase = 'podium'
  saveReport(r)
  broadcast(r)
}

function potKick(r: Room, pt: Pot, id: string) {
  if (!pt.seats.includes(id)) return
  pt.seats = pt.seats.filter((x) => x !== id)
  if (r.phase !== 'question') return
  if (pt.seats.length <= 1) return potEnd(r, pt)
  if (pt.holder === id && pt.stage !== 'boom') potDrop(r, pt)
}

/** Lo público de la papa: nunca la mecha secreta ni la respuesta mientras se pregunta. */
function potView(r: Room, pt: Pot) {
  const cur = r.lesson.questions[r.index]
  const showQ = (pt.stage === 'ask' || pt.stage === 'result') && cur
  return {
    seats: pt.seats, holder: pt.holder, from: pt.from, stage: pt.stage, seq: pt.seq, free: pt.free,
    leftMs: Math.max(0, pt.endsAt - Date.now()),
    qn: pt.qn, qtotal: pt.qs.length,
    boom: pt.stage === 'boom' ? pt.boom : undefined,
    hit: pt.stage === 'boom' ? pt.hit : undefined,
    neighbors: pt.stage === 'pass' ? neighbors(pt) : [],
    question: showQ ? (pt.stage === 'ask' ? hideAnswer(cur, SALT) : cur) : undefined,
    pick: pt.stage === 'result' ? pt.pick : undefined,
    ok: pt.stage === 'result' ? pt.ok : undefined,
  }
}

/** Papa 3D: el jugador se viste (se valida y se guarda en forma canónica). */
export function setOutfit(r: Room, playerId: string, text: unknown) {
  const p = r.players.get(playerId)
  if (!p || r.mode !== 'live' || typeof text !== 'string') return
  const next = outfitToString(parseOutfit(text, parseOutfit(p.outfit)))
  if (next === p.outfit) return
  p.outfit = next
  broadcast(r)
}

// ---------- Papa 3D: bots de prueba (para que el profe pruebe solo) ----------
const BOT_NAMES = ['Byte', 'Chispa', 'Tuerca', 'Pixel', 'Nano', 'Volt']
const BOT_AVATARS = ['fox', 'cat', 'bear', 'panda', 'frog', 'owl']
export const MAX_BOTS = BOT_NAMES.length

/** Deja exactamente `n` bots en el lobby (0 = quitarlos todos). Solo en vivo, estilo papa 3D, antes de empezar. */
export function setBots(r: Room, n: number) {
  if (r.mode !== 'live' || r.style !== 'potato' || r.phase !== 'lobby' || !Number.isInteger(n)) return
  n = Math.max(0, Math.min(MAX_BOTS, n))
  const bots = [...r.players.values()].filter((p) => p.bot)
  for (const p of bots.slice(n)) r.players.delete(p.id)
  const used = new Set(bots.slice(0, n).map((p) => p.name))
  for (let i = 0; bots.length < n && i < MAX_BOTS; i++) {
    const name = `${BOT_NAMES[i]} (bot)`
    if (used.has(name)) continue
    const p = addPlayer(r, name, `pix:${BOT_AVATARS[i]}`)
    if (p === 'locked') break
    p.bot = true
    bots.push(p)
  }
  broadcast(r)
}

/**
 * Si la papa la tiene un bot, actúa como un estudiante: piensa un rato, acierta ~75 % y la pasa a un vecino al azar.
 * Cada acción revisa que la etapa siga siendo la misma (seq) antes de hacer algo.
 */
function botTurn(r: Room, pt: Pot) {
  const p = r.players.get(pt.holder)
  if (!p?.bot) return
  const seq = pt.seq
  const still = () => r.pot === pt && pt.seq === seq
  if (pt.stage === 'ask') {
    const cur = r.lesson.questions[r.index]
    setTimeout(() => {
      if (!still() || !cur) return
      const ok = Math.random() < 0.75
      let value: unknown
      if (cur.type === 'tf') value = ok ? cur.data.correct : !cur.data.correct
      else if (cur.type === 'mcq') {
        const wrong = cur.data.options.map((_, i) => i).filter((i) => i !== cur.data.correct)
        value = ok || !wrong.length ? cur.data.correct : pickOne(wrong)
      }
      potAnswer(r, p.id, value)
    }, 1500 + randomInt(4500))
  }
  if (pt.stage === 'pass') {
    setTimeout(() => { if (still()) potChoose(r, p.id, pickOne(neighbors(pt))) }, 400 + randomInt(1400))
  }
}
