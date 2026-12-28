import * as THREE from "three"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"

/* The Unfold mark as three glossy leaves. `open` runs from 0 (folded) to 1 (one flat board). */

const W = 1.5
const H = 3.2
const D = 0.13
/* Folded like the logo: the first hinge comes forward, the second goes back. */
const FOLD = [-0.74, 0.74, -0.66]
/* How high each upright edge sits when folded, left to right, taken from the logo's drawing. */
const RISE = [-14, -44, 20, -20].map((y) => (y * H) / 280)
const BOXES = [
  { x: 300, y: 850, label: "Sea" },
  { x: 900, y: 320, label: "Cloud" },
  { x: 1500, y: 850, label: "Rain" },
]
/* Sea to cloud, cloud to rain, rain back to sea: start, bend, end. */
const ARROWS = [
  [300, 740, 310, 320, 670, 320],
  [1130, 320, 1490, 320, 1500, 740],
  [1280, 880, 900, 1140, 520, 880],
]

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/* Lets the page draw a frame between two pieces of work. */
const breathe = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)))

async function studio(renderer: THREE.WebGLRenderer, small: boolean) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#05081c")
  /* Long soft strip lights, so the gloss has something to reflect. */
  const strips: [string, number, number, number, number, number, number][] = [
    ["#a9c0ff", 6, 0.7, 12, -6, 2, 5],
    ["#6e93ff", 5, 2.5, 12, 7, 0, 3],
    ["#c4d4ff", 4, 12, 0.8, 0, 7, 2],
    ["#8a6bff", 3, 6, 6, -8, -3, -4],
    ["#2b52e0", 1.4, 14, 5, 0, -7, 4],
    ["#cfdcff", 2, 0.35, 10, 2.5, 1, 9],
    ["#ffffff", 3, 0.18, 9, -3.2, 0.5, 8],
    ["#5b7dff", 0.9, 9, 0.5, -1, 3.2, 9],
  ]
  for (const [color, power, w, h, x, y, z] of strips) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    scene.add(m)
  }
  /* The lights' own shader is made first, apart; a phone's reflections are kept at half the size. */
  await renderer.compileAsync(scene, new THREE.PerspectiveCamera())
  await breathe()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const map = pmrem.fromScene(scene, 0.015, 0.1, 100, { size: small ? 128 : 256 }).texture
  pmrem.dispose()
  return map
}

/* A canvas drawn once, in a space of 1800 by 1280, and sent to the GPU once. A phone gets half the pixels. */
function surface(draw: (g: CanvasRenderingContext2D) => void, size: number, data = false) {
  const canvas = document.createElement("canvas")
  canvas.width = 1800 * size
  canvas.height = 1280 * size
  const g = canvas.getContext("2d")!
  g.scale(size, size)
  draw(g)
  const texture = new THREE.CanvasTexture(canvas)
  if (data) {
    /* Numbers, not colours: read exactly as written. */
    texture.generateMipmaps = false
    texture.minFilter = texture.magFilter = THREE.NearestFilter
  } else {
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = size < 1 ? 4 : 8
  }
  return texture
}

function board(g: CanvasRenderingContext2D) {
  const stops = [
    ["#4a72e8", "#101f6e"],
    ["#2646c4", "#0a1450"],
    ["#3c66ee", "#0b1656"],
  ]
  stops.forEach(([from, to], i) => {
    const fill = g.createLinearGradient(i * 600, 0, i * 600 + 600, 1280)
    fill.addColorStop(0, from)
    fill.addColorStop(1, to)
    g.fillStyle = fill
    g.fillRect(i * 600, 0, 600, 1280)
  })
  /* The dotted paper of a whiteboard. */
  g.fillStyle = "rgba(170,195,255,0.13)"
  for (let y = 40; y < 1280; y += 60) for (let x = 30; x < 1800; x += 60) g.fillRect(x, y, 4, 4)
}

/* A line of light: two soft strokes under a bright one. */
function glow(g: CanvasRenderingContext2D, path: () => void) {
  g.lineCap = g.lineJoin = "round"
  for (const [width, color] of [
    [30, "rgba(79,125,255,0.22)"],
    [18, "rgba(79,125,255,0.4)"],
    [9, "#dbe6ff"],
  ] as const) {
    g.lineWidth = width
    g.strokeStyle = color
    g.beginPath()
    path()
    g.stroke()
  }
}

const black = (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#000"
  g.fillRect(0, 0, 1800, 1280)
}

const along = ([x1, y1, cx, cy, x2, y2]: number[], s: number) => [(1 - s) ** 2 * x1 + 2 * (1 - s) * s * cx + s * s * x2, (1 - s) ** 2 * y1 + 2 * (1 - s) * s * cy + s * s * y2]

