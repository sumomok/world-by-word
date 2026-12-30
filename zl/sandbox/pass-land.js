import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { generator, roads, elevation, shore, smooth } from './pass-plan.js'

const { PI, sin, cos, min, max, abs } = Math
const span = 144,
  res = 512
function paving(contacts) {
  const c = document.createElement('canvas')
  const n = (c.width = c.height = 3072)
  const ctx = c.getContext('2d'),
    r = generator(3108)
  ctx.scale(n / span, n / span)
  ctx.translate(span / 2, span / 2)
  ctx.fillStyle = '#fff'
  ctx.fillRect(-72, -72, 144, 144)
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const [grow, paint] of [
    [0.38, '#bab5a2'],
    [0.22, '#9c9484'],
    [0, '#efe2c9'],
  ]) {
    ctx.strokeStyle = paint
    for (const [w, points] of roads) {
      ctx.lineWidth = w + grow
      ctx.beginPath()
      for (const p of points) ctx.lineTo(...p)
      ctx.stroke()
    }
  }
  for (const [w, points] of roads) {
    for (let j = 1; j < points.length; j++) {
      const [x, z] = points[j - 1],
        [a, b] = points[j]
      ctx.save()
      ctx.translate(x, z)
      ctx.rotate(Math.atan2(b - z, a - x))
      const len = Math.hypot(b - z, a - x)
      for (let k = 0; k < len; k += 0.24) {
        ctx.fillStyle = r() < 0.5 ? '#8d826e3d' : '#fff7e063'
        ctx.fillRect(k, -w / 2, 0.026, w)
        ctx.fillStyle = r() < 0.5 ? '#94826824' : '#ffffff44'
        ctx.fillRect(k, (r() - 0.5) * w, 0.23, 0.14)
      }
      ctx.restore()
    }
  }
  for (const [x, z, w, d, turn] of contacts) {
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(-turn)
    for (let i = 0; i < 6; i++) {
      const t = i * 0.12
      ctx.fillStyle = 'rgba(32,26,16,0.148)'
      ctx.fillRect(-w / 2 - t, -d / 2 - t, w + 2 * t, d + 2 * t)
    }
    ctx.restore()
  }
  const img = ctx.getImageData(0, 0, n, n)
  for (let i = 0; i < img.data.length; i += 4) {
    const f = 0.86 + 0.17 * r()
    for (let k = 0; k < 3; k++) img.data[i + k] *= f
  }
  ctx.putImageData(img, 0, 0)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function relief() {
  const terrain = new T.PlaneGeometry(span, span, res, res).rotateX(-PI / 2)
  const { position } = terrain.attributes
  const bed = new Uint8Array(position.count)
  const colors = new Float32Array(position.count * 3)
  const c = new T.Color(),
    sand = new T.Color('#d7ba83'),
    sage = new T.Color('#92a455'),
    moss = new T.Color('#667947')
  const r = generator(19879)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i),
      y = elevation(x, z),
      dist = shore(x, z)
    bed[i] = min(255, max(0, Math.round((y + 1.1) * 39)))
    position.setY(i, y)
    const verdure =
      sin(x * 0.55 + sin(z * 0.79)) * cos(z * 0.85) * 0.19 + 0.55 + 0.11 * cos(x * 2.6 + z) + r() * 0.11
    c.copy(sage).lerp(moss, verdure)
    const hill = smooth(25, 47, max(abs(x), -z))
    c.lerp(sand, (1 - hill) * (0.42 + 0.29 * sin(z * 0.49) * cos(x * 0.41))).lerp(
      sand,
      1 - smooth(0.48, 1.57, dist),
    )
    if (y < 0.34) c.multiplyScalar(0.61)
    c.multiplyScalar(0.87 + 0.22 * r()).toArray(colors, i * 3)
  }
  terrain.setAttribute('color', new T.BufferAttribute(colors, 3))
  terrain.computeVertexNormals()
  return { terrain, bed, colors }
}
export function coastland(world, contacts) {
  const { terrain, bed, colors } = relief()
  const { position } = terrain.attributes
  const c = new T.Color()
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    map: paving(contacts),
    roughness: 1,
  })
  // The lane texture carries contact shading too. Keep the paths distinct
  // from the darker grass by bleaching a narrow band under each paved walk.
  const overlay = document.createElement('canvas')
  overlay.width = overlay.height = 1024
  const guide = overlay.getContext('2d')
  guide.scale(1024 / span, 1024 / span)
  guide.translate(span / 2, span / 2)
  guide.strokeStyle = '#fff'
  guide.lineJoin = guide.lineCap = 'round'
  for (const [w, p] of roads) {
    guide.lineWidth = w + 0.15
    guide.beginPath()
    for (const point of p) guide.lineTo(...point)
    guide.stroke()
  }
  const pixels = guide.getImageData(0, 0, 1024, 1024).data
  const chalk = new T.Color('#faf5e8')
  for (let i = 0; i < position.count; i++) {
    const idx =
      4 * (Math.min(1023, (i % (res + 1)) * 2) + Math.min(1023, Math.floor(i / (res + 1)) * 2) * 1024)
    if (pixels[idx + 3])
      c.fromArray(colors, i * 3)
        .lerp(chalk, pixels[idx + 3] / 262)
        .toArray(colors, i * 3)
  }
  const land = new T.Mesh(terrain, material)
  land.receiveShadow = true
  land.name = '九湾河流域'
  world.add(land)
  const map = new T.DataTexture(bed, res + 1, res + 1, T.RedFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// Ring-shaped ridges, fluted cliffs and distant islets surround the open estuary.
export function mountains(world) {
  const r = generator(176)
  const v = [],
    col = [],
    index = []
  const grey = new T.Color(0x657d74),
    green = new T.Color(0x345f4a),
    shadow = new T.Color(0x2e534f),
    haze = new T.Color(0x7fa49a),
    c = new T.Color()
  function range(x, z, w, h, d, phase) {
    const base = v.length / 3,
      n = 51,
      m = 31
    const wind = (r() - 0.5) * h * 0.47
    for (let j = 0; j <= m; j++) {
      const u = j / m
      const rad = (1 - u) ** 0.4 * (1 - 0.29 * Math.sin(u * 2.8))
      for (let i = 0; i < n; i++) {
        const a = (2 * PI * i) / n
        const rib = sin(7 * a + phase + u * 0.87) * 0.101 + 0.078 * sin(13 * a + phase - u * 0.83)
        const t =
          rad *
          (1 +
            rib +
            0.094 * sin(4 * a + u * 3.1) +
            0.031 * sin(4 * phase + a * 9 + u * 12) +
            r() * 0.068)
        const rise = 0.036 * sin(8 * a + phase) + 0.073 * sin(3 * a + phase) + 0.017 * r()
        const y = h * (u + rise * sin(PI * u)) - 1.9
        v.push(x + w * t * cos(a) + wind * u, y, z + d * t * sin(a))
        c.copy(green).lerp(
          grey,
          smooth(0.1, 0.54, u) * (1 - smooth(0.81, 0.99, u)) * smooth(-0.2, 0.06, rib),
        )
        c.lerp(shadow, 0.23 + r() * 0.2)
          .multiplyScalar(0.89 + rib + 0.34 * r())
          .lerp(haze, 0.56 * (1 - smooth(0.06, 0.58, u)) + 0.22 * smooth(45, 85, Math.hypot(x, z)))
          .toArray(col, col.length)
        if (j < m) {
          const k = base + j * n + i,
            b = base + j * n + ((i + 1) % n)
          index.push(k, k + n, b, b, k + n, b + n)
        }
      }
    }
  }
  for (let i = 0; i < 53; i++) {
    const a = PI * 2 * r(),
      rad = 89 + r() * 52
    if (sin(a) > 0.52) continue
    range(rad * cos(a), rad * sin(a), 20 + r() * 29, 17 + r() * 39, 22 + r() * 21, r() * 7)
  }
  for (let side of [-1, 1])
    for (let i = 0; i < 8; i++) {
      const x = side * (51 + r() * 24),
        z = 26 - i * 10
      range(x, z, 9 + r() * 12, 7 + r() * 21, 10 + r() * 12, r() * 6)
    }
  for (let i = 0; i < 10; i++)
    range(i * 12 - 55, -51 - r() * 14, 12 + r() * 12, 9 + r() * 15, 12 + r() * 8, r() * 6)
  for (const [x, z, w, h] of [
    [47, 43, 6, 5],
    [-53, 51, 11, 8],
    [68, 56, 14, 12],
    [-24, 101, 12, 8],
    [28, 120, 18, 18],
    [73, 119, 28, 16],
  ])
    range(x, z, w, h, w * 0.81, r() * 6)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: false }))
  mesh.name = '海上层峦'
  world.add(mesh)
}
export function tideSheet(world, bed) {
  const shader = {
    name: '东海',
    uniforms: {
      color: { value: null },
      textureMatrix: { value: null },
      tDiffuse: { value: null },
      bed: { value: null },
      time: { value: 0 },
      dusk: { value: 0 },
      mist: { value: null },
      hazeStart: { value: 80 },
      clarity: { value: 1 },
    },
    vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 uvReflect;
    varying vec3 p;
    void main(){
      uvReflect=textureMatrix*vec4(position,1.);
      p=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying vec4 uvReflect;
    varying vec3 p;
    uniform sampler2D tDiffuse,bed;
    uniform float time,dusk,clarity,hazeStart;
    uniform vec3 mist;
    float hash(vec2 p) {return fract(sin(dot(p,vec2(35.7,91.3)))*8743.71);}
    float noise(vec2 p){vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
      return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);}
    void main(){
      vec2 st=p.xz*vec2(1.1,4.);
      vec2 scroll=vec2(time*.36,time*.22);
      float big=noise(st*.32+scroll*.22);
      float m=noise(st+scroll+big*2.);
      float small=noise(st*1.88-scroll*1.2+m);
      vec2 bedUv=p.xz/144.+.5;
      float depth=p.y+1.1-texture2D(bed,bedUv).r*255./39.;
      if(max(abs(p.x),abs(p.z))>71.)depth=2.;
      float edge=1.-smoothstep(-.12,.21,max(0.,depth)+.15*(m-.52));
      vec3 dir=normalize(cameraPosition-p);
      vec3 sea=mix(vec3(.004,.115,.155),vec3(.035,.252,.213),1.-smoothstep(24.,57.,p.z));
      sea+=vec3(.021,.10,.091)*(m*.65+big-.76);
      sea=mix(sea,vec3(.29,.56,.44),1.-smoothstep(.0,1.05,depth));
      sea*=1.-dusk*.5;
      vec2 wave=vec2(small-.5,m-.5+small*.37-.185);
      vec3 refl=texture2D(tDiffuse,clamp(uvReflect.xy/uvReflect.w+wave*vec2(.009,.024),0.,1.)).rgb;
      float fresnel=pow(1.-abs(dir.y),2.);
      vec3 result=mix(sea,refl,clarity*(.20+fresnel*.55));
      float head=sin(p.z*8.+big*4.-time*1.11);
      float glint=smoothstep(.69,.91,.58*m+.42*small)*(.53+.47*head);
      result+=vec3(1.,.88,.64)*glint*(1.05+1.2*big);
      result+=vec3(.77,.95,.79)*edge*(.38+.47*small);
      float distanceToEye=length(cameraPosition-p);
      result=mix(result,mist,smoothstep(hazeStart,hazeStart+94.,distanceToEye));
      gl_FragColor=vec4(result,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }
  const sea = new Reflector(new T.PlaneGeometry(540, 540), {
    textureWidth: 1024,
    textureHeight: 768,
    multisample: 0,
    shader,
  })
  sea.name = '东海潮面'
  sea.rotation.x = -PI / 2
  sea.material.uniforms.bed.value = bed
  sea.material.uniforms.mist.value = world.fog.color
  const mirror = sea.onBeforeRender
  let redraw = true
  sea.onBeforeRender = function (...args) {
    if (redraw) {
      mirror.apply(this, args)
      redraw = false
    }
  }
  world.add(sea)
  return {
    sea,
    refresh() {
      redraw = true
    },
  }
}
