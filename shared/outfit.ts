// Papa 3D: traje del personaje (stickman). Lógica pura: la usan el servidor (validar) y el cliente (editor y escena 3D).
// Se guarda como texto corto, p. ej. "b3f1h12g0t2u4p1q7s5w0c0": letra = pieza, número = opción.

/** Nombres de las mallas dentro de public/potato/char.glb. 0 = sin pieza; 1..n = la pieza n-1 de la lista. */
const range = (prefix: string, from: number, to: number, skip: number[] = [], pad = 2) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((n) => !skip.includes(n)).map((n) => `${prefix}${String(n).padStart(pad, '0')}`)

export const PARTS = {
  // Hat_35 (botella) fuera: parece de licor
  hat: range('Hat_', 1, 34),
  // Glasses_07/08/12 fuera: traen la marca del autor del modelo
  glasses: range('Glasses_', 1, 20, [7, 8, 12]),
  top: [...range('Top_', 1, 4), ...range('Tshirt_', 5, 8, [], 1)],
  pants: range('Pants_', 1, 9),
  shoes: range('Shoes_', 1, 28),
  gloves: range('Gloves_', 1, 14),
  // Custom_06 fuera: forma ambigua
  costume: range('Custom_', 1, 10, [6]),
  face: [...range('Face_', 1, 6), 'Face_0'],
} as const

/** Colores de cuerpo, camiseta y pantalón (los de QuizArena + algunos neutros). */
export const COLORS = ['#ff4fa3', '#36e2ff', '#b6ff3b', '#ffd23f', '#9b6bff', '#ff6b35', '#f6efdc', '#3b3552', '#4f8bff', '#2ec4a0', '#e8b38a', '#8a5a3c']

export type Outfit = {
  b: number // color del cuerpo
  f: number // cara (0..)
  h: number // sombrero (0 = sin)
  g: number // gafas
  t: number // camiseta
  u: number // color de camiseta
  p: number // pantalón
  q: number // color de pantalón
  s: number // zapatos
  w: number // guantes
  c: number // disfraz
}

/** Qué pieza controla cada letra y cuántas opciones tiene (las de pieza cuentan el "sin"). */
export const SLOTS: Record<keyof Outfit, { label: string; count: number; color?: boolean; none?: boolean }> = {
  b: { label: 'Color', count: COLORS.length, color: true },
  f: { label: 'Cara', count: PARTS.face.length - 1 }, // la última (Face_0) es la cara vacía: no se ofrece
  h: { label: 'Sombrero', count: PARTS.hat.length + 1, none: true },
  g: { label: 'Gafas', count: PARTS.glasses.length + 1, none: true },
  t: { label: 'Camiseta', count: PARTS.top.length + 1, none: true },
  u: { label: 'Color camiseta', count: COLORS.length, color: true },
  p: { label: 'Pantalón', count: PARTS.pants.length + 1, none: true },
  q: { label: 'Color pantalón', count: COLORS.length, color: true },
  s: { label: 'Zapatos', count: PARTS.shoes.length + 1, none: true },
  w: { label: 'Guantes', count: PARTS.gloves.length + 1, none: true },
  c: { label: 'Disfraz', count: PARTS.costume.length + 1, none: true },
}
const KEYS = Object.keys(SLOTS) as (keyof Outfit)[]

export const outfitToString = (o: Outfit) => KEYS.map((k) => `${k}${o[k]}`).join('')

/** Lee un traje; lo que falte o se salga de rango toma el valor por defecto. Nunca lanza. */
export function parseOutfit(text: unknown, fallback: Outfit = DEFAULT): Outfit {
  const o = { ...fallback }
  if (typeof text !== 'string' || text.length > 80) return o
  for (const [, k, n] of text.matchAll(/([a-z])(\d{1,3})/g)) {
    const slot = SLOTS[k as keyof Outfit]
    if (slot && +n < slot.count) o[k as keyof Outfit] = +n
  }
  return o
}

export const DEFAULT: Outfit = { b: 1, f: 0, h: 0, g: 0, t: 1, u: 0, p: 1, q: 7, s: 1, w: 0, c: 0 }

/** Traje al azar (determinista con `seed`): así cada jugador se ve distinto aunque no se vista. */
export function randomOutfit(seed = Math.random() * 2 ** 32): Outfit {
  let a = seed >>> 0
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const pick = (n: number) => Math.floor(rnd() * n)
  const maybe = (p: number, n: number) => (rnd() < p ? 1 + pick(n) : 0)
  return {
    b: pick(COLORS.length), f: pick(PARTS.face.length - 1), // sin la cara vacía al azar
    h: maybe(0.75, PARTS.hat.length), g: maybe(0.3, PARTS.glasses.length),
    t: maybe(0.85, PARTS.top.length), u: pick(COLORS.length),
    p: maybe(0.85, PARTS.pants.length), q: pick(COLORS.length),
    s: maybe(0.9, PARTS.shoes.length), w: maybe(0.12, PARTS.gloves.length),
    c: maybe(0.07, PARTS.costume.length),
  }
}

/** Cambia una pieza y quita lo que la taparía: el disfraz (cara y ropa), la bolsa de papel y las gafas (cara). */
export function wear(o: Outfit, k: keyof Outfit, v: number): Outfit {
  const next = { ...o, [k]: v }
  if ('ftupq'.includes(k)) next.c = 0
  if (k === 'f') next.g = 0 // las gafas tapan las cejas, que es lo que cambia entre caras
  if (k === 'f' && PARTS.hat[next.h - 1] === 'Hat_16') next.h = 0
  return next
}

/** Semilla estable a partir de un texto (el id del jugador). */
export const seedOf = (s: string) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7)

/** Mallas visibles para un traje (nombres de nodos de char.glb). */
export function meshesOf(o: Outfit): string[] {
  const on = (list: readonly string[], i: number) => (i > 0 ? [list[i - 1]] : [])
  return ['Stickman', PARTS.face[o.f] ?? PARTS.face[0], ...on(PARTS.hat, o.h), ...on(PARTS.glasses, o.g), ...on(PARTS.top, o.t), ...on(PARTS.pants, o.p), ...on(PARTS.shoes, o.s), ...on(PARTS.gloves, o.w), ...on(PARTS.costume, o.c)]
}
