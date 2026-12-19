export type Point = { x: number; y: number }
export const filters = [
  'Original',
  'Clean paper',
  'Ink boost',
  'Black & white',
  'Natural color',
  'Grayscale',
  'Receipt',
]
export function detect(ctx: CanvasRenderingContext2D) {
  const { width: w, height: h } = ctx.canvas
  const { data } = ctx.getImageData(0, 0, w, h)
  const lum = (x: number, y: number) => data[(y * w + x) * 4 + 1]
  const floor = Math.max(
    95,
    (lum(1, 1) + lum(w - 2, 1) + lum(w - 2, h - 2) + lum(1, h - 2)) / 4 + 34,
  )
  const pts = [
    { x: w, y: h },
    { x: 0, y: h },
    { x: 0, y: 0 },
    { x: w, y: 0 },
  ]
  let sharp = 0,
    n = 0
  for (let y = 2; y < h - 3; y += 4)
    for (let x = 2; x < w - 3; x += 4) {
      const v = lum(x, y)
      if (Math.abs(v - lum(x + 2, y)) > 30) sharp++
      if (v < floor || lum(x, y + 2) < floor) continue
      n++
      if (x + y < pts[0].x + pts[0].y) pts[0] = { x, y }
      if (x - y > pts[1].x - pts[1].y) pts[1] = { x, y }
      if (x + y > pts[2].x + pts[2].y) pts[2] = { x, y }
      if (y - x > pts[3].y - pts[3].x) pts[3] = { x, y }
    }
  return {
    blur: sharp < (w * h) / 20000,
    pts:
      n * 16 > w * h * 0.15 && valid(pts)
        ? pts
        : [
            { x: 0, y: 0 },
            { x: w, y: 0 },
            { x: w, y: h },
            { x: 0, y: h },
          ],
  }
}
export function valid(p: Point[]) {
  return p.every((a, i) => {
    const b = p[(i + 1) % 4],
      c = p[(i + 2) % 4]
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 100
  })
}
// Inverse projective map from a unit square to the four paper corners.
export function rectify(
  ctx: CanvasRenderingContext2D,
  p: Point[],
  filter: number,
  quality: number,
) {
  if (!valid(p)) throw Error('Move the corners apart without crossing them.')
  const [a, b, c, d] = p
  const dist = (u: Point, v: Point) => Math.hypot(u.x - v.x, u.y - v.y)
  const out = document.createElement('canvas')
  const w = (out.width = Math.round(Math.max(dist(a, b), dist(c, d))))
  const h = (out.height = Math.round(Math.max(dist(a, d), dist(c, b))))
  const dest = out.getContext('2d')!,
    frame = dest.createImageData(w, h)
  const src = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const dx = b.x - c.x,
    dy = b.y - c.y,
    ex = d.x - c.x,
    ey = d.y - c.y
  const sx = a.x - b.x + c.x - d.x,
    sy = a.y - b.y + c.y - d.y,
    den = dx * ey - ex * dy
  const g = (sx * ey - sy * ex) / den,
    k = (dx * sy - dy * sx) / den
  const clamp = (v: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(v)))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h,
        z = 1 + g * u + k * v
      const ix = clamp((a.x * (1 - u - v) + b.x * (1 + g) * u + d.x * (1 + k) * v) / z, src.width)
      const iy = clamp((a.y * (1 - u - v) + b.y * (1 + g) * u + d.y * (1 + k) * v) / z, src.height)
      const i = 4 * (iy * src.width + ix),
        j = 4 * (y * w + x)
      const lum = 0.3 * src.data[i] + 0.59 * src.data[i + 1] + 0.11 * src.data[i + 2]
      let bg = 180
      if (filter === 1 || filter === 6) {
        for (const offset of [-24, 24, -12, 12])
          bg = Math.max(bg, src.data[4 * (iy * src.width + clamp(ix + offset, src.width)) + 1])
      }
      for (let t = 0; t < 3; t++) {
        const q = src.data[i + t]
        frame.data[j + t] =
          filter === 1
            ? ((q * 255) / bg - 135) * 1.45 + 135
            : filter === 2
              ? (q - 145) * 1.8 + 130
              : filter === 3
                ? lum > 150
                  ? 255
                  : 0
                : filter === 4
                  ? (q - 110) * 1.14 + 119
                  : filter === 5
                    ? lum
                    : filter === 6
                      ? lum / bg > 0.74
                        ? 255
                        : 0
                      : q
      }
      frame.data[j + 3] = 255
    }
  dest.putImageData(frame, 0, 0)
  return out.toDataURL('image/jpeg', quality)
}
