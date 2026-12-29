import * as T from 'three'

// Crop the directional light's orthographic projection around the visible
// part of the board. Light direction stays fixed. Even a building behind the
// camera can cast onto these receivers. Quantization avoids sub-texel drift.
// Clip all six faces of the scenery box by the view's four side planes.
// The near and far planes lie outside the board. Extremes of a linear light
// projection occur at vertices, including newly cut corners on side walls.
const zone = []
for (const x of [-13, 13])
  for (const y of [-3.5, 4.6]) for (const z of [-13, 13]) zone.push(new T.Vector3(x, y, z))
const sides = [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 4, 6, 2],
  [1, 5, 7, 3],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
]
const frustum = new T.Frustum(),
  clipMatrix = new T.Matrix4()
const along = new T.Vector3(),
  right = new T.Vector3(),
  up = new T.Vector3()
function cut(poly, plane) {
  const out = []
  let a = poly.at(-1)
  let da = plane.distanceToPoint(a)
  for (const b of poly) {
    const db = plane.distanceToPoint(b)
    if (da >= 0 !== db >= 0) out.push(a.clone().lerp(b, da / (da - db)))
    if (db >= 0) out.push(b)
    a = b
    da = db
  }
  return out
}
export function aimShadow(sun, camera) {
  let left = -18,
    rightEdge = 18,
    bottom = -18,
    top = 18
  if (camera.zoom > 1.65) {
    camera.updateWorldMatrix(true, false)
    clipMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clipMatrix)
    along.copy(sun.position).normalize()
    right.set(along.z, 0, -along.x).normalize()
    up.crossVectors(along, right)
    let xMin = Infinity,
      xMax = -Infinity,
      yMin = Infinity,
      yMax = -Infinity
    for (const side of sides) {
      let poly = side.map((i) => zone[i])
      for (let j = 0; j < 4 && poly.length; j++) poly = cut(poly, frustum.planes[j])
      for (const p of poly) {
        const x = p.dot(right),
          y = p.dot(up)
        xMin = Math.min(xMin, x)
        xMax = Math.max(xMax, x)
        yMin = Math.min(yMin, y)
        yMax = Math.max(yMax, y)
      }
    }
    if (xMax > xMin && yMax > yMin) {
      left = Math.floor(xMin - 0.5)
      rightEdge = Math.ceil(xMax + 0.5)
      top = Math.ceil(yMax + 0.5)
      bottom = Math.floor(yMin - 0.5)
    }
  }
  const cam = sun.shadow.camera
  if (cam.left === left && cam.right === rightEdge && cam.top === top && cam.bottom === bottom)
    return false
  Object.assign(cam, { left, right: rightEdge, top, bottom })
  cam.updateProjectionMatrix()
  const span = Math.max(rightEdge - left, top - bottom)
  sun.shadow.normalBias = Math.min(0.019, 0.00053 * span)
  sun.shadow.bias = -Math.min(0.00026, 0.0000073 * span)
  return true
}

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`
// In an orthographic view each pixel has a constant world-space size.
// Infer the face tangent from the flatter side of each depth discontinuity.
// Use world distances for both terms so the effect survives a change in DPI.
const depth = `
varying vec2 vUv;
uniform sampler2D depths;
uniform vec2 pixel, metre;
uniform float span;
uniform vec2 origin;
float heightAt(vec2 p){return (1.-texture2D(depths,p).r)*span;}
`
const shadeShader =
  depth +
  `
float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
void main() {
  float z=heightAt(vUv);
  if(z<.001){gl_FragColor=vec4(0.);return;}
  vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
  float l=z-heightAt(vUv-dx),r=heightAt(vUv+dx)-z;
  float d=z-heightAt(vUv-dy),u=heightAt(vUv+dy)-z;
  vec2 slope=vec2(abs(l)<abs(r)?l:r,abs(d)<abs(u)?d:u)/metre;
  vec3 normal=normalize(vec3(-slope,1.));
  float a=noise(gl_FragCoord.xy+origin)*6.283185;
  vec2 direction=vec2(cos(a),sin(a));
  float total=0.;
  const mat2 stepAngle=mat2(-.73737,.67549,-.67549,-.73737);
  for(int i=0;i<20;i++){
    float f=(float(i)+.5)/20.;
    vec2 offset=direction*(max(.009,metre.x*1.18)+.40*f*f);
    vec2 sampleUV=vUv+pixel*offset/metre;
    vec3 ray=vec3(offset,heightAt(sampleUV)-z);
    float radius=length(ray);
    float weight=1.-smoothstep(.05,.55,radius);
    float bias=.0015+min(.008,.14*metre.x);
    total+=weight*max(0.,(dot(normal,ray)-bias)/radius-.055);
    direction=stepAngle*direction;
  }
  gl_FragColor=vec4(min(1.,total*.16),0.,0.,1.);
}`
const compositeShader =
  depth +
  `
