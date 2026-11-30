import type { LiveView } from '../lib.ts'
export type PotatoScene = { update: (s: LiveView) => void; dispose: () => void }
export function createScene(container: HTMLElement, opts?: { mode?: 'game' | 'lobby'; phone?: boolean; onAnswer?: ((i: number) => void) | null }): PotatoScene
