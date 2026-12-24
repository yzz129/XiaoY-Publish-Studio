import { shield } from './shield.js'
import { offset, isPrize, spinProgress } from './run.js'
import { shapes } from './shapes.js'
const yellow = 0xffbd35,
  white = 0xfff9e9,
  coral = 0xff5a58,
  blue = 0x216ad1,
  rose = 0xff7496,
  navy = 0x164065
const floorMod = (a, n) => a - n * Math.floor(a / n)
export function createWorld(T, renderer) {
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(65, 0.56, 0.1, 85)
  scene.fog = new T.Fog(0xa2eaff, 13, 53)
  const hemi = new T.HemisphereLight(0xfffaff, 0xffdaae, 1.79)
  const key = new T.DirectionalLight(0xfff6e7, 2.12),
    rim = new T.DirectionalLight(0xe3f5ff, 1.9)
  key.position.set(-4, 9, 4)
  rim.position.set(3, 4, -6)
  scene.add(hemi, key, rim)
  const {
    box,
    tube,
    ball,
    glow,
    sparks,
    badge,
    hero,
    pear,
    face,
    group,
    end,
    gold,
    begin,
    finish,
    dispose,
    shadow,
  } = shapes(T, scene)
  const bubble = shield(T, scene)
  let aspect = 0.56
  function resize(w, h) {
    aspect = w / h
    cam.aspect = aspect
    cam.fov = Math.min(83, Math.max(50, (Math.atan(0.355 / aspect) * 360) / Math.PI))
    cam.updateProjectionMatrix()
  }
  function milk(x, y, z, sz) {
    group(x, y, z, sz)
    tube(white, 0, 0, 0, 0.22, 0.48, 0.22)
    ball(white, 0, 0.196, 0, 0.22, 0.137, 0.22)
    tube(0xffffff, 0, 0.276, 0, 0.132, 0.145, 0.132)
    tube(blue, 0, 0.37, 0, 0.165, 0.095, 0.165)
    tube(0x47c8e6, 0, -0.03, 0, 0.224, 0.228, 0.224)
    ball(white, 0, -0.03, 0.217, 0.098, 0.099, 0.024)
    end()
  }
  function leaf(x, y, z, size) {
    group(x, y, z, size)
    ball(0x006e75, 0, 0, 0, 0.65, 0.083, 0.82)
    ball(0x59e784, 0, 0.065, 0, 0.643, 0.068, 0.8)
    for (const side of [-1, 1]) {
      box(0xbffc8d, side * 0.22, 0.128, -0.11, 0.045, 0.012, 0.54, 0, -side * 0.62)
      ball(0xff8298, side * 0.09, 0.205, 0.55, 0.076, 0.145, 0.075, 0, 0, -0.55 * side)
    }
    ball(0xffdb67, 0, 0.225, 0.56, 0.075)
    end()
  }
  function jets(t, fire) {
    for (const dir of [-1, 1]) {
      group((fire ? 0.367 : 0.26) * dir, 0, 0, fire ? 0.612 : 0.73, 0.93, 0.73, 0, 0, -dir * 0.15)
      if (fire) box(0x14668a, -0.153 * dir, 0.016, -0.092, 0.448, 0.177, 0.381)
      milk(0, 0, 0, 1)
      tube(0x30315a, 0, -0.29, 0, 0.164, 0.14, 0.164)
      glow(0xff9947, 0, -0.414, 0, 0.125, fire ? 0.33 + 0.055 * Math.sin(t * 23) : 0.16, 0.125)
      glow(0xffffa5, 0, -0.434, 0.05, 0.095, 0.164, 0.09)
      end()
    }
  }
  function prize(s, type, x, y, z) {
    shadow(x, z, 1.18, 0.8)
    group(x, y + 0.102 * Math.cos(s.t * 5), z, 1, 1, 1, 0, 0.38 * Math.sin(s.t * 3))
    if (type === 'milk') milk(0, 0, 0, 1.63)
    if (type === 'jet') jets(s.t, false)
    if (type === 'board') {
      group(0, 0, 0, 0.78, 0.78, 0.78, 0.79)
      leaf(0, 0, 0, 1)
      end()
    }
    if (type === 'double') {
      for (const i of [-1, 1]) {
        gold(0xfb7846, 0.19 * i, i * 0.11, 0.09 * i, 0.29)
        gold(0xffed5b, 0.19 * i, i * 0.11, 0.09 * i + 0.068, 0.234)
      }
    }
    if (type === 'magnet') {
      for (let j = 0; j < 11; j++) {
        const a = (j * Math.PI) / 10
        ball(j < 5 ? 0xff4257 : 0x346dff, 0.293 * Math.cos(a), 0.28 * Math.sin(a), 0, 0.122)
      }
      for (const i of [-1, 1]) {
        box(i > 0 ? 0xff4257 : 0x346dff, 0.29 * i, -0.09, 0, 0.219, 0.25, 0.215)
        box(white, 0.29 * i, -0.258, 0, 0.225, 0.123, 0.221)
      }
    }
    if (type === 'boots') {
      for (const i of [-1, 1]) {
        group(i * 0.207, 0, 0, 1, 1, 1, 0, i * 0.48, 0.12 * i)
        tube(0xef4254, 0, 0.09, 0, 0.15, 0.34, 0.15)
        tube(white, 0, 0.266, 0, 0.163, 0.081, 0.163)
        ball(0xff6f57, 0, -0.032, 0.105, 0.166, 0.146, 0.263)
        ball(white, 0, -0.137, 0.092, 0.174, 0.044, 0.277)
        for (let j = 0; j < 3; j++) tube(yellow, 0, -0.204 - j * 0.065, 0.05, 0.112, 0.032, 0.112)
        end()
      }
    }
    for (let j = 0; j < 5; j++) {
      const a = s.t * 3 + j * 1.257
      sparks(white, 0.56 * Math.cos(a), 0.5 * Math.sin(a), 0.2 * Math.sin(a * 2), 0.034, 0.066, 0.034)
    }
    end()
  }
  function train(s, deck) {
    const z = s.dist - deck.d
    if (z < -48 || z > 15) return
    group(1.7 * deck.lane, 0, z)
    box(0x194473, 0, 0.84, -3.5, 1.49, 1.32, 7)
    box(0x14a3b8, 0, 0.41, -3.5, 1.55, 0.44, 7)
    box(0x036789, 0, 1.58, -3.5, 1.55, 0.23, 7)
    box(0x43d7d5, 0, 1.727, -3.5, 1.57, 0.106, 7)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const zz = -0.75 - 1.36 * i
        box(0x70cfe8, side * 0.75, 1.05, zz, 0.026, 0.635, 1.07)
        box(0xe5faff, side * 0.774, 1.28, zz, 0.024, 0.1, 1.07)
        if (i % 2 === 0) ball(navy, side * 0.634, 0.204, zz, 0.164, 0.218, 0.218)
      }
      box(white, side * 0.683, 1.791, -3.5, 0.085, 0.038, 7)
    }
    for (const len of [8, -3]) {
      const ang = Math.atan(1.78 / len),
        span = Math.hypot(1.78, len)
      group(0, 0.89, len > 0 ? 4 : -8.5, 1, 1, 1, ang)
      box(0x14658a, 0, -0.09, 0, 1.56, 0.18, span)
      box(0x1aa9be, 0, 0, 0, 1.4, 0.025, span)
      for (const i of [-1, 1]) {
        box(0xffc656, i * 0.716, 0.019, 0, 0.11, 0.048, span)
        for (let k = -1; k <= 1; k++)
          box(0xffffdc, 0.212 * i, 0.03, (k * span) / 3, 0.54, 0.018, 0.12, 0, -i * 0.63)
      }
      end()
    }
    end()
  }
  function express(s) {
    box(0x202452, 0, 0.88, -1.15, 1.44, 1.48, 3.17)
    box(0xe04f70, 0, 1.33, -1.15, 1.46, 1.39, 3.17)
    box(0xff9957, 0, 0.75, 0.22, 1.484, 0.42, 0.71)
    box(navy, 0, 1.405, 0.435, 1.344, 0.837, 0.066)
    ball(yellow, 0, 1.39, 0.466, 0.407, 0.408, 0.137)
    face(0, 1.498, 0.58, 0.353)
    ball(white, 0, 2.02, -1.138, 0.741, 0.172, 1.613)
    for (const i of [-1, 1]) {
      badge(white, 0, 0.777, 0.588, 0.48, 0.084, 0.036, 0, 0, 0.785 * i)
      glow(Math.cos(17 * s.t) > 0 ? 0xffed65 : white, i * 0.514, 0.74, 0.59, 0.138, 0.138, 0.038)
      for (let j = 0; j < 3; j++) box(0x73c9ee, i * 0.74, 1.426, -0.23 - j * 0.93, 0.049, 0.678, 0.67)
      ball(navy, i * 0.508, 0.215, 0.06, 0.159, 0.219, 0.39)
      tube(0xffac31, i * 0.346, 2.254, -0.21, 0.119, 0.406, 0.119)
      ball(coral, i * 0.346, 2.485, -0.21, 0.15)
    }
  }
  function waterfront(s, side, k, z, district) {
    const t = s.t,
      a = k * 2.45 + side,
      wave = Math.sin(t * 2 + a),
      close = z > -24
    group(side * 5.45, 0, z, 1, 1, 1, 0, -side * 0.63)
    if (district === 1) {
      // Upside-down blueberry ferry terminals suspended from a light rail.
      const h = 4.66 + Math.cos(a) * 1.16 + wave * 0.21
      box(0x443580, 0, h, 0, 4.48, 2.32, 4.43)
      box(0x7774da, 0, h - 1.1, 0, 4.56, 0.294, 4.59)
      badge(0x83fffc, 0, h - 1.24, 0, 4.62, 0.074, 4.62)
      for (const i of [-1, 0, 1]) {
        box(0x262654, i * 1.37, h, 2.211, 1.04, 1.46, 0.15)
        badge(i === 0 ? 0xffbedb : 0x76f7ff, i * 1.37, h, 2.315, 0.848, 1.24, 0.07)
      }
      ball(0x9887f9, 0, h - 1.09, 0, 1.83, 1.17, 1.8)
      group(0, h - 1.46, 1.574, 1.09, 1.09, 1.09, 0, 0, Math.PI)
      face(0, 0, 0, 1.21)
      end()
      if (close) {
        tube(0x322851, 0, 0.3, 1.71, 0.48, 0.754, 0.48)
        ball(0x8168da, 0, 0.91 + wave * 0.144, 1.73, 0.573)
        face(0, 1.06 + wave * 0.144, 2.24, 0.46)
      }
    } else if (district === 2) {
      // Floating lotus gardens. Yellow tadpoles use the broad leaves as trampolines.
      const h = 1.5 + 1.7 * (1 + Math.cos(a))
      tube(0x14715f, 0, h / 2 - 0.15, 0, 0.215, h + 0.23, 0.215)
      leaf(0, h, 0, 3.15)
      ball(yellow, 0, h + 0.85 + wave * 0.34, 0, 1.22, 1.24, 1.18)
      face(0, h + 1.11 + wave * 0.34, 1.027, 0.96)
      if (close) {
        leaf(0, 0.06, 1.945, 1.41)
        for (let j = 0; j < 7; j++) {
          const angle = j * 0.898
          group(0, 0.36, 1.916, 1, 1, 1, 0, angle)
          ball(j % 2 === 0 ? 0xff8fbc : 0xffdfdd, 0, 0.154, 0.32, 0.232, 0.203, 0.544, -0.38)
          end()
        }
        ball(0xffbe32, 0, 0.55, 1.93, 0.27)
      }
    } else {
      const h = 1.5 + 0.64 * wave
      for (let i = -1; i <= 1; i++) {
        const height = h + 1.66 + Math.cos(i + a) * 1.21
        sparks(
          i === 0 ? 0xea4f91 : 0xffa1ac,
          i * 1.47,
          height * 0.26,
          0,
          1.416,
          1.2 * height,
          1.4,
          0.16,
          0,
          -i * 0.34,
        )
        if (close) sparks(0xffdbd2, i * 1.63, height * 0.89, 0.7, 0.45, 0.6 * height, 0.6, 0.16, 0, -i * 0.34)
      }
      for (let i = -1; i <= 1; i++)
        ball(white, i * 1.143, h + 2.88 - Math.abs(i) * 0.26, 1.35, 1.23, 0.62, 1.15)
      pear(yellow, 0, h + 2.32, 1.435, 1.94)
      face(0, h + 5.19, 1.877, 0.444)
      if (close) {
        ball(0xff496c, 0, 0.81, 1.96, 0.87, 0.97, 0.859)
        face(0, 0.94, 2.719, 0.608)
        for (let j = -1; j <= 1; j++)
          ball(0x30c28d, 0.414 * j, 1.618, 1.99, 0.268, 0.624, 0.34, 0, 0, -j * 0.96)
      }
    }
    end()
  }
  function stationGate(z) {
    group(0, 0, z)
    for (const i of [-1, 1]) {
      box(0x176885, i * 3.12, 2.725, 0, 0.622, 5.45, 0.778)
      box(0x46ced7, i * 3.12, 2.5, 0.39, 0.389, 4.9, 0.084)
      box(0x0a3c60, i * 3.12, 0.372, 0, 0.782, 0.776, 0.973)
      for (let j = 0; j < 3; j++) glow(j === 2 ? 0x65ffb0 : white, i * 3.12, 3.84 + 0.4 * j, 0.48, 0.134)
    }
    box(0x0b4971, 0, 5.49, 0, 7.5, 0.717, 0.899)
    box(0xff8c62, 0, 5.96, 0, 7.91, 0.255, 1.22)
    for (let i = -5; i <= 5; i++) badge(0xffedb1, i * 0.604, 5.47, 0.456, 0.276, 0.108, 0.052)
    for (const i of [-1, 1]) ball(yellow, i * 0.668, 6.297, 0.152, 0.367, 0.42, 0.36)
    ball(yellow, 0, 5.825, 0.325, 1.118, 1.025, 0.36)
    ball(white, 0, 5.825, 0.539, 0.867, 0.837, 0.258)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      badge(navy, 0.675 * Math.sin(a), 5.825 + 0.675 * Math.cos(a), 0.718, 0.052, 0.12, 0.054, 0, 0, -a)
    }
    badge(navy, -0.197, 5.926, 0.816, 0.453, 0.087, 0.053, 0, 0, -0.48)
    badge(navy, 0.198, 6.01, 0.816, 0.554, 0.078, 0.054, 0, 0, 0.746)
    ball(coral, 0, 5.825, 0.82, 0.117)
    end()
  }
  function house(s, side, k, z) {
    const district = s.sector % 4,
      a = k * 5.87 + side
    if (district) return waterfront(s, side, k, z, district)
    const color = [0x3dceb8, 0xff8a88, 0x68c0f5, 0xe897e5][floorMod(k + side, 4)]
    const t = s.t,
      blink = Math.sin(t * 2 + a) > 0.977 ? 0.09 : 1
    const roof = 2.15 + 1.25 * (1 + Math.cos(a * 5))
    group(side * 5.9, 0, z, 1, 1, 1, 0, -side * 1.11)
    box(color, 0, roof * 0.5, -0.1, 5.15, roof, 3.35)
    box(0xffedce, 0, roof, 0, 5.22, 0.22, 3.55)
    // Giant living rooftop, complete with a drinking straw.
    group(0, roof - 0.2, 0, 1, 1, 1, 0, side * 0.35)
    ball(yellow, 0, 0.34, 0, 2.12, 1.96, 1.75)
    face(0, 1.22, 1.428, 1.13, blink)
    ball(rose, 0, 0.59, 1.7, 0.52, 0.106, 0.43)
    if (z < -21) {
      end()
      end()
      return
    }
    if ((k + district) % 3 === 0) {
      for (const f of [-1, 1]) {
        tube(yellow, f * 0.62, 2.55, 0, 0.29, 1.23, 0.29)
        ball(0xa46232, f * 0.62, 3.14, 0.16, 0.35, 0.24, 0.55)
      }
    } else {
      for (let i = 0; i < 5; i++) tube(i % 2 ? white : coral, 0.55, 2.2 + i * 0.25, 0, 0.17, 0.25, 0.17)
      tube(white, 0.89, 3.46, 0, 0.17, 0.92, 0.17, 0, 0, -1.06)
    }
    end()
    for (let i = -1; i <= 1; i++) {
      box(navy, i * 1.41, 0.84, 1.6, 1.09, 1.68, 0.092)
      box(0x7ce0f8, i * 1.41, 1.01, 1.68, 0.94, 1.22, 0.065)
      box(white, i * 1.41, 0.92, 1.72, 0.06, 1.34, 0.06)
      if (roof > 3.55) {
        ball(white, i * 1.46, roof - 0.64, 1.58, 0.45, 0.45, 0.08)
        ball(0x36badc, i * 1.46, roof - 0.64, 1.63, 0.36, 0.36, 0.073)
      }
    }
    for (let i = -3; i <= 3; i++) {
      const col = i % 2 ? white : color
      box(col, i * 0.701, 1.98, 1.92, 0.705, 0.13, 1.05, 0.33)
      ball(col, i * 0.701, 1.79, 2.38, 0.352, 0.205, 0.144)
    }
    end()
    // Fans: some do headstands with synchronised kicking feet.
    const flip = district === 1 || floorMod(k, 3) === 1
    const hop = 0.19 * Math.max(0, Math.sin(t * 4.3 + a))
    shadow(side * 3.19, z + 1, 1.23, 0.81, 0.124)
    shadow(side * 3.61, z, 2.54, 8.6, 0.115)
    group(
      side * 3.19,
      (flip ? 1.32 : 0.03) + hop,
      z + 1,
      0.78,
      0.78,
      0.78,
      0,
      -side * 0.65,
      flip ? Math.PI : 0,
    )
    pear(yellow, 0, -0.38, 0, 1)
    face(0, 1.13, 0.218, 0.228)
    for (const f of [-1, 1]) {
      ball(yellow, f * 0.48, 0.61, 0, 0.101, 0.27, 0.103, 0, 0, -f * (0.8 + Math.sin(t * 6 + a) * 0.7))
      if (flip) ball(0xa66b35, f * 0.21, -0.078, 0, 0.128, 0.183, 0.149, 0.67 * Math.sin(t * 6 + f))
    }
    end()
    if (side === 1 && k % 2 === 0) milk(3.03, 1.26, z - 0.24, 1.06)
    else {
      tube(0x207f8c, side * 3.2, 1.25, z - 1.48, 0.053, 2.5, 0.053)
      ball(white, side * 3.2, 2.64, z - 1.48, 0.25)
      ball(yellow, side * 3.2, 2.51, z - 1.48, 0.3, 0.114, 0.3)
    }
  }
  function road(s) {
    const sector = s.sector % 4,
      base = [0x30bfc2, 0x585aab, 0x5bc5a7, 0xe88ba9][sector]
    scene.fog.color.set([0xffe6bf, 0x929de5, 0x8eeedd, 0xffc2d4][sector])
    box(base, 0, -0.15, -20, 5.65, 0.3, 58)
    for (let i = 0; i < 12; i++) {
      const z = 4 - i * 4.3 + floorMod(s.dist, 4.3)
      box([0x3dc8c8, 0x6868b7, 0x71ceb5, 0xf998b2][sector], 0, 0.002, z, 5.5, 0.002, 2.15)
      for (const side of [-1, 1]) {
        box([0x1cabad, 0x454389, 0x49ae8b, 0xd16a84][sector], 2.445 * side, 0.005, z, 0.203, 0.003, 4.3)
        for (const d of [-1, 1]) {
          box(0xffefbe, side * 2.185 + 0.076 * d, 0.008, z, 0.067, 0.003, 0.255, 0, -d * 0.68)
        }
      }
    }
    for (let i = -1; i <= 1; i += 2) {
      box(white, 2.61 * i, 0.015, -20, 0.082, 0.017, 58)
      box([0xffd8a5, 0x524791, 0x32b9b0, 0xffcdb7][sector], 3.37 * i, -0.02, -20, 1.24, 0.25, 58)
      box([0xeec689, 0x433f8c, 0x43c4bd, 0xffb8cb][sector], 15 * i, -0.18, -20, 22, 0.2, 58)
      if (sector === 1 || sector === 2) {
        for (const height of [0.38, 0.74])
          box(sector === 1 ? 0x76f9ff : 0xffd699, i * 2.907, height, -20, 0.074, 0.075, 58)
        if (sector === 1) box(0x785cc2, 4.24 * i, 6.64, -20, 1.524, 0.39, 58)
      }
      for (let j = 0; j < 25; j++) {
        const z = 5 - j * 2.15 + floorMod(s.dist, 2.15)
        box(white, i * 0.85, 0.008, z, 0.054, 0.011, 1.01)
        if (sector === 1 || sector === 2)
          box(sector === 1 ? 0x261952 : 0xa35c43, 2.914 * i, 0.436, z, 0.143, 0.872, 0.158)
        box([coral, 0x61e2ff, 0xffaf57, 0xbe56b3][sector], i * 2.796, 0.083, z, 0.243, 0.166, 1.08)
        box(white, i * 2.796, 0.083, z - 1.075, 0.243, 0.166, 1.07)
      }
      for (let j = -1; j <= 7; j++) {
        const k = Math.floor(s.dist / 6) + j,
          z = s.dist - k * 6
        if (z < 5.2 && z > -38) house(s, i, k, z)
      }
    }
    // A milk-frog blimp with a tiny dangling passenger.
    group(
      3.2 * Math.sin(s.t * 0.64),
      6.37 + 0.47 * Math.cos(s.t * 1.5),
      -17.5,
      1,
      1,
      1,
      0,
      0.48 * Math.sin(s.t),
      0.13 * Math.cos(s.t),
    )
    ball(yellow, 0, 0, 0, 1.51, 0.83, 0.97)
    face(0, 0.16, 0.92, 0.62)
    box(0xff8c60, 0, -1.37, 0, 1.02, 0.37, 0.68)
    pear(yellow, 0, -1.48, 0.32, 0.52)
    face(0, -0.7, 0.446, 0.108)
    for (let i of [-1, 1]) {
      tube(navy, i * 0.48, -0.94, 0, 0.022, 0.9, 0.022)
      ball(yellow, i * 1.43, 0.02, 0.05, 0.38, 0.18, 0.28, 0, 0, i * Math.sin(s.t * 6) * 0.6)
    }
    end()
    // Town gate: the road runs through a gigantic open mouth.
    const arch = floorMod(s.dist + 26, 54) - 48
    if (!sector && arch < 2.5) {
      group(0, Math.max(0, arch + 6) * 0.85 + s.lift * 0.59, 0)
      stationGate(arch)
      end()
    }
    if (sector === 2 && arch < 5) {
      // The mouth opens as the runner enters. Lift the crown clear of the chase camera.
      const lift = 1.78 + s.lift + Math.max(0, arch + 5) * 0.8
      for (const i of [-1, 1]) ball(yellow, i * 3.16, 1.42 + lift / 2, arch, 0.58, 2.74 + lift / 2, 0.79)
      group(0, lift, 0)
      ball(yellow, 0, 4.36, arch, 3.8, 1.91, 1.21)
      ball(0x8f3455, 0, 2.96, arch + 0.5, 2.72, 0.547, 0.54)
      ball(0xff8992, 0, 2.77, arch + 0.88, 2.35, 0.243, 0.36)
      for (const i of [-1, 1]) {
        const blink = Math.sin(s.t * 4) > 0.977 ? 0.1 : 1
        ball(0x95bc43, i * 1.29, 4.45, arch + 1.15, 0.555, 0.586 * blink, 0.205)
        ball(0x1f202e, i * 1.29 + s.x * 0.18, 4.43, arch + 1.31, 0.297, 0.35 * blink, 0.104)
        ball(white, i * 1.25, 2.66, arch + 1.08, 0.223, 0.313, 0.18)
      }
      end()
    }
  }
  function sign(up, y) {
    for (let side of [-1, 1])
      badge(white, side * 0.155, y, 0.494, 0.41, 0.113, 0.075, 0, 0, (up ? -1 : 1) * side * 0.62)
  }
  function item(s, o) {
    const z = -offset(o, s.dist),
      x = o.lane * 1.7
    if (z > 0.62 || z < -43 || !o.alive) return
    if (o.y > 3.7 && !s.jet) return
    if (o.type === 'ring') {
      group(x, o.y, z)
      for (let j = 0; j < 18; j++) {
        const a = (j * Math.PI) / 9
        ball(
          j % 3 === 0 ? white : 0xfc7534,
          0.99 * Math.cos(a),
          0.99 * Math.sin(a),
          0,
          0.139,
          0.258,
          0.131,
          0,
          0,
          a,
        )
        if (j % 3 === 0) glow(0xfff677, 1.178 * Math.cos(a + s.t), 1.178 * Math.sin(a + s.t), 0, 0.061)
      }
      gold(yellow, 0, 0, 0, 0.318)
      gold(0xffef71, 0, 0, 0.083, 0.262)
      end()
      return
    }
    if (o.type === 'star') {
      const attract = s.magnet > 0 && o.y < 3.7 ? Math.min(1, Math.max(0, 1 + z / 7)) : 0
      const spin = s.t * 3 + o.d * 0.19
      group(attract * (s.x * 1.7 - x), attract * (s.y + s.elevation + s.lift + 0.74 - o.y), 0)
      shadow(x, z, 0.58, 0.45)
      group(x, o.y + 0.1 * Math.sin(spin), z, 0.283, 0.283, 0.283, 0, 0.59 * Math.sin(spin), spin * 0.42)
      gold(0xffaf00, 0, 0, 0, 1)
      gold(0xffe555, 0, 0, 0.151, 0.797)
      glow(white, -0.19, 0.29, 0.45, 0.077)
      end()
      end()
      return
    }
    if (isPrize(o)) return prize(s, o.type, x, o.y, z)
    group(x, 0, z)
    shadow(0, 0, 2.04, 1.55)
    if (o.type === 'express') express(s)
    else if (o.type === 'wall') {
      // A giant pudding taxi on four rollers.
      for (const sign of [-1, 1]) ball(navy, 0.466 * sign, 0.216, 0.06, 0.19, 0.22, 0.476)
      box(coral, 0, 0.63, 0, 1.4, 0.79, 1.08)
      ball(yellow, 0, 1.39, 0.01, 0.729, 0.898, 0.592)
      face(0, 1.566, 0.543, 0.509)
      tube(white, 0, 2.2, 0, 0.277, 0.123, 0.277)
      ball(coral, 0, 2.314, 0, 0.195, 0.163, 0.195)
      box(0x812d4f, 0, 0.61, 0.552, 1.31, 0.49, 0.049)
      for (const side of [-1, 1]) {
        badge(white, 0, 0.61, 0.59, 0.49, 0.09, 0.04, 0, 0, side * 0.785)
        glow(0xffec99, 0.492 * side, 0.616, 0.586, 0.127, 0.13, 0.042)
      }
    } else if (o.type === 'low') {
      ball(0xf97534, 0, 0.342, 0, 0.782, 0.325, 0.487)
      tube(0xf56e28, 0, 0.276, 0, 0.685, 0.402, 0.429)
      box(0xfb622d, 0, 0.358, 0.344, 1.34, 0.512, 0.191)
      for (const i of [-1, 1]) {
        ball(yellow, i * 0.428, 0.604, 0.066, 0.226, 0.21, 0.21)
        ball(0xa0aa3e, i * 0.428, 0.634, 0.237, 0.146, 0.157, 0.058)
        ball(0x202038, i * 0.428, 0.64, 0.292, 0.08, 0.094, 0.04)
      }
      sign(true, 0.365)
    } else {
      for (const side of [-1, 1]) tube(0x6a3fb2, 0.739 * side, 0.85, 0, 0.077, 1.7, 0.077)
      ball(0xb571ed, 0, 1.84, 0, 0.833, 0.68, 0.47)
      face(0, 2.04, 0.419, 0.575)
      box(0x703697, 0, 1.326, 0, 1.48, 0.628, 0.768)
      ball(0xfa6f90, 0, 1.094, 0.309, 0.67, 0.12, 0.156)
      for (const i of [-1, 1]) ball(white, 0.55 * i, 1.45, 0.4, 0.072, 0.17, 0.055)
      sign(false, 1.329)
    }
    end()
  }
  function render(s) {
    begin()
    const shake = s.shake * Math.sin(s.t * 82) * 0.27
    const wide = Math.max(0, Math.min(1, (aspect - 0.56) * 2))
    const altitude = s.elevation + s.lift
    const board = s.board && !s.jet && s.phase !== 'over'
    cam.position.set(
      s.x * 0.55 + shake,
      4.13 + altitude * 1.11 - 0.7 * wide + 0.096 * s.y,
      6.76 + wide * 0.76 + s.turn * 0.75,
    )
    cam.rotation.set(-0.295 - altitude * 0.025 + 0.039 * wide, 0, 0)
    const failed = s.phase === 'over'
    if (failed) {
      const q = Math.min(1, s.laugh / 0.52),
        ease = q * q * (3 - 2 * q)
      cam.position.x += (s.x * 1.7 - cam.position.x) * ease
      cam.position.y += (1.38 - cam.position.y) * ease
      cam.position.z += (Math.max(2.52, 3.98 - 2.5 * aspect) - cam.position.z) * ease
      cam.rotation.x += (-0.202 - cam.rotation.x) * ease
    }
    road(s)
    for (const deck of s.decks) train(s, deck)
    for (const o of s.items) if (!failed || o.d - s.dist > 1.5) item(s, o)
    for (const p of s.particles) if (!failed && p.life > 0) sparks(p.color, p.x, p.y, p.z, p.life * 0.204)
    if (s.jet) shadow(s.x * 1.7, 0, 1.42, 0.96)
    for (let j = 0; !s.jet && !failed && j < 9; j++) {
      const u = floorMod(s.t * 2.54 + j / 9, 1),
        side = j % 2 ? 1 : -1
      ball(
        white,
        s.x * 1.7 + side * (0.12 + u * 0.37),
        altitude + 0.09 + 0.13 * Math.sin(u * 3),
        0.28 + u * 1.4,
        (1 - u) * 0.094,
      )
    }
    const running = s.phase === 'running',
      wait = s.phase === 'ready'
    // One pirouette per jump. Recover to the normal running pose on landing.
    const spin = spinProgress(s)
    if (!failed && spin > 0) {
      for (let i = 0; i < 6; i++) {
        const a = (spin - i * 0.026) * Math.PI * 2
        const r = 0.62 + 0.03 * i
        sparks(
          i % 2 === 0 ? white : 0xffe37c,
          s.x * 1.7 + r * Math.sin(a),
          altitude + s.y + 0.65 - i * 0.038,
          r * Math.cos(a),
          0.052 - 0.006 * i,
        )
      }
    }
    const yaw = Math.PI * (1 - s.turn) * (wait ? 0 : 1) + (s.lane - s.x) * 0.34 + Math.PI * 2 * spin
    const bob =
      s.jet || board ? 0.038 * Math.cos(s.t * 9) : running ? 0.094 * Math.abs(Math.cos(s.dist * 2.18)) : 0
    group(0, altitude, 0)
    if (board) leaf(s.x * 1.7, s.y + 0.05, 0.19, 1)
    if (s.jet && !failed) {
      group(s.x * 1.7, 0.88 + s.y + bob, 0.334, 1.42, 0.95, 1)
      jets(s.t, true)
      end()
    }
    if ((s.magnet || s.double || s.grace) && !failed) {
      for (let i = 0; i < 7; i++) {
        const a = s.t * 4 + i * 0.898
        sparks(
          s.magnet ? 0x42e8ff : 0xffff99,
          s.x * 1.7 + Math.cos(a) * 0.71,
          s.y + 0.64 + Math.cos(a * 2) * 0.24,
          Math.sin(a) * 0.67,
          0.052,
          0.102,
          0.052,
        )
      }
    }
    group(0, board ? 0.165 : 0, 0)
    hero(s, yaw, bob)
    end()
    end()
    bubble.render(s, altitude, sparks, glow)
    finish()
    renderer.render(scene, cam)
  }
  return { resize, render, dispose() { bubble.dispose(); dispose() } }
}
