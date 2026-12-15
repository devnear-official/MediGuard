/**
 * Three.js scene for the MediBox hardware. Loads the real CAD meshes (STL, mm,
 * Z-up, +Y = display face) from /models and animates them: lid hinge, staggered
 * exploded view, live display texture and status LED.
 *
 * Framework-free on purpose — React wrappers feed it state through `getState()`.
 */
import {
  ACESFilmicToneMapping, AmbientLight, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Group, Material, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, RepeatWrapping, Scene, Shape, ExtrudeGeometry, CapsuleGeometry, CylinderGeometry, ShadowMaterial, PCFSoftShadowMap, SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer, LinearFilter,
} from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { drawFace, FACE_ASPECT, LED, type Face, type LedKey } from "./face";

export interface SceneState {
  /** radians around the vertical axis (0 = display faces the camera) */
  yaw: number;
  /** camera elevation, radians */
  pitch: number;
  /** 0 assembled … 1 fully exploded */
  explode: number;
  /** 0 closed … 1 open */
  lid: number;
  face: Face;
  /** seconds, drives face animation */
  faceTime: number;
  led: LedKey;
  /** part id to glow, or null */
  highlight?: string | null;
  /** 0 … 1, medicine capsules rising out of the open box */
  pills?: number;
  /** camera distance multiplier (1 = framed) */
  zoom?: number;
}

export interface PartInfo { id: string; n: number; title: string; body: string }
export const PART_INFO: PartInfo[] = [
  { id: "lid", n: 1, title: "Lid", body: "Top cover with hinge" },
  { id: "gasket", n: 2, title: "Silicone Sealing Gasket", body: "Air-tight seal for moisture protection" },
  { id: "compartment", n: 3, title: "Medicine Compartment", body: "BPA-free, food-grade material" },
  { id: "frame", n: 4, title: "Internal Support Frame", body: "Provides structure and mounting points" },
  { id: "pcb", n: 5, title: "Main Controller PCB", body: "ESP32 microcontroller handles all operations" },
  { id: "display", n: 6, title: "AI Assistant Display", body: "Interactive robot face with status LED" },
  { id: "speaker", n: 7, title: "Speaker / Buzzer", body: "Audio alerts & reminders" },
  { id: "battery", n: 8, title: "Rechargeable Battery", body: "Li-ion, long battery life" },
  { id: "charger", n: 9, title: "Charging & Protection", body: "Battery charging and power management" },
  { id: "wiring", n: 10, title: "Internal Wiring", body: "Power & data between components" },
  { id: "housing", n: 11, title: "Bottom Housing", body: "Durable ABS plastic with USB-C port" },
];

export interface Anchor { id: string; x: number; y: number; visible: boolean }

type Kind = "white" | "matte" | "gasket" | "frame" | "pcb" | "charger" | "display" | "speaker" | "battery";
interface PartDef { id: string; file?: string; dz: number; rank: number; kind: Kind; pivot?: [number, number, number] }

// dz = how far the part rises in the exploded view (mm); rank = order the parts leave (0 first)
const PARTS: PartDef[] = [
  { id: "lid", file: "01_Lid", dz: 480, rank: 0, kind: "white", pivot: [0, -79.8, 95] },
  { id: "gasket", file: "02_Silicone_Sealing_Gasket", dz: 405, rank: 1, kind: "gasket" },
  { id: "compartment", file: "03_Medicine_Compartment", dz: 362, rank: 2, kind: "matte" },
  { id: "frame", file: "04_Internal_Support_Frame", dz: 335, rank: 3, kind: "frame" },
  { id: "pcb", file: "05_Main_Controller_PCB", dz: 290, rank: 4, kind: "pcb" },
  { id: "display", file: "06_AI_Display_Module", dz: 252, rank: 5, kind: "display" },
  { id: "speaker", file: "07_Speaker_Buzzer", dz: 215, rank: 6, kind: "speaker" },
  { id: "battery", file: "08_Rechargeable_Battery", dz: 178, rank: 7, kind: "battery" },
  { id: "charger", file: "09_Charging_Protection_Mod", dz: 130, rank: 8, kind: "charger" },
  { id: "wiring", dz: 130, rank: 8, kind: "charger" },
  { id: "housing", file: "11_Bottom_Housing", dz: 0, rank: 9, kind: "white" },
];

