import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { TISSUE_LOOK, type MeshInfo } from "./anatomy";
import { SITES, type Block } from "./scan";

type Piece = {
  info: MeshInfo;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  explode: THREE.Vector3;
  /** Extra displacement from being pulled out by hand. */
  pulled: THREE.Vector3;
  pulledTarget: THREE.Vector3;
  glow: number;
  /** 1 solid, near 0 when seen through. */
  solid: number;
  /** The tissue's own opacity. */
  opacity: number;
  /** How solid it stays when the organ is seen through. */
  ghost: number;
};

export type StageEvents = {
  onHover: (part: string | null) => void;
  onSelect: (part: string | null) => void;
  onExplode: (amount: number) => void;
  /** Every frame: where the labelled part sits on the stage in pixels, or null. */
  onAnchor: (at: { x: number; y: number; behind: boolean } | null) => void;
};

/** On a scan, vessels stay faintly visible around a finding: how close they are is what matters. */
const GHOST: Record<string, number> = { lesion: 1, vein: 0.34, artery: 0.34, portal: 0.34, airway: 0.34 };
/** Rough centre lines down the airway, in the lung model's own coordinates. */
const WINDPIPE = [[-0.031, 0.86, 0.33], [-0.031, 0.691, 0.259], [-0.024, 0.55, 0.166], [-0.017, 0.42, 0.078], [-0.015, 0.285, 0.005]];
const AIR = [
  [[0.082, 0.22, -0.03], [0.179, 0.144, -0.061], [0.28, 0.119, -0.08], [0.364, 0.119, -0.036], [0.431, 0.032, -0.027]],
  [[0.082, 0.22, -0.03], [0.179, 0.17, -0.05], [0.25, 0.21, -0.04], [0.307, 0.294, -0.02], [0.307, 0.369, -0.072]],
  [[0.082, 0.22, -0.03], [0.207, 0.108, -0.078], [0.299, 0.012, -0.14], [0.365, -0.148, -0.209], [0.383, -0.237, -0.227]],
  [[-0.071, 0.249, -0.013], [-0.14, 0.19, -0.035], [-0.24, 0.2, -0.03], [-0.309, 0.283, -0.003], [-0.306, 0.362, 0.019]],
  [[-0.071, 0.249, -0.013], [-0.149, 0.143, -0.055], [-0.2, 0.06, -0.085], [-0.25, -0.02, -0.03], [-0.31, -0.05, 0.05]],
  [[-0.071, 0.249, -0.013], [-0.149, 0.143, -0.055], [-0.181, 0.072, -0.082], [-0.25, -0.08, -0.1], [-0.323, -0.221, -0.22]],
].map((branch) => [...WINDPIPE, ...branch]);
const COLD = new THREE.Color("#1557c0");
const MILD = new THREE.Color("#9fc3d6");
const WARM = new THREE.Color("#f0703a");
const PLAQUE = new THREE.Color("#e8c34a");
const HIGHLIGHT = new THREE.Color("#f2a33a");
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** Rough centre lines through the chambers, in the heart model's own coordinates. */
const FLOW: { side: "right" | "left"; path: number[][] }[] = [
  { side: "right", path: [[-0.72, 0.86, -0.05], [-0.62, 0.42, -0.02], [-0.47, -0.04, 0.02], [-0.24, -0.17, 0.13], [0.12, -0.24, 0.27], [-0.05, 0.14, 0.33], [-0.16, 0.36, 0.24], [-0.18, 0.52, 0.02], [-0.55, 0.5, -0.17]] },
  { side: "right", path: [[-0.45, -0.76, -0.36], [-0.45, -0.4, -0.2], [-0.47, -0.08, 0], [-0.24, -0.17, 0.13], [0.2, -0.32, 0.24], [0, 0.1, 0.33], [-0.16, 0.36, 0.24], [-0.14, 0.53, 0], [0.12, 0.55, -0.16]] },
  { side: "left", path: [[0.12, 0.36, -0.42], [-0.12, 0.22, -0.3], [-0.24, 0.14, -0.22], [-0.09, 0, -0.11], [0.36, -0.2, -0.04], [0.08, 0.02, 0.01], [-0.22, 0.18, 0.05], [-0.33, 0.4, 0.1], [-0.4, 0.74, 0.03]] },
  { side: "left", path: [[-0.82, 0.2, -0.4], [-0.55, 0.2, -0.32], [-0.3, 0.13, -0.22], [-0.09, 0, -0.11], [0.42, -0.12, -0.1], [0.1, 0.03, 0], [-0.22, 0.18, 0.05], [-0.33, 0.4, 0.08], [-0.38, 0.74, 0.01]] },
];