function boxes(g: CanvasRenderingContext2D, font: string) {
  black(g)
  g.font = `82px ${font}`
  g.textAlign = "center"
  g.textBaseline = "middle"
  for (const b of BOXES) {
    glow(g, () => g.roundRect(b.x - 215, b.y - 90, 430, 180, 60))
    g.fillStyle = "#fff"
    g.fillText(b.label, b.x, b.y + 4)
  }
}

/* The whole of every arrow. The shader shows as much of each as the board is open. */
function arrows(g: CanvasRenderingContext2D) {
  black(g)
  for (const [x1, y1, cx, cy, x2, y2] of ARROWS)
    glow(g, () => {
      g.moveTo(x1, y1)
      g.quadraticCurveTo(cx, cy, x2, y2)
    })
}

/* For each point of an arrow: red is how far along it is, green is which arrow. */
function order(g: CanvasRenderingContext2D) {
  black(g)
  g.lineCap = "round"
  g.lineWidth = 38
  ARROWS.forEach((arrow, i) => {
    /* Drawn from the far end, so the earlier part of the arrow wins where they overlap. */
    for (let k = 119; k >= 0; k--) {
      g.strokeStyle = `rgb(${Math.round((k / 119) * 255)},${(i + 1) * 80},0)`
      g.beginPath()
      g.moveTo(...(along(arrow, k / 120) as [number, number]))
      g.lineTo(...(along(arrow, (k + 1) / 120) as [number, number]))
      g.stroke()
    }
  })
}

/* Added to the face: the arrows so far, their heads, light caught in the edges and a sheen. */
const SHADE = /* glsl */ `
  #include <emissivemap_fragment>
  {
    vec2 at = vec2(vEmissiveMapUv.x * 1800.0, (1.0 - vEmissiveMapUv.y) * 1280.0);
    vec4 when = texture2D(orderMap, vEmissiveMapUv);
    int id = int(floor(when.g * 255.0 / 80.0 + 0.5));
    float shown = id > 0 ? step(when.r, reveal[id - 1]) : 0.0;
    vec3 line = texture2D(arrowMap, vEmissiveMapUv).rgb * shown;

    float d = 1e5;
    for (int i = 0; i < 3; i++) {
      vec2 q = at - tips[i].xy;
      q = vec2(dot(q, tips[i].zw), dot(q, vec2(-tips[i].w, tips[i].z)));
      vec2 side = vec2(-0.825, 0.565);
      vec2 m = vec2(q.x, abs(q.y));
      d = min(d, length(m - side * clamp(dot(m, side), 0.0, 38.0)));
    }
    vec3 head = vec3(0.31, 0.49, 1.0) * 0.22 * smoothstep(16.0, 14.0, d);
    head = mix(head, vec3(0.31, 0.49, 1.0), 0.4 * smoothstep(10.0, 8.0, d));
    head = mix(head, vec3(0.86, 0.9, 1.0), smoothstep(5.5, 3.5, d));
    totalEmissiveRadiance += max(line, pow(head, vec3(2.2))) * emissive;

    /* Where this pixel is on its own leaf, and how far from the nearest edge. */
    vec2 leaf = vec2(fract(vEmissiveMapUv.x * 3.0), vEmissiveMapUv.y);
    float edge = min(min(leaf.x, 1.0 - leaf.x) * 1.42, min(leaf.y, 1.0 - leaf.y) * 3.12);
    float lit = exp(-edge * 90.0) * 0.75 + exp(-edge * 11.0) * 0.1;
    totalEmissiveRadiance += vec3(0.2, 0.38, 1.0) * lit * mix(0.35, 1.25, leaf.y);
    /* A broad reflection that slides across as the leaf turns. */
    float band = (leaf.x * 0.9 - leaf.y * 0.45 + normal.x * 1.5 + 0.02) * 3.4;
    totalEmissiveRadiance += vec3(0.07, 0.15, 0.56) * (exp(-band * band) * 0.2 + exp(-pow((band - 1.5) * 4.0, 2.0)) * 0.09);
  }
`

function face(i: number) {
  const w = W - 0.08
  const h = H - 0.08
  const c = 0.07
  const s = new THREE.Shape()
  s.moveTo(-w / 2 + c, -h / 2)
  s.lineTo(w / 2 - c, -h / 2)
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + c)
  s.lineTo(w / 2, h / 2 - c)
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - c, h / 2)
  s.lineTo(-w / 2 + c, h / 2)
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - c)
  s.lineTo(-w / 2, -h / 2 + c)
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + c, -h / 2)
  const geometry = new THREE.ShapeGeometry(s, 12)
  const uv = geometry.attributes.uv
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (i + uv.getX(k) / w + 0.5) / 3, uv.getY(k) / h + 0.5)
  return geometry
}

