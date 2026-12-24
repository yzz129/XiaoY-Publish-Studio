import { rollDuration } from './run.js'
import { portrait } from './portrait.js'
// All models are true 3D. The renderer and Three scope belong to the host.
export function shapes(T, scene) {
  const geometries = [],
    materials = [],
    batches = [],
    colors = new Map()
  const lit = new T.MeshLambertMaterial(),
    flat = new T.MeshBasicMaterial(),
    clay = new T.MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x26201a })
  materials.push(lit, flat, clay)
  const dummy = new T.Object3D(),
    matrices = Array.from({ length: 10 }, () => new T.Matrix4())
  let depth = 0
  function matrix(x, y, z, w, h, d, rx, ry, rz) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    return matrices[depth + 1].multiplyMatrices(matrices[depth], dummy.matrix)
  }
  function group(x, y, z, w = 1, h = w, d = w, rx = 0, ry = 0, rz = 0) {
    matrix(x, y, z, w, h, d, rx, ry, rz)
    depth++
  }
  const end = () => {
    depth--
  }
  function batch(geo, max, mat = lit) {
    geometries.push(geo)
    function allocate() {
      const m = new T.InstancedMesh(geo, mat, max)
      m.frustumCulled = false
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(m)
      m.count = 0
      batches.push(m)
      return m
    }
    // Overflow rolls into another reusable draw call, without cancelling the render loop.
    const pool = [allocate()]
    return (color, x, y, z, w, h = w, d = w, rx = 0, ry = 0, rz = 0) => {
      let part = 0
      while (pool[part]?.count >= max) part++
      const m = pool[part] || (pool[part] = allocate())
      if (!colors.has(color)) colors.set(color, new T.Color(color))
      m.setMatrixAt(m.count, matrix(x, y, z, w, h, d, rx, ry, rz))
      m.setColorAt(m.count++, colors.get(color))
    }
  }
  function begin() {
    depth = 0
    for (const m of batches) m.count = 0
  }
  function finish() {
    for (const m of batches) {
      if (!m.count) continue
      for (const attr of [m.instanceMatrix, m.instanceColor]) {
        if (!attr) continue
        attr.clearUpdateRanges?.()
        attr.addUpdateRange?.(0, m.count * attr.itemSize)
        attr.needsUpdate = true
      }
    }
  }
  const box = batch(new T.BoxGeometry(), 640)
  const nearBall = batch(new T.SphereGeometry(1, 13, 9), 450)
  const farBall = batch(new T.SphereGeometry(1, 8, 5), 600)
  function ball(c, x, y, z, w, h = w, d = w, rx = 0, ry = 0, rz = 0) {
    const far = matrices[depth].elements[14] + z < -8 && w < 2.4
    ;(far ? farBall : nearBall)(c, x, y, z, w, h, d, rx, ry, rz)
  }
  // Soft contact shadows on the ground, without a shadow-map pass on mobile.
  const values = new Uint8Array(48 * 48 * 4)
  for (let i = 0; i < 48 * 48; i++) {
    const u = ((i % 48) - 23.5) / 23.5,
      v = (Math.floor(i / 48) - 23.5) / 23.5
    values[i * 4] = values[i * 4 + 1] = values[i * 4 + 2] = 255
    values[i * 4 + 3] = Math.round(139 * Math.pow(Math.max(0, 1 - u * u - v * v), 1.25))
  }
  const map = new T.DataTexture(values, 48, 48)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const shade = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  materials.push(shade)
  const plane = batch(new T.PlaneGeometry(), 132, shade)
  const shadow = (x, z, w, d, y = 0.028) => plane(0x153463, x, y, z, w, d, 1, -Math.PI / 2)
  const smooth = batch(new T.SphereGeometry(1, 20, 13), 115)
  const tube = batch(new T.CylinderGeometry(1, 1, 1, 16), 200)
  const glow = batch(new T.SphereGeometry(1, 8, 6), 160, flat)
  const sparks = batch(new T.OctahedronGeometry(1), 72, flat)
  const badge = batch(new T.BoxGeometry(), 96, flat)
  const shape = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.54 : 1,
      a = i * 0.62831853
    shape[i ? 'lineTo' : 'moveTo'](r * Math.sin(a), r * Math.cos(a))
  }
  shape.closePath()
  const gold = batch(
    new T.ExtrudeGeometry(shape, { depth: 0.19, bevelThickness: 0.11, bevelSize: 0.095, bevelSegments: 2 }),
    52,
  )
  // UVs follow the top and cheeks of the supplied winking portrait. The
  // face sits on a shallow curved patch, fixed to the moving upper torso.
  const pixels = new Uint8Array(92 * 84 * 4)
  for (let i = 0; i < 92 * 84; i++) {
    const c = parseInt(portrait.slice(i * 6, i * 6 + 6), 16)
    pixels[4 * i] = c >>> 16
    pixels[4 * i + 1] = (c >>> 8) & 255
    pixels[4 * i + 2] = c & 255
    pixels[4 * i + 3] = 255
  }
  const texture = new T.DataTexture(pixels, 92, 84)
  if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace
  else if (T.sRGBEncoding) texture.encoding = T.sRGBEncoding
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  const patchMaterial = new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide })
  materials.push(patchMaterial)
  const contour = [
    [185, 11],
    [203, 14],
    [218, 20],
    [230, 30],
    [240, 44],
    [245, 61],
    [248, 80],
    [249, 99],
    [246, 111],
    [237, 121],
    [221, 127],
    [203, 130],
    [185, 131],
    [167, 130],
    [149, 127],
    [133, 121],
    [124, 111],
    [121, 99],
    [122, 80],
    [125, 61],
    [130, 44],
    [140, 30],
    [152, 20],
    [167, 14],
  ]
  const patch = new T.BufferGeometry()
  const coords = [],
    uvs = []
  function point(x, y, d) {
    coords.push((185 - x) / 128, (71 - y) / 128, d)
    uvs.push((x - 116) / 138, (y - 8) / 126)
  }
  for (let i = 0; i < contour.length; i++) {
    point(185, 71, -0.062)
    point(...contour[i], 0)
    point(...contour[(i + 1) % contour.length], 0)
  }
  patch.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  patch.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  const headPatch = batch(patch, 1, patchMaterial)
  // Radius and height sampled from the front and side turnaround. Slightly offset the muzzle.
  const profile = [
    [0, 0.405],
    [0.17, 0.416],
    [0.32, 0.48],
    [0.424, 0.59],
    [0.464, 0.73],
    [0.462, 0.875],
    [0.422, 1.02],
    [0.354, 1.16],
    [0.244, 1.3],
    [0.202, 1.4],
    [0.182, 1.503],
    [0.154, 1.581],
    [0.096, 1.635],
    [0, 1.663],
  ]
  function sculpt(n, segments, paint) {
    const spline = new T.SplineCurve(profile.map(([x, y]) => new T.Vector2(x, y)))
    const geo = new T.LatheGeometry(spline.getPoints(n), segments)
    const p = geo.attributes.position,
      cols = [],
      col = new T.Color(),
      belly = new T.Color(0xffe5ab)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i)
      p.setZ(
        i,
        z * 0.88 +
          0.12 * Math.max(0, (y - 1.18) * 2) +
          0.046 * Math.exp(-((y - 1.435) ** 2 + x * x * 0.4) * 650) * (z > 0 ? 1 : 0),
      )
      if (paint) {
        const amount =
          z > 0 ? Math.max(0, Math.min(1, (1 - (x / 0.368) ** 2 - ((y - 0.865) / 0.304) ** 2) * 5)) : 0
        col.set(0xffbd32).lerp(belly, amount)
        cols.push(col.r, col.g, col.b)
      }
    }
    if (paint) geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
    geo.computeVertexNormals()
    return geo
  }
  const body = batch(sculpt(52, 56, true), 1, clay),
    pear = batch(sculpt(18, 16, false), 64)
  const eye = 0x99ae42,
    black = 0x221c26,
    brown = 0x965b30,
    yellow = 0xffbf31
  function face(x, y, z, size, blink = 1) {
    group(x, y, z, size)
    for (const side of [-1, 1]) {
      ball(eye, side * 0.49, 0, 0, 0.216, 0.241 * blink, 0.11)
      ball(black, side * 0.49, -0.018, 0.088, 0.121, 0.148 * blink, 0.052)
      if (blink > 0.5) glow(0xffffff, side * 0.49 - 0.04, 0.04, 0.136, 0.026)
    }
    ball(0x582d20, 0, -0.426, 0.09, 0.343, 0.035, 0.048)
    end()
  }
  function accessories(s) {
    // The runner faces away most of the time. Give the back a recognizable
    // collar, fluttering ends and the little milk frog's portrait.
    tube(0xea4a38, 0, 0.494, 0, 0.317, 0.083, 0.281)
    smooth(0xfe654b, -0.095, 0.5, -0.26, 0.091, 0.074, 0.078)
    for (const side of [-1, 1]) {
      const flap = 0.17 * Math.sin(s.t * 16 + side)
      smooth(
        0xe93d40,
        -0.205 + 0.036 * side,
        0.507 + flap * 0.18,
        -0.349,
        0.063,
        0.023,
        0.186,
        0.32 + flap,
        0.79 + side * 0.31,
      )
    }
    // A cream welt keeps the yellow silhouette readable against the yellow body.
    group(0, 0.154, -0.451, 0.56, 0.56, 0.56, 0.18)
    smooth(0xa6591e, 0, -0.021, 0.099, 0.554, 0.528, 0.155)
    smooth(0xfff5d7, 0, 0, 0.049, 0.541, 0.518, 0.08)
    headPatch(0xffffff, 0, 0, -0.025, 0.987)
    end()
  }
  // A short recoil, then a planted squat. Hands stay in the belly's local frame.
  function bellyLaugh(s) {
    const t = s.laugh,
      turn = Math.min(1, t / 0.38),
      settle = turn * turn * (3 - 2 * turn)
    const wave = 2 * Math.PI * (5.8 * t - 0.22 * t * t)
    const force = settle * Math.min(1, Math.max(0, (3.12 - t) * 3))
    const pulse = 0.5 + Math.sin(wave) * 0.5,
      heave = pulse * force,
      rock = Math.sin(t * 5.4) * force
    const hop = 0.24 * Math.sin(Math.PI * turn)
    const x = s.x * 1.7
    shadow(x, 0, 1.64, 1.22)
    group(x, hop + s.y, 0, 1, 1, 1, 0, Math.PI * (1 - settle) + 0.12 * rock, 0)
    for (const side of [-1, 1]) {
      group(0.205 * side, 0, 0, 1, 1, 1, 0, 0.32 * side)
      smooth(brown, 0, 0.085, 0.065, 0.145, 0.082, 0.18)
      for (let i = -1; i <= 1; i++) smooth(brown, i * 0.069, 0.053, 0.196, 0.052, 0.053, 0.074)
      smooth(0xffae29, 0, 0.221, 0.036, 0.124, 0.183, 0.128, 0.29)
      smooth(yellow, 0, 0.412 - 0.04 * heave, 0.068, 0.17, 0.207, 0.165, -0.42)
      end()
    }
    group(
      0,
      0.716 - 0.054 * heave,
      0,
      1 + 0.032 * heave,
      1 - 0.029 * heave,
      1,
      -0.19 * (1 - settle) + settle * (0.04 + 0.23 * Math.sin(6.6 * t)) + heave * 0.14,
      0,
      0.147 * rock + 0.042 * force * Math.cos(wave),
    )
    body(0xffffff, 0, -0.76, 0, 1)
    accessories(s)
    for (const side of [-1, 1]) {
      group(side * 0.105, 0.757, 0.217, 1, 1, 1, -0.23, side * 0.48)
      smooth(eye, 0, 0, 0, 0.051, 0.047, 0.025)
      for (const i of [-1, 1])
        smooth(black, side * 0.004, i * 0.011, 0.024, 0.03, 0.006, 0.006, 0, 0, i * side * 0.44)
      smooth(0xff856a, 0.026 * side, -0.055, 0.008, 0.042, 0.017, 0.011)
      end()
      // Elbows go wide while the wrists tuck inward across the cream patch.
      group(side * 0.315, 0.38, 0, 1, 1, 1, -0.71, 0, side * 0.47)
      smooth(yellow, 0, -0.16, 0, 0.11, 0.226, 0.119)
      end()
      const spread = (1 - settle) * 0.21
      group(side * (0.433 + spread), 0.14 + 0.027 * heave, 0.215, 1, 1, 1, 0, -side * 0.9, 0)
      smooth(yellow, 0, 0, 0.145, 0.105, 0.107, 0.227)
      end()
      group(
        side * (0.139 + spread),
        0.102 + side * 0.036 + 0.027 * heave,
        0.401,
        1,
        1,
        1,
        0,
        0.35 * side,
        0.11 * side,
      )
      smooth(brown, 0, 0, 0.005, 0.114, 0.087, 0.068)
      for (let j = -1; j <= 1; j++) smooth(brown, -0.086 * side, 0.039 * j, 0.013, 0.069, 0.03, 0.046)
      end()
      const drop = (t * 2.2 + (side + 1) * 0.21) % 1
      if (force > 0.5) {
        smooth(
          0x59dfff,
          side * (0.155 + 0.36 * drop),
          0.75 + 0.63 * drop - 0.92 * drop * drop,
          0.244,
          0.018,
          0.041,
          0.02,
          0,
          0,
          side * -0.96,
        )
      }
    }
    const gape = 0.027 + 0.035 * pulse
    smooth(0x542024, 0, 0.662, 0.26, 0.098, gape, 0.026)
    smooth(0xff8084, 0, 0.662 - gape * 0.58, 0.279, 0.057, gape * 0.35, 0.009)
    smooth(0xfffae9, 0, 0.662 + gape * 0.64, 0.278, 0.068, 0.009, 0.008)
    end()
    end()
  }
  function clampRoll(t) {
    const u = Math.min(1, Math.max(0, (t - 0.06) / 0.88))
    return u * u * (3 - 2 * u)
  }
  function hero(s, yaw, bob) {
    if (s.phase === 'over') return bellyLaugh(s)
    const rhythm = s.dist * 2.18,
      sw = Math.sin(rhythm),
      air = s.y > 0 || s.jet > 0,
      slide = s.slide > 0 && !air,
      boost = s.turn
    const scale = 1 + boost * 0.24,
      step = slide ? 1 - s.slide / rollDuration : 0,
      tuck = slide ? Math.min(1, step * 8, (1 - step) * 8) : 0,
      roll = clampRoll(step),
      standing = 0.8 * scale,
      center = standing * (1 - tuck) + 0.47 * scale * tuck,
      size = scale * (1 - 0.17 * tuck)
    const x = s.x * 1.7,
      lean = (s.x - s.lane) * 0.28
    if (!s.jet && !s.board) shadow(x, 0, 1.68 * scale - s.y * 0.24, 1.14 * scale)
    // Tuck around the hip and turn toward the track (-Z). The shadow stays on the ground.
    group(x, s.y + center + (air || slide ? 0 : bob), 0, 1, 1, 1, -Math.PI * 2 * roll)
    const height = size * (1 - 0.3 * tuck)
    group(0, -(0.8 + 0.095 * tuck) * height, 0, size, height, size, 0, yaw, lean)
    group(0, 0.76, 0, 1, 1, 1, slide ? 0.41 * tuck : air ? 0.04 : 0.09, 0, sw * 0.039)
    body(0xffffff, 0, -0.76, 0, 1)
    accessories(s)
    const blink = s.t % 3.37 > 3.24 ? 0.13 : 1
    for (let side of [-1, 1]) {
      group(0.105 * side, 0.757, 0.217, 1, 1, 1, -0.23, 0.48 * side)
      smooth(eye, 0, 0, 0, 0.049, 0.05 * blink, 0.026)
      smooth(black, -0.005 * side, -0.002, 0.022, 0.026, 0.029 * blink, 0.011)
      if (blink > 0.5) glow(0xffffff, -0.011 * side, 0.009, 0.032, 0.0055)
      end()
      const swing = slide ? -0.78 * tuck : air ? -0.96 : sw * side
      group(
        0.303 * side,
        0.409,
        0,
        1,
        1,
        1,
        swing * 0.96 + 0.19,
        0,
        side * (slide ? 0.12 : air ? 1.25 : 0.36),
      )
      smooth(yellow, 0.024 * side, -0.143, 0, 0.105, 0.214, 0.116)
      group(0.044 * side, -0.269, 0, 1, 1, 1, -0.93)
      smooth(yellow, 0, -0.092, 0, 0.102, 0.172, 0.1)
      smooth(brown, 0, -0.217, 0.017, 0.087, 0.092, 0.084)
      for (let i = -1; i <= 1; i++) smooth(brown, 0.039 * i, -0.27, 0.036, 0.029, 0.061, 0.041, -0.32)
      end()
      end()
    }
    smooth(0x552b1a, 0, 0.676, 0.259, 0.066, 0.006, 0.01)
    smooth(yellow, 0, -0.21, -0.297, 0.061, 0.078, 0.096, -0.29)
    end()
    for (let side of [-1, 1]) {
      const thigh = slide
        ? -1.72 * tuck
        : s.board && !air
          ? -0.19
          : air
            ? side === 1
              ? -0.9
              : 0.66
            : side * sw * 0.91
      group(0.196 * side, 0.574, 0, 1, 1, 1, thigh - 0.12)
      smooth(yellow, 0, -0.092, 0, 0.16, 0.235, 0.16)
      group(
        0,
        -0.238,
        0,
        1,
        1,
        1,
        slide
          ? 2.18 * tuck
          : s.board && !air
            ? 0.31
            : air
              ? 0.72
              : Math.max(0, Math.cos(rhythm) * side) * 0.95 + 0.12,
      )
      smooth(0xffae29, 0, -0.099, 0, 0.104, 0.168, 0.112)
      if (s.boots > 0) {
        smooth(0xe54058, 0, -0.222, 0.075, 0.164, 0.138, 0.236)
        smooth(0xf8ffff, 0, -0.313, 0.065, 0.167, 0.041, 0.232)
        for (let j = 0; j < 2; j++) tube(0xffdc65, 0, -0.35 - j * 0.046, 0.04, 0.104, 0.02, 0.104)
      }
      smooth(brown, 0, -0.245, 0.049, 0.115, 0.076, 0.157)
      for (let toe = -1; toe <= 1; toe++) smooth(brown, toe * 0.067, -0.257, 0.162, 0.049, 0.053, 0.073)
      end()
      end()
    }
    end()
    end()
  }
  function dispose() {
    texture.dispose()
    map.dispose()
    for (const m of batches) {
      m.removeFromParent()
      m.dispose()
    }
    for (const g of geometries) g.dispose()
    for (const m of materials) m.dispose()
  }
  return {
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
  }
}
