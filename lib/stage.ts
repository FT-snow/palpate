import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { TISSUE_LOOK, type MeshInfo, type OrganId } from "./anatomy";

type Piece = {
  info: MeshInfo;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  explode: THREE.Vector3;
  /** Extra displacement from being pulled out by hand. */
  pulled: THREE.Vector3;
  pulledTarget: THREE.Vector3;
  glow: number;
};

export type StageEvents = {
  onHover: (part: string | null) => void;
  onSelect: (part: string | null) => void;
  onExplode: (amount: number) => void;
  /** Every frame: where the labelled part sits on the stage in pixels, or null. */
  onAnchor: (at: { x: number; y: number; behind: boolean } | null) => void;
};

const HIGHLIGHT = new THREE.Color("#f2a33a");
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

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

  async load(organ: OrganId, info: MeshInfo[], tissues: Record<string, string>, view: number[]) {
    const token = ++this.loadToken;
    const gltf = await loader.loadAsync(`/models/${organ}.glb`);
    if (token !== this.loadToken) return;
    this.clear();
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
      });
    });
    this.pivot.quaternion.setFromUnitVectors(new THREE.Vector3().fromArray(view).normalize(), new THREE.Vector3(0, 0, 1));
    // Undo the roll that the shortest rotation introduces.
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.pivot.quaternion);
    this.pivot.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(up.x, up.y)));
    this.zoomed = 0.75;
    this.zoomTarget = 1;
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
    const through = new THREE.Vector3((x * 2 - 1) * half * 0.9, (1 - y * 2) * half * 0.9, 0);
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

  clearSlice() {
    this.cutLocal = null;
  }

  select(part: string | null) {
    this.selected = part;
    if (part) this.hidden.delete(part);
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
    this.held = null;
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
    const hit = hits.find((h) => !((h.object as Piece["mesh"]).material.transparent)) ?? hits[0];
    const piece = hit && this.pieces.find((p) => p.mesh === hit.object);
    return piece ? { part: piece.info.part, point: hit.point } : null;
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

  /** Re-anchors a held part, so it does not jump when the hand closes. */
  regrab(x: number, y: number) {
    if (!this.held) return;
    this.aim(x, y).ray.intersectPlane(this.held.plane, this.held.from);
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

  /** Moves the view centre and reach towards whatever is showing. Independent of rotation, so turning never drifts. */
  private frame(step: number) {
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
    const now = performance.now();
    if (this.mark?.part !== part || !pieces.includes(this.mark.piece) || now - this.mark.at > 140) {
      const seen: { piece: Piece; point: THREE.Vector3; x: number; y: number }[] = [];
      const each = Math.ceil(48 / pieces.length);
      for (const piece of pieces) {
        const position = piece.mesh.geometry.attributes.position;
        for (let i = 0; i < each; i++) {
          const point = new THREE.Vector3().fromBufferAttribute(position, Math.floor(((i + 0.5) / each) * position.count));
          const { x, y } = this.toStage(piece, point);
          if (this.pick(x, y)?.part === part) seen.push({ piece, point, x, y });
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
        const keep = spot && off(spot) < off(best) + 0.06 && this.pick(spot.x, spot.y)?.part === part;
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

    this.explodeAmount += (this.explodeTarget - this.explodeAmount) * ease(6);
    this.frame(ease(5));
    this.zoomed += (this.zoomTarget - this.zoomed) * ease(7);
    const angle = THREE.MathUtils.degToRad(this.camera.fov / 2);
    this.distance = (this.reach * 0.96) / Math.sin(Math.atan(Math.tan(angle) * Math.min(1, this.camera.aspect))) / this.zoomed;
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
      const want = p.info.part === this.hovered ? 0.34 : p.info.part === this.selected ? 0.2 : 0;
      p.glow += (want - p.glow) * ease(12);
      p.mesh.material.emissive.copy(HIGHLIGHT).multiplyScalar(p.glow);
    }
    this.renderer.render(this.scene, this.camera);
    this.events.onAnchor(this.anchor());
  };
}
