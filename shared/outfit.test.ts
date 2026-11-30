// Trajes de la papa 3D: lectura tolerante, forma canónica y piezas válidas.
import assert from 'node:assert/strict'
import { DEFAULT, PARTS, SLOTS, meshesOf, outfitToString, parseOutfit, randomOutfit, seedOf, wear } from './outfit.ts'

assert.deepEqual(parseOutfit('basura'), DEFAULT)
assert.deepEqual(parseOutfit(42), DEFAULT)
assert.equal(parseOutfit('h999').h, DEFAULT.h, 'fuera de rango se ignora')
assert.equal(parseOutfit('h3g2').h, 3)
assert.equal(parseOutfit('x'.repeat(200)).b, DEFAULT.b, 'texto largo se ignora')
for (let i = 0; i < 500; i++) {
  const o = randomOutfit(i)
  assert.deepEqual(parseOutfit(outfitToString(o)), o, 'ida y vuelta')
  for (const [k, v] of Object.entries(o)) assert.ok(v >= 0 && v < SLOTS[k as keyof typeof SLOTS].count, k)
  assert.ok(meshesOf(o).every((m) => typeof m === 'string' && m.length > 0))
}
assert.deepEqual(randomOutfit(seedOf('abc')), randomOutfit(seedOf('abc')), 'determinista')
assert.ok(!PARTS.hat.includes('Hat_35' as never) && !PARTS.glasses.includes('Glasses_07' as never))
const covered = { ...DEFAULT, h: PARTS.hat.indexOf('Hat_16' as never) + 1, c: 3 }
assert.deepEqual([wear(covered, 'f', 2).c, wear(covered, 'f', 2).h], [0, 0], 'al elegir cara se destapa')
assert.equal(wear(covered, 'p', 4).c, 0, 'al elegir pantalón se quita el disfraz')
assert.equal(wear(covered, 's', 4).c, 3, 'los zapatos no quitan el disfraz')
assert.equal(wear({ ...covered, h: 1 }, 'f', 2).h, 1, 'los demás sombreros se quedan')
assert.equal(wear({ ...covered, g: 3 }, 'f', 2).g, 0, 'al elegir cara se quitan las gafas')
console.log('ok')