/** The turn that brings a direction to face the camera, with the head kept up. */
function facing(view: number[]) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3().fromArray(view).normalize(), new THREE.Vector3(0, 0, 1));
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  return q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(up.x, up.y)));
}

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.02, 80);
  private pivot = new THREE.Group();
  private pieces: Piece[] = [];
  private raycaster = new THREE.Raycaster();
  private clock = performance.now();
  private spin = new THREE.Vector2();
  /** Rotation from the hand that has not been shown yet. */
  private owed = new THREE.Vector2();
  /** The user's zoom, on top of the framing that keeps the whole organ in view. */
  private zoomed = 0.75;
  private zoomTarget = 1;
  private distance = 5;
  private focus = new THREE.Vector3();
  private reach = 1;
  /** A scan shares the stage with its CT, so it sits closer to fill its half. */
  private near = 1;
  private explodeAmount = 0;
  private explodeTarget = 0;
  private cutLocal: THREE.Plane | null = null;
  private cutTarget = new THREE.Plane();
  private cutWorld = new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e3);
  private hovered: string | null = null;
  private selected: string | null = null;
  private hidden = new Set<string>();
  private isolated: string | null = null;
  private held: { part: string; plane: THREE.Plane; from: THREE.Vector3; start: THREE.Vector3 } | null = null;
  private mark: { part: string; piece: Piece; point: THREE.Vector3; behind: boolean; at: number } | null = null;
  private through = false;
  private drifting = false;
  private turnTo: THREE.Quaternion | null = null;
  private flowing: "right" | "left" | "both" | "air" | null = null;
  private flow: { mesh: THREE.InstancedMesh; curves: THREE.CatmullRomCurve3[]; each: number } | null = null;
  private closeUp: { part?: string; point?: THREE.Vector3; reach: number } | null = null;
  private block: { part: string; point: THREE.Vector3 } | null = null;
  /** Degrees outside, which colours the air as it comes in. */
  private outside = 0;
  private loadToken = 0;
  private observer: ResizeObserver;
  private cleanups: (() => void)[] = [];

  constructor(
    private host: HTMLElement,
    private events: StageEvents,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.74;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.75;
    pmrem.dispose();

    const key = new THREE.DirectionalLight("#fff1e2", 2.2);
    key.position.set(-2.4, 3.6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 5;
    key.shadow.intensity = 0.6;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.1, far: 14 });
    const rim = new THREE.DirectionalLight("#dfe9f2", 0.7);
    rim.position.set(3, 1.5, -3.5);
    this.scene.add(key, rim, this.pivot);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.bindPointer();
    this.renderer.setAnimationLoop(this.tick);
  }

  dispose() {
    this.loadToken++;
    this.observer.disconnect();
    this.cleanups.forEach((f) => f());
    this.renderer.setAnimationLoop(null);
    this.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  async load(url: string, info: MeshInfo[], tissues: Record<string, string>, view: number[], scan = false) {
    const token = ++this.loadToken;
    const gltf = await loader.loadAsync(url);
    if (token !== this.loadToken) return;
    this.clear();
    // Lung vessels are so dense that they would bury a finding.
    const lungs = Object.values(tissues).includes("airway");
    const byName = new Map(info.map((i) => [i.mesh, i]));
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((node) => {
      const source = node as THREE.Mesh;
      const meta = source.isMesh ? (byName.get(source.name) ?? byName.get(source.parent?.name ?? "")) : undefined;
      if (!meta) return;
      const mesh = new THREE.Mesh(source.geometry, this.material(tissues[meta.part]));
      // Quantised geometry carries its scale on the node, so keep it on an inner transform.
      mesh.matrixAutoUpdate = false;
      mesh.geometry.boundsTree = new MeshBVH(mesh.geometry, { indirect: true });
      mesh.raycast = acceleratedRaycast;
      mesh.userData.base = source.matrixWorld.clone();
      mesh.castShadow = mesh.receiveShadow = !mesh.material.transparent;
      this.pivot.add(mesh);
      this.pieces.push({
        info: meta,
        mesh,
        explode: new THREE.Vector3().fromArray(meta.explode),
        pulled: new THREE.Vector3(),
        pulledTarget: new THREE.Vector3(),
        glow: 0,
        solid: 1,
        opacity: mesh.material.opacity,
        ghost: (scan && (GHOST[tissues[meta.part]] ?? 0) * (lungs && tissues[meta.part] !== "lesion" ? 0.4 : 1)) || (info.length > 25 ? 0.022 : 0.13),
      });
    });
    this.pivot.quaternion.copy(facing(view));
    this.turnTo = null;
    this.zoomed = 0.75;
    this.zoomTarget = 1;
    this.near = scan ? 0.8 : 1;
    this.frame(1);
  }

  private clear() {
    for (const p of this.pieces) {
      this.pivot.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.pieces = [];
    this.mark = null;
    this.isolated = this.hovered = this.selected = this.held = null;
    this.explodeAmount = this.explodeTarget = 0;
    this.setFlow(null);
    this.block = this.closeUp = null;
    this.through = false;
    this.cutLocal = null;
    this.spin.set(0, 0);
    this.owed.set(0, 0);
  }

  private material(tissue: string) {
    const look = TISSUE_LOOK[tissue] ?? {};
    const material = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: look.roughness ?? 0.48,
      clearcoat: look.wet ?? 0.35,
      clearcoatRoughness: 0.32,
      side: THREE.DoubleSide,
      transparent: look.opacity !== undefined,
      opacity: look.opacity ?? 1,
      depthWrite: look.opacity === undefined,
      clippingPlanes: [this.cutWorld],
      clipShadows: true,
    });
    this.renderer.localClippingEnabled = true;
    const bump = look.bump ?? 0.5;
    // The texture strength is written into the shader, so it has to be part of the cache key.
    material.customProgramCacheKey = () => `tissue-${bump}`;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCutNormal = { value: this.cutWorld.normal };
      shader.uniforms.uCutOn = this.cutOn;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vTissue;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTissue = mat3(length(modelMatrix[0].xyz), 0., 0., 0., length(modelMatrix[1].xyz), 0., 0., 0., length(modelMatrix[2].xyz)) * position;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vTissue;
          uniform vec3 uCutNormal;
          uniform float uCutOn;
          float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float noise3(vec3 x) {
            vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
          }
          float tissueHeight(vec3 p) { return noise3(p * 38.0) * 0.65 + noise3(p * 95.0) * 0.35; }`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          // Seen through a cut, a back face is the inside of solid tissue: shade it as the flat cut surface.
          vec3 cutColour = vec3(0.0);
          bool cutFace = !gl_FrontFacing && uCutOn > 0.5;
          if (cutFace) {
            normal = normalize((viewMatrix * vec4(-uCutNormal, 0.0)).xyz);
            cutColour = diffuseColor.rgb * 0.95 + vec3(0.035, 0.012, 0.01);
            cutColour *= 0.94 + 0.12 * noise3(vTissue * 60.0);
          } else {
            float fade = 1.0 - smoothstep(0.004, 0.02, length(fwidth(vTissue)));
            float h = tissueHeight(vTissue) * ${(bump * 0.006).toFixed(5)} * fade;
            vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
            vec3 r1 = cross(py, normal), r2 = cross(normal, px);
            float det = dot(px, r1);
            vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
            normal = normalize(abs(det) * normal - grad);
          }`,
        )
        // The real back face sits deeper than the cut, so its shadows would be wrong: use flat colour.
        .replace("#include <opaque_fragment>", "if (cutFace) outgoingLight = cutColour + totalEmissiveRadiance;\n#include <opaque_fragment>");
    };
    return material;
  }

  private cutOn = { value: 0 };

  // Controls

  rotate(dx: number, dy: number) {
    this.spin.set(dx, dy);
    this.turn(dx, dy);
  }

  /** Like rotate, but spread over the next few frames: the camera is slower than the screen. */
  glide(dx: number, dy: number) {
    this.owed.x += dx;
    this.owed.y += dy;
  }

  roll(angle: number) {
    this.pivot.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -angle));
  }

  zoom(factor: number) {
    this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget * factor, 0.5, 4);
  }

  setExplode(amount: number) {
    this.explodeTarget = THREE.MathUtils.clamp(amount, 0, 1);
    this.events.onExplode(this.explodeTarget);
  }

  nudgeExplode(delta: number) {
    this.setExplode(this.explodeTarget + delta);
  }

  /** Cuts along a line on screen. x and y run 0 to 1; tilt 0 is an upright blade. */
  sliceAt(x: number, y: number, tilt: number) {
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.distance;
    const through = new THREE.Vector3((x * 2 - 1) * half * this.camera.aspect * 0.9, (1 - y * 2) * half * 0.9, 0);
    const world = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(-Math.cos(tilt), Math.sin(tilt), -0.55).normalize(), through);
    this.pivot.updateMatrixWorld();
    this.cutTarget.copy(world.applyMatrix4(this.pivot.matrixWorld.clone().invert()));
    this.cutLocal ??= this.cutTarget.clone();
  }

  /** Cuts on an anatomical plane. Offset runs -1 to 1 across the organ. */
  slicePlane(axis: "sagittal" | "coronal" | "axial", offset: number) {
    const normal = { sagittal: [-1, 0, 0], coronal: [0, 0, -1], axial: [0, -1, 0] }[axis];
    this.cutTarget.set(new THREE.Vector3().fromArray(normal), offset);
    this.cutLocal = this.cutTarget.clone();
  }

  /** Cuts level with a CT slice and keeps the part above it, so the face matches the slice as it is read. */
  sliceBelow(height: number) {
    this.cutTarget.set(new THREE.Vector3(0, 1, 0), -height);
    this.cutLocal ??= this.cutTarget.clone();
  }

  /** Fills the view with one part, or with the narrowing. */
  closeOn(part: string | null) {
    const pieces = this.pieces.filter((p) => p.info.part === part);
    if (this.block && this.block.part === part) this.closeUp = { point: this.block.point, reach: 0.3 };
    else this.closeUp = pieces.length ? { part: part!, reach: Math.max(0.3, Math.max(...pieces.map((p) => p.info.size)) * 2.4) } : null;
  }

  /** Draws a narrowing on a coronary artery by drawing its wall in towards the centre line. */
  narrow(block: Block | null) {
    const site = block && SITES[block.site];
    this.block = null;
    for (const p of this.pieces) {
      const { geometry, userData } = p.mesh;
      const first = userData.whole as { position: Float32Array; colour: Float32Array } | undefined;
      if (first) {
        geometry.attributes.position.array.set(first.position);
        geometry.attributes.color.array.set(first.colour);
        geometry.attributes.position.needsUpdate = geometry.attributes.color.needsUpdate = true;
      }
      if (!block || !site || !["lad", "left-coronary", "right-coronary"].includes(p.info.part)) continue;
      if (!first) this.unpack(p);
      const points = site.path.map((q) => new THREE.Vector3().fromArray(q));
      const legs = points.slice(1).map((q, i) => new THREE.Line3(points[i], q));
      const middle = legs.reduce((t, l) => t + l.distance(), 0) / 2;
      const position = geometry.attributes.position as THREE.BufferAttribute;
      const colour = geometry.attributes.color as THREE.BufferAttribute;
      const [v, near, best, tint] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i);
        let [gap, along, walked] = [Infinity, 0, 0];
        for (const leg of legs) {
          const t = leg.closestPointToPointParameter(v, true);
          leg.at(t, near);
          if (near.distanceTo(v) < gap) {
            gap = near.distanceTo(v);
            best.copy(near);
            along = walked + t * leg.distance();
          }
          walked += leg.distance();
        }
        if (gap > site.radius * 2) continue;
        const depth = Math.exp(-(((along - middle) / 0.034) ** 2));
        v.sub(best).multiplyScalar(1 - (block.percent / 100) * depth).add(best);
        position.setXYZ(i, v.x, v.y, v.z);
        tint.fromBufferAttribute(colour, i).lerp(PLAQUE, Math.min(1, depth * 1.2) * Math.min(1, block.percent / 40));
        colour.setXYZ(i, tint.r, tint.g, tint.b);
      }
      position.needsUpdate = colour.needsUpdate = true;
      if (p.info.part !== site.part) continue;
      let left = middle;
      const leg = legs.find((l) => (left <= l.distance() ? true : ((left -= l.distance()), false))) ?? legs[0];
      this.block = { part: site.part, point: leg.at(left / leg.distance(), new THREE.Vector3()) };
    }
  }

  /** Swaps packed whole-number vertices for plain ones that can be moved. */
  private unpack(p: Piece) {
    const { geometry, userData } = p.mesh;
    const base = userData.base as THREE.Matrix4;
    const turn = new THREE.Matrix3().getNormalMatrix(base);
    const { position, normal, color } = geometry.attributes;
    const [at, out, tone] = [0, 1, 2].map(() => new Float32Array(position.count * 3));
    const [v, c] = [new THREE.Vector3(), new THREE.Color()];
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(base).toArray(at, i * 3);
      v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray(out, i * 3);
      c.fromBufferAttribute(color as THREE.BufferAttribute, i).toArray(tone, i * 3);
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(at, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(out, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(tone, 3));
    geometry.computeBoundingSphere();
    geometry.boundsTree = new MeshBVH(geometry, { indirect: true });
    userData.whole = { position: at.slice(), colour: tone.slice() };
    userData.base = new THREE.Matrix4();
  }

  clearSlice() {
    this.cutLocal = null;
  }

  select(part: string | null) {
    this.selected = part;
    if (part) this.hidden.delete(part);
  }

  /** Fades everything but the selected part. */
  seeThrough(on: boolean) {
    this.through = on;
  }

  /** Turns the organ to be seen from a direction given as subject's left, up, front. */
  lookFrom(view: number[]) {
    this.turnTo = facing(view);
    this.spin.set(0, 0);
    this.owed.set(0, 0);
  }

  /** Slowly turns on its own, for the title page. */
  drift(on: boolean) {
    this.drifting = on;
  }

  resetZoom() {
    this.zoomTarget = 1;
  }

  setOutside(degrees: number) {
    this.outside = degrees;
  }

  setFlow(which: "right" | "left" | "both" | "air" | null) {
    if (which === this.flowing) return;
    this.flowing = which;
    if (this.flow) {
      this.pivot.remove(this.flow.mesh);
      this.flow.mesh.geometry.dispose();
      (this.flow.mesh.material as THREE.Material).dispose();
      this.flow = null;
    }
    if (!which) return;
    const paths = which === "air" ? AIR.map((path) => ({ side: "air", path })) : FLOW.filter((f) => which === "both" || f.side === which);
    const curves = paths.map((f) => ({ curve: new THREE.CatmullRomCurve3(f.path.map((p) => new THREE.Vector3().fromArray(p))), side: f.side }));
    const each = 34;
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(which === "air" ? 0.013 : 0.021, 12, 8), new THREE.MeshStandardMaterial({ roughness: 0.35 }), curves.length * each);
    curves.forEach(({ side }, c) => {
      for (let i = 0; i < each; i++) mesh.setColorAt(c * each + i, new THREE.Color(side === "right" ? "#1d3f96" : "#c3121f"));
    });
    mesh.frustumCulled = false;
    this.pivot.add(mesh);
    this.flow = { mesh, curves: curves.map((c) => c.curve), each };
  }

  setHidden(parts: Set<string>) {
    this.hidden = new Set(parts);
  }

  isolate(part: string | null) {
    this.isolated = part;
  }

  restore() {
    this.setExplode(0);
    this.clearSlice();
    this.held = this.closeUp = null;
    for (const p of this.pieces) p.pulledTarget.set(0, 0, 0);
  }

  // Picking. Coordinates run 0 to 1 across the whole stage.

  private aim(x: number, y: number) {
    this.raycaster.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), this.camera);
    return this.raycaster;
  }

  pick(x: number, y: number) {
    const meshes = this.pieces.filter((p) => p.mesh.visible).map((p) => p.mesh);
    const hits = this.aim(x, y)
      .intersectObjects(meshes, false)
      .filter((h) => !this.cutLocal || this.cutWorld.distanceToPoint(h.point) >= 0);
    // Look through clear layers to what is behind them, unless there is nothing else.
    const pieceOf = (h: THREE.Intersection) => this.pieces.find((p) => p.mesh === h.object)!;
    const hit = hits.find((h) => !pieceOf(h).mesh.material.transparent) ?? hits.find((h) => pieceOf(h).solid > 0.3) ?? hits[0];
    const piece = hit && pieceOf(hit);
    return piece ? { part: piece.info.part, point: hit.point } : null;
  }

  /** Whether a part shows at this spot, counting clear parts such as the cornea. */
  private shows(part: string | null, x: number, y: number) {
    const meshes = this.pieces.filter((p) => p.mesh.visible).map((p) => p.mesh);
    for (const hit of this.aim(x, y).intersectObjects(meshes, false)) {
      if (this.cutLocal && this.cutWorld.distanceToPoint(hit.point) < 0) continue;
      const piece = this.pieces.find((p) => p.mesh === hit.object)!;
      if (piece.info.part === part) return true;
      if (!piece.mesh.material.transparent) return false;
    }
    return false;
  }

  /** Like pick, but forgiving: a near miss still counts, so thin vessels can be pointed at. */
  pickNear(x: number, y: number) {
    const direct = this.pick(x, y);
    if (direct) return direct.part;
    const votes = new Map<string, number>();
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const near = this.pick(x + (Math.cos(angle) * 16) / this.host.clientWidth, y + (Math.sin(angle) * 16) / this.host.clientHeight);
      if (near) votes.set(near.part, (votes.get(near.part) ?? 0) + 1);
    }
    return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  /** Where a part can be seen right now, 0 to 1 across the stage. */
  spotOf(part: string) {
    const [selected, hovered] = [this.selected, this.hovered];
    this.selected = part;
    this.hovered = this.mark = null;
    const at = this.anchor();
    [this.selected, this.hovered, this.mark] = [selected, hovered, null];
    return at ? { x: at.x / this.host.clientWidth, y: at.y / this.host.clientHeight } : { x: 0.5, y: 0.5 };
  }

  hover(x: number, y: number) {
    this.setHover(this.pick(x, y)?.part ?? null);
  }

  setHover(part: string | null) {
    if (part === this.hovered) return;
    this.hovered = part;
    this.events.onHover(part);
  }

  grab(x: number, y: number) {
    const hit = this.pick(x, y);
    if (!hit) return false;
    const first = this.pieces.find((p) => p.info.part === hit.part)!;
    this.held = {
      part: hit.part,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), hit.point),
      from: hit.point.clone(),
      start: first.pulledTarget.clone(),
    };
    this.selected = hit.part;
    this.events.onSelect(hit.part);
    return true;
  }

  /** Takes hold of a named part from wherever the hand is, without moving it. */
  grabPart(part: string, x: number, y: number) {
    const pieces = this.pieces.filter((p) => p.info.part === part && this.isShown(p));
    if (!pieces.length) return false;
    const centre = pieces.reduce((t, p) => t.add(this.placeOf(p)), new THREE.Vector3()).divideScalar(pieces.length);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), centre.applyMatrix4(this.pivot.matrixWorld));
    const from = this.aim(x, y).ray.intersectPlane(plane, new THREE.Vector3());
    if (!from) return false;
    this.held = { part, plane, from, start: pieces[0].pulledTarget.clone() };
    return true;
  }

  private placeOf(p: Piece) {
    return new THREE.Vector3().fromArray(p.info.centre).addScaledVector(p.explode, this.explodeAmount).add(p.pulled);
  }

  drag(x: number, y: number) {
    if (!this.held) return;
    const to = this.aim(x, y).ray.intersectPlane(this.held.plane, new THREE.Vector3());
    if (!to) return;
    const move = to.sub(this.held.from).applyQuaternion(this.pivot.quaternion.clone().invert()).add(this.held.start);
    for (const p of this.pieces) if (p.info.part === this.held.part) p.pulledTarget.copy(move);
  }

  drop() {
    this.held = null;
  }

  private bindPointer() {
    const el = this.renderer.domElement;
    const active = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pulling = false;
    let span = 0;
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
    };
    const listen = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      el.addEventListener(type, fn, options);
      this.cleanups.push(() => el.removeEventListener(type, fn, options));
    };
    listen("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      active.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = active.size > 1 ? 99 : 0;
      span = 0;
      this.spin.set(0, 0);
      pulling = active.size === 1 && (e.shiftKey || e.button === 2) && this.grab(...at(e));
    });
    listen("pointermove", (e) => {
      const last = active.get(e.pointerId);
      if (!last) {
        if (e.pointerType === "mouse") this.hover(...at(e));
        return;
      }
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      active.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved += Math.abs(dx) + Math.abs(dy);
      if (active.size === 2) {
        const [a, b] = [...active.values()];
        const next = Math.hypot(a.x - b.x, a.y - b.y);
        if (span) this.zoom(next / span);
        span = next;
      } else if (pulling) this.drag(...at(e));
      else if (moved > 4) this.rotate(dx * 0.0065, dy * 0.0065);
    });
    const end = (e: PointerEvent) => {
      if (!active.delete(e.pointerId)) return;
      if (moved <= 4 && !pulling && e.type === "pointerup") {
        const part = this.pick(...at(e))?.part ?? null;
        this.selected = part;
        this.events.onSelect(part);
      }
      pulling = false;
      this.drop();
    };
    listen("pointerup", end);
    listen("pointercancel", end);
    listen("pointerleave", () => active.size === 0 && this.setHover(null));
    listen("contextmenu", (e) => e.preventDefault());
    listen(
      "wheel",
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * 0.0012));
      },
      { passive: false },
    );
  }

  private turn(dx: number, dy: number) {
    this.turnTo = null;
    const q = new THREE.Quaternion();
    this.pivot.quaternion.premultiply(q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx));
    this.pivot.quaternion.premultiply(q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy));
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private fade(p: Piece) {
    const { material } = p.mesh;
    const own = p.opacity;
    const clear = own < 1 || p.solid < 0.985;
    material.opacity = own * (p.solid < 0.985 ? p.solid : 1);
    if (material.transparent !== clear) {
      material.transparent = clear;
      material.needsUpdate = true;
    }
    material.depthWrite = own === 1 && p.solid > 0.5;
    p.mesh.castShadow = !clear;
  }

  private moveBlood(now: number) {
    if (!this.flow) return;
    const { mesh, curves, each } = this.flow;
    const place = new THREE.Matrix4();
    if (this.flowing === "air") return this.moveAir(now, place);
    curves.forEach((curve, c) => {
      for (let i = 0; i < each; i++) {
        // Blood moves in beats: quick, then nearly still.
        const beat = now / 900 + 0.42 * Math.sin((now / 900) * Math.PI * 2) * (1 / (Math.PI * 2)) * 2;
        const t = (i / each + beat * 0.085) % 1;
        const size = Math.min(1, t * 12, (1 - t) * 12) * Math.max(0, 1 - this.explodeAmount * 6);
        const wobble = 0.022;
        const at = curve.getPoint(t);
        at.x += Math.sin(i * 12.9) * wobble;
        at.y += Math.sin(i * 78.2) * wobble;
        at.z += Math.sin(i * 37.7) * wobble;
        mesh.setMatrixAt(c * each + i, place.makeScale(size, size, size).setPosition(at));
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** A breath: a puff goes down the airway, warming on the way, and comes back out warm. */
  private moveAir(now: number, place: THREE.Matrix4) {
    const { mesh, curves, each } = this.flow!;
    const cycle = ((now / 4600) % 1) * Math.PI * 2;
    const depth = (1 - Math.cos(cycle)) / 2;
    const comingIn = Math.sin(cycle) >= 0;
    const entry = MILD.clone().lerp(COLD, THREE.MathUtils.clamp((20 - this.outside) / 30, 0, 1));
    const tone = new THREE.Color();
    curves.forEach((curve, c) => {
      for (let i = 0; i < each; i++) {
        const t = 0.1 + depth * 1.2 - (i / each) * 0.7;
        const at = curve.getPoint(THREE.MathUtils.clamp(t, 0, 1));
        const size = THREE.MathUtils.clamp(t * 14, 0, 1) * THREE.MathUtils.clamp((1.03 - t) * 9, 0, 1) * Math.max(0, 1 - this.explodeAmount * 6);
        const loose = 0.017;
        at.x += Math.sin(i * 12.9 + c) * loose;
        at.y += Math.sin(i * 78.2 + c) * loose;
        at.z += Math.sin(i * 37.7 + c) * loose;
        mesh.setMatrixAt(c * each + i, place.makeScale(size, size, size).setPosition(at));
        mesh.setColorAt(c * each + i, comingIn ? tone.copy(entry).lerp(WARM, THREE.MathUtils.smoothstep(t, 0.3, 0.95)) : tone.copy(WARM));
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Moves the view centre and reach towards whatever is showing. Independent of rotation, so turning never drifts. */
  private frame(step: number) {
    const close = this.closeUp;
    const target = close?.part && this.pieces.find((p) => p.info.part === close.part);
    if (close) {
      this.focus.lerp(target ? this.placeOf(target) : (close.point ?? this.focus), step);
      this.reach += (close.reach - this.reach) * step;
      return;
    }
    const shown = this.pieces.filter((p) => this.isShown(p));
    if (!shown.length) return;
    const box = new THREE.Box3();
    const at = (p: Piece) => new THREE.Vector3().fromArray(p.info.centre).addScaledVector(p.explode, this.explodeTarget);
    for (const p of shown) box.union(new THREE.Box3().setFromCenterAndSize(at(p), new THREE.Vector3().setScalar(p.info.size * 1.3)));
    const centre = box.getCenter(new THREE.Vector3());
    const reach = Math.max(...shown.map((p) => at(p).distanceTo(centre) + p.info.size * 0.8));
    this.focus.lerp(centre, step);
    this.reach += (Math.max(0.12, reach) - this.reach) * step;
  }

  /**
   * Where the leader line should end: on a surface of the named part that can be seen, as near the
   * middle of what shows as possible. Pointing at the part's centre would often land on whatever is
   * in front of it.
   */
  private anchor() {
    const part = this.hovered ?? this.selected;
    const pieces = this.pieces.filter((p) => p.info.part === part && p.mesh.visible);
    if (!pieces.length) {
      this.mark = null;
      return null;
    }
    if (this.block?.part === part) {
      const piece = pieces[0];
      const spot = this.toStage(piece, this.block.point);
      return { x: spot.x * this.host.clientWidth, y: spot.y * this.host.clientHeight, behind: false };
    }
    const now = performance.now();
    if (this.mark?.part !== part || !pieces.includes(this.mark.piece) || now - this.mark.at > 140) {
      const seen: { piece: Piece; point: THREE.Vector3; x: number; y: number }[] = [];
      const each = Math.ceil(48 / pieces.length);
      for (const piece of pieces) {
        const position = piece.mesh.geometry.attributes.position;
        for (let i = 0; i < each; i++) {
          const point = new THREE.Vector3().fromBufferAttribute(position, Math.floor(((i + 0.5) / each) * position.count));
          const { x, y } = this.toStage(piece, point);
          if (this.shows(part, x, y)) seen.push({ piece, point, x, y });
        }
      }
      if (seen.length) {
        const mx = seen.reduce((t, q) => t + q.x, 0) / seen.length;
        const my = seen.reduce((t, q) => t + q.y, 0) / seen.length;
        const off = (q: { x: number; y: number }) => Math.hypot(q.x - mx, q.y - my);
        const best = seen.reduce((m, q) => (off(q) < off(m) ? q : m));
        // Keep the current spot while it is still visible and close, so the line does not hop about.
        const old = this.mark?.part === part && !this.mark.behind ? this.mark : null;
        const spot = old && this.toStage(old.piece, old.point);
        const keep = spot && off(spot) < off(best) + 0.06 && this.shows(part, spot.x, spot.y);
        this.mark = keep && old ? { ...old, at: now } : { part: part!, piece: best.piece, point: best.point, behind: false, at: now };
      } else {
        const piece = pieces.reduce((m, p) => (p.info.size > m.info.size ? p : m));
        const point = new THREE.Vector3().fromArray(piece.info.centre).applyMatrix4((piece.mesh.userData.base as THREE.Matrix4).clone().invert());
        this.mark = { part: part!, piece, point, behind: true, at: now };
      }
    }
    const { x, y } = this.toStage(this.mark.piece, this.mark.point);
    return { x: x * this.host.clientWidth, y: y * this.host.clientHeight, behind: this.mark.behind };
  }

  /** A point on a piece's own geometry, as 0 to 1 across the stage. */
  private toStage(piece: Piece, point: THREE.Vector3) {
    const at = point.clone().applyMatrix4(piece.mesh.matrix).applyMatrix4(this.pivot.matrixWorld).project(this.camera);
    return { x: (at.x + 1) / 2, y: (1 - at.y) / 2 };
  }

  private isShown(p: Piece) {
    return this.isolated ? p.info.part === this.isolated : !this.hidden.has(p.info.part);
  }

  private tick = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.clock) / 1000);
    this.clock = now;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);

    // The spin is whatever the last drag left behind, and it dies away quickly.
    this.spin.multiplyScalar(Math.exp(-5 * dt));
    if (this.spin.lengthSq() > 1e-8) this.turn(this.spin.x * 0.6, this.spin.y * 0.6);

    if (this.owed.lengthSq() > 1e-9) {
      const step = this.owed.clone().multiplyScalar(ease(22));
      this.owed.sub(step);
      this.turn(step.x, step.y);
    }

    if (this.drifting) this.turn(dt * 0.22, 0);

    if (this.turnTo) {
      this.pivot.quaternion.slerp(this.turnTo, ease(3.2));
      if (this.pivot.quaternion.angleTo(this.turnTo) < 0.002) this.turnTo = null;
    }

    this.explodeAmount += (this.explodeTarget - this.explodeAmount) * ease(6);
    this.frame(ease(5));
    this.zoomed += (this.zoomTarget - this.zoomed) * ease(7);
    const angle = THREE.MathUtils.degToRad(this.camera.fov / 2);
    this.distance = (this.reach * this.near * 0.96) / Math.sin(Math.atan(Math.tan(angle) * Math.min(1, this.camera.aspect))) / this.zoomed;
    this.camera.position.set(0, 0, this.distance);
    this.pivot.position.copy(this.focus).applyQuaternion(this.pivot.quaternion).negate();
    this.pivot.updateMatrixWorld();

    if (this.cutLocal) {
      this.cutLocal.normal.lerp(this.cutTarget.normal, ease(18)).normalize();
      this.cutLocal.constant += (this.cutTarget.constant - this.cutLocal.constant) * ease(18);
    }
    this.cutOn.value = this.cutLocal ? 1 : 0;
    if (this.cutLocal) this.cutWorld.copy(this.cutLocal).applyMatrix4(this.pivot.matrixWorld);
    else this.cutWorld.set(this.cutWorld.normal, 1e3);

    const offset = new THREE.Matrix4();
    for (const p of this.pieces) {
      p.pulled.lerp(p.pulledTarget, ease(14));
      const x = p.explode.clone().multiplyScalar(this.explodeAmount).add(p.pulled);
      p.mesh.matrix.multiplyMatrices(offset.makeTranslation(x), p.mesh.userData.base);
      p.mesh.visible = this.isShown(p);
      const want = p.info.part === this.hovered ? 0.34 : p.info.part === this.selected ? (this.through ? 0.5 : 0.2) : 0;
      p.glow += (want - p.glow) * ease(12);
      p.mesh.material.emissive.copy(HIGHLIGHT).multiplyScalar(p.glow);
      const faded = this.through && p.info.part !== this.selected && p.info.part !== this.hovered;
      // Blood has to show inside the chamber being described.
      const solid = faded ? p.ghost : this.through && this.flow ? (this.flowing === "air" ? 0.24 : 0.4) : 1;
      p.solid += (solid - p.solid) * ease(8);
      this.fade(p);
    }
    this.moveBlood(now);
    this.renderer.render(this.scene, this.camera);
    this.events.onAnchor(this.anchor());
  };
}