/* Built in pieces, so the entrance around it never stops for it. */
export async function createMark(host: HTMLElement, font: string) {
  const small = matchMedia("(max-width: 900px), (pointer: coarse)").matches
  const size = small ? 0.5 : 1
  await breathe()
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.6 : 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  await breathe()

  const scene = new THREE.Scene()
  scene.environment = await studio(renderer, small)
  scene.environmentIntensity = 0.45
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)

  await breathe()

  const skin = surface(board, size)
  const light = surface((g) => boxes(g, font), size)
  const lines = surface(arrows, size)
  const times = surface(order, size, true)
  const uniforms = {
    arrowMap: { value: lines },
    orderMap: { value: times },
    reveal: { value: new THREE.Vector3() },
    tips: { value: ARROWS.map(() => new THREE.Vector4()) },
  }
  const body = new THREE.MeshPhysicalMaterial({ color: "#4468e6", metalness: 0.95, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.6, iridescenceIOR: 1.6 })
  const front = new THREE.MeshPhysicalMaterial({ map: skin, emissive: "#ffffff", emissiveMap: light, emissiveIntensity: 1.25, roughness: 0.1, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02 })
  front.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader =
      "uniform sampler2D arrowMap;\nuniform sampler2D orderMap;\nuniform vec3 reveal;\nuniform vec4 tips[3];\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", SHADE)
  }
  const box = new RoundedBoxGeometry(W, H, D, small ? 4 : 8, 0.062)
  const mark = new THREE.Group()
  const leaves = FOLD.map((_, i) => {
    const leaf = new THREE.Group()
    const front_ = new THREE.Mesh(face(i), front)
    front_.position.z = D / 2 + 0.002
    leaf.add(new THREE.Mesh(box, body), front_)
    mark.add(leaf)
    leaf.matrixAutoUpdate = false
    return leaf
  })
  const shear = new THREE.Matrix4()
  scene.add(mark)

  const render = (open: number, tiltX: number, tiltY: number, arrive: number) => {
    ARROWS.forEach((arrow, i) => {
      const s = mix(0.16, 1, clamp(open * 1.8 - i * 0.35))
      const [x, y] = along(arrow, s)
      const [px, py] = along(arrow, s - 0.03)
      const a = Math.atan2(y - py, x - px)
      uniforms.reveal.value.setComponent(i, s)
      uniforms.tips.value[i].set(x, y, Math.cos(a), Math.sin(a))
    })
    const e = open * open * (3 - 2 * open)
    let x = 0
    let z = 0
    const spots = leaves.map((leaf, i) => {
      const a = FOLD[i] * (1 - e)
      const dx = Math.cos(a) * W
      const dz = -Math.sin(a) * W
      leaf.position.set(x + dx / 2, 0, z + dz / 2)
      leaf.rotation.y = a
      x += dx
      z += dz
      return leaf
    })
    spots.forEach((leaf, i) => {
      leaf.position.x -= x / 2
      leaf.position.z -= z / 2
      /* Lean the leaf so its two edges sit at the logo's heights; flat again once open. */
      leaf.position.y = ((RISE[i] + RISE[i + 1]) / 2 + 0.14) * (1 - e)
      leaf.updateMatrix()
      leaf.matrix.multiply(shear.set(1, 0, 0, 0, ((RISE[i + 1] - RISE[i]) / W) * Math.cos(FOLD[i]) * (1 - e), 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1))
      leaf.matrixWorldNeedsUpdate = true
    })
    /* Arriving, it turns to face you and comes up into its place. */
    const still = 1 - arrive
    mark.rotation.set(mix(0.05, 0, e) + tiltY + still * 0.25, mix(-0.06, 0, e) + tiltX - still * 1.15, 0)
    mark.position.y = -still * 0.45
    mark.scale.setScalar(1 - still * 0.18)
    /* Step back far enough for whatever shape the screen is. */
    const t = 2 * Math.tan(THREE.MathUtils.degToRad(14))
    const fit = (w: number, h: number) => Math.max(h / t, w / (t * camera.aspect))
    camera.position.set(0, 0, mix(fit(3.7, 3.85), fit(4.85, 3.75), e))
    renderer.render(scene, camera)
  }

  /* The shaders and pictures are made ready off the main path, one at a time. */
  camera.position.z = 8
  for (const texture of [skin, light, lines, times]) {
    await breathe()
    renderer.initTexture(texture)
  }
  await breathe()
  await renderer.compileAsync(scene, camera)
  await breathe()
  host.appendChild(renderer.domElement)

  return {
    render,
    resize() {
      const width = host.clientWidth || 1
      const height = host.clientHeight || 1
      renderer.setSize(width, height)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    },
    dispose() {
      box.dispose()
      body.dispose()
      front.dispose()
      for (const t of [skin, light, lines, times]) t.dispose()
      scene.environment?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