const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

export interface BoxScene {
  project(): Anchor[];
  dispose(): void;
}

export async function createBoxScene(
  canvas: HTMLCanvasElement,
  getState: () => SceneState,
  opts: { isActive?: () => boolean; onReady?: () => void } = {},
): Promise<BoxScene> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xffffff, 1.6);
  key.position.set(-300, 700, 500);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.camera.left = -800; key.shadow.camera.right = 800; key.shadow.camera.top = 800; key.shadow.camera.bottom = -800;
  key.shadow.camera.near = 100; key.shadow.camera.far = 2400;
  key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.8;
  scene.add(key);
  const rim = new DirectionalLight(0x9ff3e6, 0.9);
  rim.position.set(400, 200, -500);
  scene.add(rim);

  const camera = new PerspectiveCamera(28, 1, 10, 6000);

  // Z-up CAD → Y-up scene. `spin` handles yaw, `cad` converts axes.
  const spin = new Group();
  const cad = new Group();
  cad.rotation.x = -Math.PI / 2;
  cad.rotation.z = Math.PI; // +Y (display) now faces the camera at yaw 0
  spin.add(cad);
  scene.add(spin);

  // ---------------------------------------------------------------- materials
  const std = { envMapIntensity: 1 } as const;
  const white = new MeshPhysicalMaterial({ ...std, color: "#f3f3ef", roughness: 0.34, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.25 });
  const matte = new MeshPhysicalMaterial({ ...std, color: "#eeeeea", roughness: 0.6, metalness: 0 });
  const gasket = new MeshStandardMaterial({ ...std, color: "#8d9298", roughness: 0.5, metalness: 0.15 });
  const frame = new MeshStandardMaterial({ ...std, color: "#b3b6ba", roughness: 0.55, metalness: 0.05 });
  const board = new MeshStandardMaterial({ ...std, color: "#ffffff", vertexColors: true, roughness: 0.42, metalness: 0.2 });
  const speakerMat = new MeshStandardMaterial({ ...std, color: "#17191c", roughness: 0.55, metalness: 0.1 });
  const batteryMat = new MeshStandardMaterial({ ...std, color: "#ffffff", vertexColors: true, roughness: 0.3, metalness: 0.75 });
  const displayMat = new MeshPhysicalMaterial({ ...std, color: "#f5f5f2", roughness: 0.3, clearcoat: 0.6 });
  const matFor: Record<Kind, Material> = {
    white, matte, gasket, frame, pcb: board, charger: board, display: displayMat, speaker: speakerMat, battery: batteryMat,
  };
  const allMats = [white, matte, gasket, frame, board, speakerMat, batteryMat, displayMat];

  const colorize = (geo: BufferGeometry, fn: (cx: number, cy: number, cz: number) => string) => {
    const pos = geo.attributes.position!;
    const colors = new Float32Array(pos.count * 3);
    const c = new Color();
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      c.set(fn(cx, cy, cz));
      for (let k = 0; k < 3; k++) { colors[(i + k) * 3] = c.r; colors[(i + k) * 3 + 1] = c.g; colors[(i + k) * 3 + 2] = c.b; }
    }
    geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  };
  const paint: Partial<Record<Kind, (x: number, y: number, z: number) => string>> = {
    pcb: (_x, _y, z) => (z < 41.9 ? "#1f7d4f" : z > 47 ? "#b9c0c7" : "#1b1f24"),
    charger: (_x, _y, z) => (z < 5.8 ? "#1f7d4f" : z > 11.5 ? "#c4cad0" : "#1b1f24"),
    battery: (x) => (x > 57 || x < -42 ? "#e8b923" : "#c9ced3"),
  };

  // ---------------------------------------------------------------- parts
  const loader = new STLLoader();
  const groups = new Map<string, { def: PartDef; g: Group; anchor: Vector3; mats: Material[]; lidLift?: boolean }>();
  const displayHolder = { g: null as Group | null };

  await Promise.all(
    PARTS.filter((p) => p.file).map(async (def) => {
      const geo = await loader.loadAsync(`/models/${def.file}.stl`);
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const anchorGeo = new Vector3(bb.max.x * 0.78, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2);
      const p = paint[def.kind];
      const smoothGeo = toCreasedNormals(geo, 0.6);
      if (p) colorize(smoothGeo, p);
      const g = new Group();
      const pivot = def.pivot ? new Vector3(...def.pivot) : new Vector3();
      if (def.pivot) smoothGeo.translate(-pivot.x, -pivot.y, -pivot.z);
      g.position.copy(pivot);
      const mesh = new Mesh(smoothGeo, matFor[def.kind]);
      g.add(mesh);
      cad.add(g);
      groups.set(def.id, { def, g, anchor: anchorGeo.sub(pivot), mats: [matFor[def.kind]] });
      if (def.id === "display") displayHolder.g = g;
    }),
  );

  // hinge pin rides with the housing
  {
    const pin = await loader.loadAsync("/models/12_Hinge_Pin.stl");
    const m = new Mesh(pin, new MeshStandardMaterial({ color: "#aeb4ba", metalness: 0.9, roughness: 0.25 }));
    groups.get("housing")!.g.add(m);
  }

  // wiring — a harness of five leads leaving the charging module (decorative, same spots as the CAD harness)
  const wiring = new Group();
  const wireCols = ["#d6322b", "#17191c", "#f2c230", "#2fa15b", "#2c6fd6"];
  wireCols.forEach((hex, i) => {
    const y0 = -33 + i * 3.2;
    const curve = new CatmullRomCurve3([
      new Vector3(52, y0, 13), new Vector3(40, y0 + 6, 20), new Vector3(24, y0 + 22 + i * 2, 24), new Vector3(8, y0 + 34, 14), new Vector3(-6, y0 + 40, 9),
    ]);
    wiring.add(new Mesh(new TubeGeometry(curve, 28, 1.5, 8, false), new MeshStandardMaterial({ color: hex, roughness: 0.5 })));
  });
  cad.add(wiring);
  groups.set("wiring", { def: PARTS.find((p) => p.id === "wiring")!, g: wiring, anchor: new Vector3(20, -5, 20), mats: [] });

  // ---------------------------------------------------------------- display overlay
  const FW = 1010, FH = Math.round(FW / FACE_ASPECT);
  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = FW; faceCanvas.height = FH;
  const fctx = faceCanvas.getContext("2d")!;
  const faceTex = new CanvasTexture(faceCanvas);
  faceTex.colorSpace = SRGBColorSpace;
  faceTex.anisotropy = 8;
  faceTex.minFilter = LinearFilter;
  // the screen planes are mirrored by the axis swap, so mirror the texture back
  faceTex.wrapS = RepeatWrapping;
  faceTex.repeat.x = -1;
  faceTex.offset.x = 1;
  const screenGeo = new PlaneGeometry(101, 35);
  screenGeo.applyMatrix4(new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1)); // XY plane → XZ plane
  const screen = new Mesh(screenGeo, new MeshBasicMaterial({ map: faceTex, side: DoubleSide, toneMapped: false }));
  screen.position.set(0, 76.35, 32);
  const ledMat = new MeshBasicMaterial({ color: LED.green.hex, toneMapped: false });
  const led = new Mesh(new PlaneGeometry(2.6, 16), ledMat);
  led.geometry.applyMatrix4(new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  led.position.set(-52.8, 76.35, 32);
  if (displayHolder.g) { displayHolder.g.add(screen); displayHolder.g.add(led); }

  // ---- front fascia: a flush panel carrying a large, centred screen (the CAD window sits low on the wall)
  const roundedRect = (w: number, h: number, r: number) => {
    const sh = new Shape();
    const x = -w / 2, y = -h / 2;
    sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r);
    sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
    sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
    return sh;
  };
  const toFront = new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  const extrude = (w: number, h: number, r: number, depth: number, bevel = 0) => {
    const g = new ExtrudeGeometry(roundedRect(w, h, r), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14 });
    g.applyMatrix4(toFront);
    return g;
  };
  const fascia = new Group();
  const SCR_Z = 52;
  const plate = new Mesh(extrude(206, 84, 16, 0.8, 0.3), new MeshPhysicalMaterial({ color: "#f6f6f2", roughness: 0.32, clearcoat: 0.55, side: DoubleSide }));
  plate.position.set(0, 75.9, 50);
  const bezel = new Mesh(extrude(160, 62, 14, 0.5), new MeshStandardMaterial({ color: "#07090b", roughness: 0.25, metalness: 0.4, side: DoubleSide }));
  bezel.position.set(0, 76.7, SCR_Z);
  const bigGeo = new PlaneGeometry(150, 150 / FACE_ASPECT);
  bigGeo.applyMatrix4(toFront);
  const bigScreen = new Mesh(bigGeo, new MeshBasicMaterial({ map: faceTex, side: DoubleSide, toneMapped: false }));
  bigScreen.position.set(0, 77.3, SCR_Z);
  const bigLed = new Mesh(new PlaneGeometry(3.4, 26), ledMat);
  bigLed.geometry.applyMatrix4(toFront);
  bigLed.position.set(-90, 76.95, SCR_Z);
  fascia.add(plate, bezel, bigScreen, bigLed);
  groups.get("housing")!.g.add(fascia);

  // ---- medicine capsules that float out when the lid opens
  const pillCols = ["#ffffff", "#e8473f", "#f2b632", "#2f7de0", "#2fa15b", "#f4f4f4"];
  const pillMats = pillCols.map((c) => new MeshPhysicalMaterial({ color: c, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }));
  const capGeo = new CapsuleGeometry(5, 12, 6, 14);
  const tabGeo = new CylinderGeometry(7, 7, 3.6, 28);
  const pills = new Group();
  const pillList = Array.from({ length: 16 }, (_, i) => {
    const tablet = i % 3 === 2;
    const m = new Mesh(tablet ? tabGeo : capGeo, pillMats[i % pillMats.length]);
    const a = (i / 16) * Math.PI * 2;
    const rr = 34 + (i % 4) * 16;
    const base = { x: Math.cos(a) * rr * 1.5, y: Math.sin(a) * rr * 0.7, h: 40 + (i * 37) % 90, sp: 0.8 + (i % 5) * 0.22, ph: i * 1.7, d: (i % 8) * 0.05 };
    m.castShadow = true;
    pills.add(m);
    return { m, ...base };
  });
  cad.add(pills);

  // soft contact shadow
  const sc = document.createElement("canvas");
  sc.width = sc.height = 128;
  const sctx = sc.getContext("2d")!;
  const rg = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, "rgba(10,25,28,0.55)");
  rg.addColorStop(0.6, "rgba(10,25,28,0.16)");
  rg.addColorStop(1, "rgba(10,25,28,0)");
  sctx.fillStyle = rg; sctx.fillRect(0, 0, 128, 128);
  const shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: new CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.5;
  scene.add(shadow);

  cad.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && !(m.material as Material & { map?: unknown }).map) { m.castShadow = true; m.receiveShadow = true; }
  });
  bigScreen.castShadow = false; screen.castShadow = false; bezel.castShadow = false; bigLed.castShadow = false; led.castShadow = false;

  // ---------------------------------------------------------------- sizing
  let w = 1, h = 1;
  const resize = () => {
    const nw = canvas.clientWidth || 1, nh = canvas.clientHeight || 1;
    if (nw === w && nh === h) return;
    w = nw; h = nh;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // ---------------------------------------------------------------- frame
  let raf = 0, lastFace = -1, disposed = false;
  const tmp = new Vector3();
  const apply = (s: SceneState) => {
    const e = s.explode;
    for (const { def, g } of groups.values()) {
      const start = def.rank * 0.04;
      const k = smooth((e - start) / 0.6);
      g.position.z = (def.pivot ? def.pivot[2] : 0) + def.dz * k;
      if (def.id === "lid") g.rotation.x = s.lid * 1.95 * (1 - k);
    }
    spin.rotation.y = s.yaw;

    // framing: assembled box vs. tall exploded stack
    const aspect = w / h;
    const ex = smooth(e);
    // narrow screens: the closed box is width-bound, the exploded stack is height-bound
    const fitClosed = Math.max(1, 0.82 / aspect);
    const fit = fitClosed + (1 - fitClosed) * ex;
    const open = s.lid * (1 - ex);
    const centerY = 62 + 262 * ex + open * 38;
    const dist = (720 + 520 * ex + open * 120) * fit * (s.zoom ?? 1);
    camera.position.set(0, centerY + Math.sin(s.pitch) * dist, Math.cos(s.pitch) * dist);
    camera.lookAt(0, centerY, 0);

    shadow.scale.setScalar(520 - 120 * ex);
    (shadow.material as MeshBasicMaterial).opacity = 0.7 - ex * 0.4;

    // glow on hovered part
    for (const [id, p] of groups) {
      const on = s.highlight === id;
      for (const m of p.mats) {
        const mm = m as MeshStandardMaterial;
        if (!mm.emissive) continue;
        mm.emissive.set(on ? "#12917f" : "#000000");
        mm.emissiveIntensity = on ? 0.55 : 0;
      }
    }
    ledMat.color.set(LED[s.led].hex);
    const pt = s.pills ?? 0;
    pills.visible = pt > 0.01;
    if (pills.visible) {
      const now = performance.now() / 1000;
      for (const p of pillList) {
        const k = smooth((pt - p.d) / 0.7);
        p.m.scale.setScalar(Math.max(0.001, k));
        p.m.position.set(p.x, p.y, 96 + k * p.h + Math.sin(now * p.sp + p.ph) * 6 * k);
        p.m.rotation.set(now * p.sp * 0.7 + p.ph, now * p.sp * 0.5, p.ph);
      }
    }
  };

  const paintFace = (s: SceneState) => {
    const stamp = Math.floor(s.faceTime * 24) + (s.face.length << 12) + (s.led === "purple" ? 1 : 0);
    if (stamp === lastFace) return;
    lastFace = stamp;
    drawFace(fctx, FW, FH, s.face, s.faceTime, s.led === "purple");
    faceTex.needsUpdate = true;
  };

  const loop = () => {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (opts.isActive && !opts.isActive()) return;
    resize();
    const s = getState();
    apply(s);
    paintFace(s);
    renderer.render(scene, camera);
  };
  loop();
  opts.onReady?.();

  return {
    project() {
      scene.updateMatrixWorld();
      const out: Anchor[] = [];
      for (const [id, p] of groups) {
        tmp.copy(p.anchor);
        p.g.localToWorld(tmp);
        tmp.project(camera);
        out.push({ id, x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h, visible: tmp.z < 1 });
      }
      return out;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as Mesh;
        if (m.geometry) m.geometry.dispose();
      });
      allMats.forEach((m) => m.dispose());
      faceTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
