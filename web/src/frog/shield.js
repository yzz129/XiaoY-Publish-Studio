import { rollDuration, popSeconds } from './run.js'

// All timing follows the simulation, including pause and resume. A burst is
// cosmetic only. Collision protection is owned by the board timer in run.js.
export function shieldPose(s, out) {
  if (s.phase === 'over' || (!s.board && !s.boardPop)) return false
  const pop = s.boardPop ? 1 - s.boardPop / popSeconds : 0
  const age = Math.max(0, 6 - s.board)
  const swell = age < 0.26 ? 0.09 * Math.sin(age * 12.08) : 0
  const scale = (1 + s.turn * 0.24) * (1 + swell + 0.014 * Math.sin(s.t * 5) + pop * 0.34)
  const roll = s.slide && !s.y && !s.jet ? Math.min(1, (rollDuration - s.slide) * 11, s.slide * 11) : 0
  out.pop = pop
  out.width = (1.09 - 0.11 * roll) * scale
  out.height = (1.115 - 0.32 * roll) * scale
  out.center = (1.055 - 0.29 * roll) * (1 + s.turn * 0.24)
  out.fade = s.boardPop
    ? (1 - pop) ** 2
    : Math.min(1, s.board / 0.27) * (s.board < 1.15 ? 0.87 + 0.13 * Math.cos(s.board * 15) : 1)
  return true
}

// One real depth-tested sphere. The grazing angle makes an iridescent edge
// while the centre stays transparent over the frog and its backpack.
export function shield(T, scene) {
  const pose = {}
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: { fade: { value: 0 }, flash: { value: 0 }, shimmer: { value: 0 } },
    vertexShader: `
      varying vec3 surface, eye;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        eye = -p.xyz;
        surface = normalMatrix * normal;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 surface, eye;
      uniform float fade, flash, shimmer;
      float oval(vec2 p, vec2 radius) {
        vec2 q = p / radius;
        return 1. - smoothstep(.64, 1.12, dot(q, q));
      }
      void main() {
        vec3 e = normalize(eye), n = normalize(surface);
        vec3 axis = normalize(vec3(e.z, 0., -e.x));
        vec2 p = vec2(dot(n,axis), dot(n,cross(e,axis)));
        float z = clamp(dot(n,e), 0., 1.);
        float band = 1. - smoothstep(.08, .67, z);
        float lip = 1. - smoothstep(.10, .277, z);
        float film = clamp(.46 + .45*p.y - .31*p.x + shimmer, 0., 1.);
        vec3 color = mix(vec3(.28,.51,1.), vec3(.13,1.,.93), film);
        color = mix(color, vec3(1.,.71,.95), smoothstep(.36,.88,-p.y) * .92);
        color = mix(color, vec3(.94,1.,1.), lip);
        float a = .022 + .62*band + .36*lip;
        // Curved highlight and two small reflected lights on the upper left.
        vec2 q = vec2(.73*p.x + .684*p.y, -.684*p.x + .73*p.y);
        float spec = oval(vec2(q.x+.045,q.y-.813+.65*q.x*q.x),vec2(.292,.057));
        spec += oval(q-vec2(.327,.735), vec2(.062,.046));
        spec += oval(p-vec2(-.83,.18),vec2(.034,.07));
        spec += .75*oval(q-vec2(.10,-.866),vec2(.245,.035));
        spec += .65*oval(p-vec2(.82,.29),vec2(.026,.115));
        float shine = clamp(spec + flash * band,0.,1.);
        gl_FragColor = vec4(mix(color,vec3(1.),shine), min(1.,a+.95*shine)*fade);
      }`,
  })
  const mesh = new T.Mesh(new T.SphereGeometry(1, 36, 24), material)
  mesh.name = 'LilyBubble'
  mesh.renderOrder = 6
  mesh.visible = false
  scene.add(mesh)
  function render(s, altitude, sparks, glow) {
    mesh.visible = shieldPose(s, pose)
    if (!mesh.visible) return
    const x = s.x * 1.7,
      y = altitude + s.y + pose.center
    mesh.position.set(x, y, 0.035)
    mesh.scale.set(pose.width, pose.height, pose.width)
    material.uniforms.fade.value = pose.fade
    material.uniforms.flash.value = s.boardPop ? 1 : Math.max(0, (s.board - 5.8) * 4)
    material.uniforms.shimmer.value = 0.075 * Math.sin(s.t * 3)
    if (s.boardPop) {
      for (let j = 0; j < 12; j++) {
        const angle = (j * Math.PI) / 6,
          r = (0.056 + 0.017 * (j % 3)) * (1 - pose.pop)
        const dx = Math.cos(angle) * pose.width,
          dy = Math.sin(angle) * pose.height
        glow(j % 2 ? 0x76faff : 0xffffff, x + dx, y + dy, 0.19 + dy * 0.35, r)
      }
    } else {
      for (let j = 0; j < 3; j++) {
        const angle = 0.68 + 2.1 * j + 0.14 * Math.sin(s.t * 2 + j)
        const dx = Math.cos(angle) * pose.width,
          dy = Math.sin(angle) * pose.height
        const r = (0.048 + 0.018 * Math.sin(s.t * 6 + j * 2)) * pose.fade
        sparks(0xfffef1, x + dx, y + dy, 0.2 + dy * 0.36, r, r * 1.85, r)
        sparks(0xfffef1, x + dx, y + dy, 0.2 + dy * 0.36, r * 1.46, r * 0.58, r)
      }
    }
  }
  return {
    render,
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}