uniform sampler2D lightBuffer,shade;
uniform float strength;
void main(){
  float h=heightAt(vUv);
  vec4 color=texture2D(lightBuffer,vUv);
  if(h>.001){
    // Reject samples across silhouettes to leave sky and foreground clean.
    float weight=0., sum=0.;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      vec2 at=vUv+pixel*vec2(float(i),float(j));
      float gap=abs(heightAt(at)-h)/max(.01,metre.x*2.5);
      float k=1./((1.+gap*gap)*float(1+i*i+j*j));
      sum+=k*texture2D(shade,at).r;
      weight+=k;
    }
    float ao=sum*strength/weight;
    float peak=max(color.r,max(color.g,color.b));
    color.rgb*=1.-min(.58,ao)*(1.-smoothstep(.74,1.9,peak));
    #ifdef TONE_MAPPING
      color.rgb=toneMapping(color.rgb);
    #endif
  }
  gl_FragColor=color;
  #include <colorspace_fragment>
}`

// Extend each crop by the world-space sample radius, plus the one-pixel
// bilateral filter. Scene and sun are shared by all tiles in one still.
export function photoGrid(width, height, metresPerPixel) {
  const margin = Math.ceil(Math.max(0.009 / metresPerPixel, 1.18) + 0.4 / metresPerPixel) + 3
  const edge = Math.max(512, 1344 - 2 * margin)
  const dw = Math.ceil(width / Math.ceil(width / edge))
  const dh = Math.ceil(height / Math.ceil(height / edge))
  const tiles = []
  for (let y = 0; y < height; y += dh)
    for (let x = 0; x < width; x += dw) {
      const w = Math.min(dw, width - x),
        h = Math.min(dh, height - y)
      // Slide the overlap inwards at picture edges. Identical buffer sizes
      // throughout the pass avoid texture reallocation and framebuffer churn.
      const tw = Math.min(width, dw + 2 * margin),
        th = Math.min(height, dh + 2 * margin)
      const left = Math.max(0, Math.min(width - tw, x - margin))
      const bottom = Math.max(0, Math.min(height - th, y - margin))
      tiles.push({ x, y, w, h, left, bottom, tw, th })
    }
  return tiles
}

// A full-size CPU canvas holds the result. The default WebGL framebuffer,
// MSAA colour, depth and occlusion attachments never have to be photo sized.
// Read each tile in the same task in which it was drawn (no preserveDrawingBuffer).
export function captureBoard(renderer, camera, sky, edge, draw) {
  const size = renderer.getSize(new T.Vector2()),
    ratio = renderer.getPixelRatio()
  const scale = edge / Math.max(size.x, size.y)
  const width = Math.max(1, Math.round(size.x * scale)),
    height = Math.max(1, Math.round(size.y * scale))
  const result = renderer.domElement.ownerDocument.createElement('canvas')
  result.width = width
  result.height = height
  const pixels = result.getContext('2d', { alpha: false })
  if (!pixels) throw Error('此设备无法创建照片画布，请缩小照片尺寸。')
  const metres =
    Math.min((camera.right - camera.left) / width, (camera.top - camera.bottom) / height) / camera.zoom
  const grid = photoGrid(width, height, metres)
  const view = camera.view
  const repeat = sky.repeat.clone(),
    offset = sky.offset.clone()
  camera.view = null
  try {
    renderer.setDrawingBufferSize(grid[0].tw, grid[0].th, 1)
    for (const { x, y, w, h, left, bottom, tw, th } of grid) {
      camera.setViewOffset(width, height, left, height - bottom - th, tw, th)
      sky.repeat.set((repeat.x * tw) / width, (repeat.y * th) / height)
      sky.offset.set(offset.x + (repeat.x * left) / width, offset.y + (repeat.y * bottom) / height)
      draw()
      pixels.drawImage(renderer.domElement, x - left, bottom + th - y - h, w, h, x, height - y - h, w, h)
    }
    return result
  } finally {
    camera.view = view
    camera.updateProjectionMatrix()
    sky.repeat.copy(repeat)
    sky.offset.copy(offset)
    sky.updateMatrix()
    renderer.setDrawingBufferSize(size.x, size.y, ratio)
  }
}

export function closeLight(renderer) {
  // Without floating point color attachments keep the native tone mapper.
  if (!renderer.extensions.has('EXT_color_buffer_float')) return
  const lit = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: Math.min(4, renderer.capabilities.maxSamples),
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const shade = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat, depthBuffer: false })
  const uniforms = {
    depths: { value: lit.depthTexture },
    lightBuffer: { value: lit.texture },
    shade: { value: shade.texture },
    pixel: { value: new T.Vector2() },
    metre: { value: new T.Vector2() },
    span: { value: 1 },
    origin: { value: new T.Vector2() },
    strength: { value: 1 },
  }
  const create = (fragmentShader, toneMapped) =>
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped,
    })
  const contact = create(shadeShader, false),
    composite = create(compositeShader, true)
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), contact)
  quad.frustumCulled = false
  const eye = new T.Camera()
  const size = new T.Vector2()
  function illuminate(draw, width, height) {
    lit.setSize(width, height)
    shade.setSize(width, height)
    uniforms.pixel.value.set(1 / width, 1 / height)
    renderer.setRenderTarget(lit)
    draw()
    renderer.setRenderTarget(shade)
    quad.material = contact
    renderer.render(quad, eye)
    renderer.setRenderTarget(null)
    quad.material = composite
  }
  function render(camera, look, draw) {
    const { x: w, y: h } = renderer.getDrawingBufferSize(size)
    const tile = camera.view?.enabled ? camera.view : null
    uniforms.span.value = camera.far - camera.near
    uniforms.metre.value.set(
      (camera.right - camera.left) / camera.zoom / (tile?.fullWidth ?? w),
      (camera.top - camera.bottom) / camera.zoom / (tile?.fullHeight ?? h),
    )
    uniforms.strength.value = look === 'storybook' ? 0.61 : 0.9
    uniforms.origin.value.set(tile?.offsetX ?? 0, tile ? tile.fullHeight - tile.offsetY - h : 0)
    try {
      illuminate(draw, w, h)
      renderer.render(quad, eye)
    } finally {
      renderer.setRenderTarget(null)
    }
  }
  function shrink() {
    lit.setSize(1, 1)
    shade.setSize(1, 1)
  }
  function dispose() {
    lit.dispose()
    shade.dispose()
    contact.dispose()
    composite.dispose()
    quad.geometry.dispose()
  }
  return { render, shrink, dispose }
}
