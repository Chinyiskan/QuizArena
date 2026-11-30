# Papa 3D: cómo se generaron los modelos

Solo hace falta si se cambian los assets. Los `.glb` ya están en `public/potato/`.

## Personaje (`char.glb`)

1. Abrir `Animations/Animations.blend` (trae el rig de Auto-Rig Pro con las animaciones y todas las piezas de ropa).
2. Material `Props`: reemplazar el *Diffuse BSDF* por un *Principled BSDF* con la imagen `Color Palette.png` (empaquetada en el .blend). Si no, el exportador descarta las UV y los accesorios salen sin color.
3. Materiales `Stickman`, `Tshirt`, `Pants`: Principled con rugosidad distinta (0.80 / 0.81 / 0.82). Si quedan idénticos, el optimizador los fusiona y ya no se pueden teñir por separado. El color real lo pone el juego (`stickman.js`, textura de 4 tonos generada en código).
4. Exportar glTF: solo huesos de deformación, animaciones como *Actions*, muestreo forzado, `frame_step` 2. Dance recortada a 240 cuadros.
5. Optimizar: `gltf-transform optimize char_raw.glb char.glb --compress meshopt --texture-compress webp --join false --flatten false --instance false --palette false --simplify false`. No unir ni aplanar: el juego enciende y apaga cada pieza por su nombre.

## Bosque (`forest.glb`)

`gltf-transform merge` de los `.gltf` usados (ver lista en `client/src/potato/forest.js`) con `--merge-scenes`, luego `resize` a 512 px y `optimize --compress meshopt --texture-compress webp` con las mismas banderas de arriba.

## Piezas que no se ofrecen

En `shared/outfit.ts`: `Hat_35` (botella, parece de licor), `Glasses_07/08/12` (traen la marca del autor), `Custom_06` (forma ambigua).
