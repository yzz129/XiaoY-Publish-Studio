import { shieldPose } from './shield.js'
import { portrait } from './portrait.js'
import { isPrize, offset, trackHeight, rollDuration, spinProgress } from './run.js'
const icons = {
  ring: '⭕',
  star: '⭐',
  milk: '🥛',
  magnet: '🧲',
  board: '🍃',
  double: '×2',
  jet: '🚀',
  boots: '👟',
}
// Lightweight accessible fallback for browsers with WebGL switched off.
export function fallback(canvas) {
  const ctx = canvas.getContext('2d')
  const patch = document.createElement('canvas')
  patch.width = 92
  patch.height = 84
  const layer = patch.getContext('2d')
  const pixels = layer.createImageData(92, 84)
  for (let i = 0; i < 92 * 84; i++) {
    const c = parseInt(portrait.slice(i * 6, i * 6 + 6), 16)
    pixels.data[i * 4] = c >>> 16
    pixels.data[i * 4 + 1] = (c >>> 8) & 255
    pixels.data[i * 4 + 2] = c & 255
    pixels.data[i * 4 + 3] = 255
  }
  layer.putImageData(pixels, 0, 0)
  const bubble = {}
  let w, h
  function resize(width, height) {
    w = canvas.width = width
    h = canvas.height = height
  }
  function dot(x, y, r, c) {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  function face(x, y, r) {
    dot(x, y, r, '#ffc341')
    for (const i of [-1, 1]) {
      dot(x + r * 0.42 * i, y - r * 0.26, r * 0.2, '#98ab40')
      dot(x + r * 0.42 * i, y - r * 0.26, r * 0.12, '#201925')
    }
    ctx.fillStyle = '#622e1b'
    ctx.fillRect(x - r * 0.27, y + 0.12 * r, 0.54 * r, r * 0.057)
  }
  function render(s) {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#63d4d6'
    ctx.fillRect(0, h * 0.33, w, h * 0.67)
    const k = (z) => 7 / (7 + z),
      sy = (z) => h * (0.29 + 0.42 * k(z)),
      sx = (x, z) => w * (0.5 + x * 0.3 * k(z))
    for (const lane of [-1.5, -0.5, 0.5, 1.5]) {
      ctx.beginPath()
      ctx.moveTo(sx(lane, -3), sy(-3))
      ctx.lineTo(sx(lane, 55), sy(55))
      ctx.strokeStyle = '#fff8cb'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    for (const deck of s.decks) {
      ctx.fillStyle = '#136a88'
      ctx.beginPath()
      for (const side of [-1, 1])
        for (const t of side === -1 ? [-8, 0, 7, 10] : [10, 7, 0, -8]) {
          const z = Math.max(-3, deck.d + t - s.dist)
          ctx.lineTo(sx(deck.lane + side * 0.43, z), sy(z) - h * 0.099 * k(z) * trackHeight(deck, s.dist + z))
        }
      ctx.closePath()
      ctx.fill()
    }
    for (const o of [...s.items].sort((a, b) => b.d - a.d)) {
      if ((o.y > 3.7 && !s.jet) || !o.alive || o.d < s.dist - 0.6) continue
      const z = offset(o, s.dist),
        r = w * 0.116 * k(z),
        x = sx(o.lane, z),
        y = sy(z)
      if (isPrize(o)) {
        ctx.font = r * 1.18 + 'px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillStyle = '#ffc300'
        ctx.fillText(icons[o.type], x, y - r * o.y * 0.85)
      } else {
        face(x, y - r * (o.type === 'high' ? 2.6 : 1), r)
        ctx.font = 'bold ' + r + 'px sans-serif'
        ctx.fillStyle = '#2c1b53'
        ctx.textAlign = 'center'
        ctx.fillText(
          { wall: '×', express: '⚠', low: '↑', high: '↓' }[o.type],
          x,
          y - r * (o.type === 'high' ? 1.84 : 0.27),
        )
      }
    }
    let x = sx(s.x, 0),
      y = sy(0) - h * 0.099 * (s.y + s.elevation + s.lift),
      r = w * (s.rush ? 0.14 : 0.098)
    ctx.save()
    const laugh = s.phase === 'over'
    if (laugh) {
      x += (w * 0.5 - x) * Math.min(1, s.laugh * 3)
      r *= 1 + Math.min(0.45, s.laugh * 1.45)
      y = h * 0.75
    }
    ctx.translate(x, y)
    if (laugh) ctx.rotate(0.14 * Math.sin(s.t * 6) + 0.04 * Math.sin(s.t * 30))
    if (!laugh && s.slide && !s.y) {
      const t = 1 - s.slide / rollDuration
      ctx.translate(0, -r * 0.83)
      ctx.rotate(-2 * Math.PI * t)
      ctx.scale(0.85, 0.62)
      ctx.translate(0, 1.37 * r)
    } else if (s.y && !laugh) {
      ctx.translate(0, -1.37 * r)
      ctx.rotate(2 * Math.PI * spinProgress(s))
      ctx.translate(0, 1.37 * r)
    }
    dot(0, -r, r, '#ffad37')
    dot(0, -r, r * 0.66, '#fff3c5')
    if (laugh || s.rush || s.phase === 'ready') face(0, -2 * r, r * 0.77)
    else {
      dot(0, -2 * r, r * 0.77, '#ffc341')
      dot(0, -1.1 * r, r * 0.72, '#fff4d7')
      ctx.save()
      ctx.beginPath()
      ctx.arc(0, -1.1 * r, r * 0.654, 0, Math.PI * 2)
      ctx.clip()
      ctx.drawImage(patch, -r * 0.72, -r * 1.775, r * 1.44, r * 1.35)
      ctx.restore()
    }
    for (let i of [-1, 1]) dot(r * 0.5 * i, Math.sin(s.t * 15) * r * 0.13 * i, r * 0.22, '#88502f')
    if (laugh) {
      for (let side of [-1, 1])
        dot(r * side * 0.27, -r * (1 + Math.sin(32 * s.t) * 0.082), r * 0.22, '#85512c')
      dot(0, -r * 1.82, r * (0.16 + 0.07 * Math.sin(s.t * 32)), '#592817')
    }
    ctx.restore()
    if (shieldPose(s, bubble)) {
      ctx.save()
      ctx.translate(x, y - r * (s.slide && !s.y ? .87 : 1.3))
      const scale = r / (1 + s.turn * .24)
      ctx.scale(scale * bubble.width * 1.55, scale * bubble.height * 1.57)
      ctx.globalAlpha = bubble.fade
      const film = ctx.createRadialGradient(0, 0, .41, 0, 0, 1)
      film.addColorStop(0, 'rgba(130,252,255,.025)')
      film.addColorStop(.8, 'rgba(70,219,255,.28)')
      film.addColorStop(1, 'rgba(95,251,241,.87)')
      dot(0, 0, 1, film)
      ctx.lineWidth = .035
      ctx.strokeStyle = '#f3ffff'
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(0, 0, .83, 3.66, 4.28)
      ctx.lineWidth = .096
      ctx.lineCap = 'round'
      ctx.stroke()
      dot(-.21,-.81,.047,'white')
      ctx.restore()
    }
  }
  return { resize, render, dispose() {} }
}
