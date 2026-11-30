export type PreviewView = 'full' | 'head' | 'legs'
export type PotatoPreview = { setOutfit: (text: string, view?: PreviewView) => void; dispose: () => void }
export function createPreview(container: HTMLElement): PotatoPreview
