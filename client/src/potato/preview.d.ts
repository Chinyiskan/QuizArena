export type PotatoPreview = { setOutfit: (text: string) => void; readonly ready: boolean; dispose: () => void }
export function createPreview(container: HTMLElement): PotatoPreview
