import * as THREE from 'three'

/**
 * Clear acrylic for the float's tube and top cap (clear in the team's CAD),
 * so the parts inside show through.
 *
 * Built as a small shader rather than three's transmission, because the
 * canvas is transparent (the page shows behind it) and
 * transmission would turn the empty parts of the tube milky white.
 * The tube is nearly invisible face-on, thickens toward its edges like
 * real acrylic, and carries two tall studio highlights. On the white half
 * the edges darken instead of brighten, which is what clear plastic does
 * against white. Output is premultiplied, so highlights stay bright on a
 * see-through body.
 */
const vertex = /* glsl */ `
  attribute float aOuter;
  varying vec3 vN;
  varying vec3 vV;
  varying float vOuter;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = -mv.xyz;
    vOuter = aOuter;
    gl_Position = projectionMatrix * mv;
  }
`

const fragment = /* glsl */ `
  uniform vec3 uTint;
  uniform vec3 uRim;
  uniform float uBody;
  uniform float uEdge;
  uniform float uSpec;
  uniform float uFade;
  varying vec3 vN;
  varying vec3 vV;
  varying float vOuter;
  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vV);
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 3.0);
    // The far wall's inner surface is fainter than the near wall's outer one.
    float outer = mix(0.45, 1.0, vOuter);
    float a = mix(uBody, uEdge, fres) * outer;
    vec3 body = mix(uTint, uRim, fres);
    // Studio reflections: a tall soft box to the right, a narrower one left.
    vec3 r = reflect(-v, n);
    float boxR = smoothstep(0.40, 0.50, r.x) * (1.0 - smoothstep(0.76, 0.86, r.x));
    float boxL = smoothstep(0.60, 0.68, -r.x) * (1.0 - smoothstep(0.80, 0.86, -r.x));
    float s = (boxR + boxL * 0.5) * uSpec * vOuter * (0.6 + 0.4 * fres);
    s += pow(fres, 2.0) * 0.22 * outer * step(0.5, uRim.x); // glowing rim, black half only
    s = clamp(s, 0.0, 1.0);
    // Premultiplied: the highlight layer over the tinted body.
    gl_FragColor = vec4(vec3(s) + body * a * (1.0 - s), s + a * (1.0 - s)) * uFade;
  }
`

/** Marks each vertex of a tube as outer surface (1) or inner surface (0). */
function markOuter(geometry: THREE.BufferGeometry) {
  if (geometry.getAttribute('aOuter')) return
  const pos = geometry.getAttribute('position')
  const nor = geometry.getAttribute('normal')
  const outer = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    // The tube stands on the y axis: outward normals point away from it.
    outer[i] = pos.getX(i) * nor.getX(i) + pos.getZ(i) * nor.getZ(i) >= 0 ? 1 : 0
  }
  geometry.setAttribute('aOuter', new THREE.BufferAttribute(outer, 1))
}

/** Turn a mesh into clear acrylic (drawn after everything else). */
export function makeGlass(mesh: THREE.Mesh, tone: 'paper' | 'ink') {
  const paper = tone === 'paper'
  mesh.geometry = mesh.geometry.clone()
  markOuter(mesh.geometry)
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uTint: { value: new THREE.Vector3().setScalar(paper ? 0.8 : 0.75) },
      uRim: { value: new THREE.Vector3().setScalar(paper ? 0.12 : 1) },
      uBody: { value: paper ? 0.1 : 0.04 },
      uEdge: { value: paper ? 0.92 : 0.5 },
      uSpec: { value: paper ? 0.55 : 0.7 },
      uFade: { value: 1 },
    },
    side: THREE.FrontSide,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    // The tube's end rests exactly on the cap; let the cap win there.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  })
  mesh.material = material
  // After the parts inside and the water specks, so it lies over them.
  mesh.renderOrder = 3
  if (paper) {
    // The far wall: mostly white, so the page's flowing lines stay faint
    // through the float instead of tangling with its parts. Only the outer
    // surface counts; the near wall's inside also faces away from the
    // camera, and drawing that would fog the parts themselves.
    const back = new THREE.Mesh(
      mesh.geometry,
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: /* glsl */ `
          varying float vOuter;
          void main() {
            if (vOuter < 0.5) discard;
            gl_FragColor = vec4(1.0, 1.0, 1.0, 0.8);
          }
        `,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 2,
      }),
    )
    back.renderOrder = -1
    back.raycast = () => {}
    mesh.add(back)
  }
  return material
}
