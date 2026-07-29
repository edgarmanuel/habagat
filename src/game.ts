/**
 * HABAGAT - monsoon / baha bender strip
 * Fantasy: shape wind over flood water, lock a path through the baha, ride to high ground.
 * Art bar: PH Habagat night flood (operator refs) - not dry neon corridor.
 */
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import { Scene } from "@babylonjs/core/scene";
import { Vector3, Color3, Color4, Plane } from "@babylonjs/core/Maths/math";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { MirrorTexture } from "@babylonjs/core/Materials/Textures/mirrorTexture";
import { LinesMesh } from "@babylonjs/core/Meshes/linesMesh";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import "@babylonjs/core/Helpers/sceneHelpers";
import "@babylonjs/core/Engines/WebGPU/Extensions/engine.rawTexture";
import "@babylonjs/core/Engines/WebGPU/Extensions/engine.dynamicTexture";
import "@babylonjs/core/Engines/WebGPU/Extensions/engine.cubeTexture";
import "@babylonjs/core/Engines/WebGPU/Extensions/engine.renderTarget";
import "@babylonjs/core/Engines/WebGPU/Extensions/engine.multiRender";
import "@babylonjs/core/Rendering/boundingBoxRenderer";
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import "@babylonjs/core/Particles/particleSystemComponent";

import {
  catmullRom,
  polylineLength,
  snappyProgress,
  runFeelSelfTest,
} from "./feel";

const STRIP_LEN = 54;
const STRIP_W = 12;
const RIDE_SPEED = 15;
const MIN_STROKE_POINTS = 2;
const MIN_STROKE_LEN = 0.75;
const BREATH_MAX = 100;
const BREATH_LOCK_COST = 20;
const BREATH_CANCEL_COST = 5;
/** Water surface height - courier wades / rides just above */
const WATER_Y = 0.55;
const DRAW_Y = WATER_Y + 0.08;
const STREET_Y = 0;

type Phase = "aim" | "drawing" | "riding" | "won" | "lost";

export type HudApi = {
  setBreath: (ratio: number) => void;
  setStatus: (text: string) => void;
  setHint: (text: string) => void;
};

function whitePixel(scene: Scene): Texture {
  return RawTexture.CreateRGBATexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    scene,
    false,
    false,
    Texture.NEAREST_SAMPLINGMODE,
  );
}

export async function createGame(
  canvas: HTMLCanvasElement,
  hud: HudApi,
): Promise<{ dispose: () => void }> {
  const feelErrors = runFeelSelfTest();
  if (feelErrors.length) console.warn("[habagat feel]", feelErrors);

  const hasTouch =
    typeof navigator !== "undefined" &&
    (navigator.maxTouchPoints > 0 ||
      // legacy Android Chrome
      "ontouchstart" in window);
  const isCoarse =
    hasTouch ||
    (typeof window !== "undefined" &&
      (window.matchMedia("(pointer: coarse)").matches ||
        window.matchMedia("(max-width: 900px)").matches));
  /** World units between draft samples - looser on finger so jitter doesn't spam. */
  const sampleDist = isCoarse ? 0.22 : 0.14;
  /**
   * Touch aims above the contact point so the finger doesn't hide the path
   * (standard mobile aim offset, CSS px).
   */
  const touchAimOffsetY = isCoarse ? 36 : 0;
  const mirrorRes = isCoarse ? 320 : 640;
  const glowSize = isCoarse ? 384 : 768;
  // Cap DPR on phones - WebGPU + mirror is heavy; still sharp enough.
  const maxDpr = isCoarse ? 1.75 : 2.5;

  const engine = new WebGPUEngine(canvas, {
    antialias: !isCoarse,
    adaptToDeviceRatio: true,
    powerPreference: "high-performance",
  });
  await engine.initAsync();
  // Match backing-store size to CSS layout before any pick math.
  const applyCanvasSize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    engine.setHardwareScalingLevel(1 / dpr);
    engine.resize();
  };
  applyCanvasSize();

  const scene = new Scene(engine);
  // We own all pointer input for draw-lock; never let FreeCamera steal drags.
  scene.cameraToUseForPointers = null;
  scene.constantlyUpdateMeshUnderPointer = false;
  // Flood night grade - brown-grey wet air, not cyan cyberpunk
  scene.clearColor = new Color4(0.02, 0.03, 0.04, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.018;
  scene.fogColor = new Color3(0.08, 0.09, 0.1);
  scene.imageProcessingConfiguration.contrast = 1.18;
  scene.imageProcessingConfiguration.exposure = 1.0;
  scene.imageProcessingConfiguration.toneMappingEnabled = true;

  // --- wet night sky ---
  const sky = MeshBuilder.CreateSphere(
    "sky",
    { diameter: 240, segments: 20, sideOrientation: Mesh.BACKSIDE },
    scene,
  );
  const skyMat = new StandardMaterial("skyMat", scene);
  skyMat.disableLighting = true;
  skyMat.emissiveColor = new Color3(0.03, 0.035, 0.045);
  sky.material = skyMat;

  // --- lights: sodium + LED + traffic + emergency orange (baha crews) ---
  const hemi = new HemisphericLight("hemi", new Vector3(0.2, 1, 0.1), scene);
  hemi.intensity = 0.2;
  hemi.groundColor = new Color3(0.08, 0.07, 0.05);
  hemi.diffuse = new Color3(0.55, 0.58, 0.65);

  const moon = new DirectionalLight("moon", new Vector3(-0.3, -1, 0.2), scene);
  moon.intensity = 0.35;
  moon.diffuse = new Color3(0.5, 0.55, 0.7);

  // Sodium street lamps along strip
  for (let i = 0; i < 6; i++) {
    const z = 6 + i * 8;
    const x = i % 2 === 0 ? -STRIP_W * 0.42 : STRIP_W * 0.42;
    const pole = MeshBuilder.CreateCylinder(
      `pole_${i}`,
      { height: 5.2, diameter: 0.12 },
      scene,
    );
    pole.position = new Vector3(x, 2.6, z);
    const poleMat = new StandardMaterial(`poleMat_${i}`, scene);
    poleMat.diffuseColor = new Color3(0.12, 0.12, 0.12);
    pole.material = poleMat;

    const lamp = MeshBuilder.CreateSphere(`lamp_${i}`, { diameter: 0.35 }, scene);
    lamp.position = new Vector3(x, 5.1, z);
    const lm = new StandardMaterial(`lm_${i}`, scene);
    lm.emissiveColor = new Color3(1, 0.72, 0.35);
    lamp.material = lm;

    const pl = new PointLight(`street_${i}`, new Vector3(x * 0.7, 4.5, z), scene);
    pl.diffuse = new Color3(1, 0.75, 0.4);
    pl.specular = new Color3(1, 0.8, 0.5);
    pl.intensity = 1.8;
    pl.range = 16;
  }

  // Traffic lights (green glow like ref)
  const traffic = new PointLight("traffic", new Vector3(-2.5, 4.2, 14), scene);
  traffic.diffuse = new Color3(0.2, 1, 0.35);
  traffic.intensity = 1.4;
  traffic.range = 12;
  const tMesh = MeshBuilder.CreateBox("tLight", { width: 0.25, height: 0.7, depth: 0.25 }, scene);
  tMesh.position = new Vector3(-3.8, 4.0, 14);
  const tMat = new StandardMaterial("tMat", scene);
  tMat.emissiveColor = new Color3(0.15, 1, 0.3);
  tMesh.material = tMat;

  // Harsh white practicals (compound / flood work lights)
  for (const [x, z, i] of [
    [4.5, 22, 2.2],
    [-4.2, 32, 1.8],
    [3.8, 42, 2.0],
  ] as const) {
    const pl = new PointLight(`white_${z}`, new Vector3(x, 3.8, z), scene);
    pl.diffuse = new Color3(0.9, 0.95, 1);
    pl.intensity = i;
    pl.range = 18;
  }

  // Emergency orange accent lights (safety / DPWH mood - not branding)
  for (const z of [10, 28, 45]) {
    const pl = new PointLight(`orange_${z}`, new Vector3(0, 2.2, z), scene);
    pl.diffuse = new Color3(1, 0.35, 0.08);
    pl.intensity = 0.9;
    pl.range = 10;
  }

  const glow = new GlowLayer("glow", scene, {
    blurKernelSize: isCoarse ? 28 : 48,
    mainTextureFixedSize: glowSize,
  });
  glow.intensity = 1.05;
  glow.addIncludedOnlyMesh(tMesh);

  // --- submerged street (under flood) ---
  const street = MeshBuilder.CreateGround(
    "streetBed",
    { width: STRIP_W + 8, height: STRIP_LEN + 12, subdivisions: 16 },
    scene,
  );
  street.position.y = STREET_Y;
  street.position.z = STRIP_LEN * 0.5 - 2;
  street.isPickable = false;
  const streetMat = new PBRMaterial("streetMat", scene);
  streetMat.albedoColor = new Color3(0.08, 0.08, 0.09);
  streetMat.metallic = 0.1;
  streetMat.roughness = 0.9;
  street.material = streetMat;

  // --- flood water surface (THE stage - baha) ---
  const water = MeshBuilder.CreateGround(
    "baha",
    {
      width: STRIP_W + 8,
      height: STRIP_LEN + 12,
      subdivisions: isCoarse ? 48 : 96,
    },
    scene,
  );
  water.position.y = WATER_Y;
  water.position.z = STRIP_LEN * 0.5 - 2;
  water.isPickable = true;

  // Flat invisible pick surface (water verts animate; this stays pick-stable).
  const pickPlane = MeshBuilder.CreateGround(
    "pickPlane",
    { width: STRIP_W + 10, height: STRIP_LEN + 14, subdivisions: 1 },
    scene,
  );
  pickPlane.position.y = DRAW_Y;
  pickPlane.position.z = STRIP_LEN * 0.5 - 2;
  pickPlane.isPickable = true;
  pickPlane.isVisible = false;
  pickPlane.visibility = 0;

  const mirror = new MirrorTexture("bahaMirror", mirrorRes, scene, true);
  mirror.mirrorPlane = new Plane(0, -1, 0, -WATER_Y);
  mirror.level = 0.85;
  mirror.renderList = [];

  const waterMat = new PBRMaterial("bahaMat", scene);
  // Murky flood water - brown-grey-green, not pool blue
  waterMat.albedoColor = new Color3(0.12, 0.14, 0.13);
  waterMat.metallic = 0.95;
  waterMat.roughness = 0.08;
  waterMat.alpha = 0.88;
  waterMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  waterMat.reflectionTexture = mirror;
  waterMat.indexOfRefraction = 1.33;
  waterMat.directIntensity = 1.2;
  waterMat.specularIntensity = 1.6;
  waterMat.environmentIntensity = 0.9;
  water.material = waterMat;

  // Ripple / choppy water read via slight vertex noise animation
  const waterPositions = water.getVerticesData("position");
  const basePositions = waterPositions ? new Float32Array(waterPositions) : null;

  // Sidewalks / walls half-submerged
  const cityMeshes = buildFloodCity(scene, glow, mirror);
  for (const m of cityMeshes) mirror.renderList!.push(m);
  mirror.renderList!.push(street);

  // Debris floating (abstract)
  for (let i = 0; i < 8; i++) {
    const d = MeshBuilder.CreateBox(
      `debris_${i}`,
      { width: 0.4 + (i % 3) * 0.15, height: 0.08, depth: 0.25 },
      scene,
    );
    d.position = new Vector3(
      ((i * 37) % 10) - 5,
      WATER_Y + 0.06,
      5 + i * 5.5,
    );
    const dm = new StandardMaterial(`dm_${i}`, scene);
    dm.diffuseColor = new Color3(0.2, 0.15, 0.1);
    d.material = dm;
    d.isPickable = false;
    mirror.renderList!.push(d);
  }

  // High-ground goal: gate / rescue light (evacuation beacon)
  const goal = new Mesh("highGround", scene);
  goal.position = new Vector3(0, 0, STRIP_LEN - 2.5);

  const platform = MeshBuilder.CreateBox(
    "platform",
    { width: 4.5, height: 0.9, depth: 3.2 },
    scene,
  );
  platform.position = new Vector3(0, 0.9, 0);
  platform.parent = goal;
  const platMat = new PBRMaterial("platMat", scene);
  platMat.albedoColor = new Color3(0.35, 0.35, 0.32);
  platMat.roughness = 0.7;
  platform.material = platMat;

  const gateL = MeshBuilder.CreateBox("gateL", { width: 0.2, height: 2.8, depth: 0.2 }, scene);
  gateL.position = new Vector3(-1.6, 2.2, 0.8);
  gateL.parent = goal;
  const gateR = MeshBuilder.CreateBox("gateR", { width: 0.2, height: 2.8, depth: 0.2 }, scene);
  gateR.position = new Vector3(1.6, 2.2, 0.8);
  gateR.parent = goal;
  const gateMat = new StandardMaterial("gateMat", scene);
  gateMat.diffuseColor = new Color3(0.15, 0.15, 0.15);
  gateMat.emissiveColor = new Color3(0.05, 0.05, 0.05);
  gateL.material = gateMat;
  gateR.material = gateMat;

  const beacon = MeshBuilder.CreateSphere("beacon", { diameter: 0.55 }, scene);
  beacon.position = new Vector3(0, 3.4, 0.5);
  beacon.parent = goal;
  const beaconMat = new StandardMaterial("beaconMat", scene);
  beaconMat.emissiveColor = new Color3(1, 0.85, 0.4);
  beacon.material = beaconMat;
  glow.addIncludedOnlyMesh(beacon);

  const goalLight = new PointLight(
    "goalLight",
    goal.position.add(new Vector3(0, 3.2, 0.5)),
    scene,
  );
  goalLight.diffuse = new Color3(1, 0.9, 0.55);
  goalLight.intensity = 2.6;
  goalLight.range = 18;

  mirror.renderList!.push(platform, gateL, gateR, beacon);

  // --- Habagat bender (courier wading / riding wind over baha) ---
  const courierRoot = new Mesh("bender", scene);
  const legs = MeshBuilder.CreateCapsule("legs", { height: 0.7, radius: 0.16 }, scene);
  legs.position.y = 0.35;
  legs.parent = courierRoot;
  const torso = MeshBuilder.CreateCapsule("torso", { height: 0.65, radius: 0.2 }, scene);
  torso.position.y = 0.95;
  torso.parent = courierRoot;
  const head = MeshBuilder.CreateSphere("head", { diameter: 0.32 }, scene);
  head.position.y = 1.4;
  head.parent = courierRoot;
  // rain cloak - emergency orange accent (baha crew silhouette, not a copy of people)
  const cloak = MeshBuilder.CreateBox(
    "rainCloak",
    { width: 0.62, height: 0.9, depth: 0.1 },
    scene,
  );
  cloak.position = new Vector3(0, 1.0, -0.18);
  cloak.parent = courierRoot;

  const skinMat = new PBRMaterial("skinMat", scene);
  skinMat.albedoColor = new Color3(0.15, 0.12, 0.1);
  skinMat.roughness = 0.6;
  legs.material = skinMat;
  torso.material = skinMat;
  head.material = skinMat;

  const cloakMat = new StandardMaterial("cloakMat", scene);
  cloakMat.diffuseColor = new Color3(0.85, 0.28, 0.06);
  cloakMat.emissiveColor = new Color3(0.35, 0.08, 0.02);
  cloak.material = cloakMat;
  glow.addIncludedOnlyMesh(cloak);

  courierRoot.position = new Vector3(0, WATER_Y - 0.35, 2.0);
  mirror.renderList!.push(legs, torso, head, cloak);

  // wake while riding
  const wake = new ParticleSystem("wake", isCoarse ? 220 : 450, scene);
  wake.particleTexture = whitePixel(scene);
  wake.emitter = courierRoot;
  wake.minEmitBox = new Vector3(-0.2, 0.2, -0.3);
  wake.maxEmitBox = new Vector3(0.2, 0.9, 0.1);
  wake.color1 = new Color4(0.85, 0.95, 1, 0.55);
  wake.color2 = new Color4(0.5, 0.7, 0.85, 0.25);
  wake.colorDead = new Color4(0.3, 0.4, 0.5, 0);
  wake.minSize = 0.05;
  wake.maxSize = 0.18;
  wake.minLifeTime = 0.2;
  wake.maxLifeTime = 0.5;
  wake.emitRate = 0;
  wake.direction1 = new Vector3(-0.5, 0.5, -1);
  wake.direction2 = new Vector3(0.5, 1.2, -0.2);
  wake.minEmitPower = 1.5;
  wake.maxEmitPower = 4;
  wake.blendMode = ParticleSystem.BLENDMODE_ADD;
  wake.gravity = new Vector3(0, -1, 0);
  wake.start();

  // splash at feet (always subtle while in water)
  const splash = new ParticleSystem("splash", isCoarse ? 100 : 220, scene);
  splash.particleTexture = whitePixel(scene);
  splash.emitter = courierRoot;
  splash.minEmitBox = new Vector3(-0.25, 0.1, -0.25);
  splash.maxEmitBox = new Vector3(0.25, 0.25, 0.25);
  splash.color1 = new Color4(0.7, 0.75, 0.8, 0.4);
  splash.color2 = new Color4(0.4, 0.45, 0.5, 0.2);
  splash.colorDead = new Color4(0.2, 0.25, 0.3, 0);
  splash.minSize = 0.04;
  splash.maxSize = 0.14;
  splash.minLifeTime = 0.15;
  splash.maxLifeTime = 0.4;
  splash.emitRate = 40;
  splash.direction1 = new Vector3(-1, 1.5, -1);
  splash.direction2 = new Vector3(1, 3, 1);
  splash.minEmitPower = 1;
  splash.maxEmitPower = 3;
  splash.blendMode = ParticleSystem.BLENDMODE_ADD;
  splash.gravity = new Vector3(0, -6, 0);
  splash.start();

  createHeavyRain(scene, isCoarse);
  createMist(scene, isCoarse);

  const camera = new FreeCamera(
    "chase",
    isCoarse ? new Vector3(0, 5.8, -6.2) : new Vector3(0, 4.8, -5.4),
    scene,
  );
  camera.minZ = 0.1;
  camera.fov = isCoarse ? 1.1 : 0.95;
  // Chase cam is scripted - strip default mouse/keyboard look so draw-drag works.
  camera.inputs.clear();
  scene.activeCamera = camera;

  try {
    const pipe = new DefaultRenderingPipeline("bahaPipe", true, scene, [camera]);
    pipe.fxaaEnabled = !isCoarse;
    pipe.bloomEnabled = true;
    pipe.bloomThreshold = 0.5;
    pipe.bloomWeight = isCoarse ? 0.4 : 0.65;
    pipe.bloomKernel = isCoarse ? 32 : 56;
    pipe.bloomScale = 0.5;
    pipe.imageProcessingEnabled = true;
    pipe.imageProcessing.contrast = 1.22;
    pipe.imageProcessing.exposure = 0.98;
    pipe.imageProcessing.toneMappingEnabled = true;
    pipe.imageProcessing.vignetteEnabled = true;
    pipe.imageProcessing.vignetteWeight = 2.4;
    pipe.imageProcessing.vignetteColor = new Color4(0.02, 0.02, 0.03, 1);
    pipe.chromaticAberrationEnabled = !isCoarse;
    if (pipe.chromaticAberration) {
      pipe.chromaticAberration.aberrationAmount = 14;
      pipe.chromaticAberration.radialIntensity = 0.3;
    }
  } catch (e) {
    console.warn("[habagat] post skipped", e);
  }

  // --- bend state ---
  let phase: Phase = "aim";
  let breath = BREATH_MAX;
  const draft: Vector3[] = [];
  let lockedPath: Vector3[] | null = null;
  let rideT = 0;
  let rideDuration = 1;
  let drawing = false;
  let draftLine: LinesMesh | null = null;
  let draftDot: Mesh | null = null;
  let lockedLine: LinesMesh | null = null;
  let tube: Mesh | null = null;
  let tubeOuter: Mesh | null = null;
  let channelMeshes: Mesh[] = [];
  let ribbonFx: ParticleSystem | null = null;
  let gustFx: ParticleSystem | null = null;

  const setBreathHud = () => hud.setBreath(breath / BREATH_MAX);
  setBreathHud();
  hud.setHint(
    isCoarse
      ? "Draw wind over the baha - lift to cut a path - ride"
      : "Draw wind over the flood - release to cut a path - ride",
  );
  hud.setStatus(
    "Habagat bender - shape monsoon wind through the baha. Reach high ground.",
  );

  /**
   * Babylon pick/createPickingRay expect CSS pixels relative to the canvas
   * (clientX - rect.left). They apply hardwareScalingLevel internally.
   * Do NOT scale by getRenderWidth/Height - that double-scales with
   * adaptToDeviceRatio and makes every ray miss the flood plane.
   */
  function toCanvasXY(clientX: number, clientY: number, pointerType = "mouse") {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    // Finger offset: aim point sits above the contact so the path stays visible.
    const aimY =
      clientY -
      (pointerType === "touch" || pointerType === "pen" ? touchAimOffsetY : 0);
    return {
      x: clientX - rect.left,
      y: aimY - rect.top,
      nx: (clientX - rect.left) / w,
      ny: (aimY - rect.top) / h,
    };
  }

  function clampToStrip(p: Vector3): Vector3 {
    // Slightly wider lateral band on phone - fat fingers need margin.
    const xHalf = STRIP_W * (isCoarse ? 0.46 : 0.42);
    p.x = Math.max(-xHalf, Math.min(xHalf, p.x));
    p.z = Math.max(1.0, Math.min(STRIP_LEN - 1.0, p.z));
    p.y = DRAW_Y;
    return p;
  }

  /** Screen -> point on flood draw plane. Always prefers a usable strip point. */
  function projectPointer(
    clientX: number,
    clientY: number,
    pointerType = "mouse",
  ): Vector3 | null {
    const { x, y, nx, ny } = toCanvasXY(clientX, clientY, pointerType);
    // Off-canvas (allow a little margin for fat-finger / offset)
    if (x < -24 || y < -48 || nx > 1.08 || ny > 1.12) return null;

    // 1) Ray x horizontal draw plane (reliable; water mesh is deformed/alpha)
    const ray = scene.createPickingRay(x, y, null, camera);
    const dy = ray.direction.y;
    if (Math.abs(dy) > 1e-5) {
      const t = (DRAW_Y - ray.origin.y) / dy;
      if (t > 0.05) {
        return clampToStrip(ray.origin.add(ray.direction.scale(t)));
      }
    }

    // 2) Mesh pick on water / stable pick plane
    const hit = scene.pick(x, y, (m) => m === water || m === pickPlane, false, camera);
    if (hit?.hit && hit.pickedPoint) {
      return clampToStrip(hit.pickedPoint.clone());
    }

    // 3) Screen-map fallback so a touch on the visible strip never "does nothing"
    const cx = (nx - 0.5) * STRIP_W * 0.9;
    const depth = 2 + (1 - Math.min(1, Math.max(0, ny))) * (STRIP_LEN * 0.55);
    return clampToStrip(
      new Vector3(cx + courierRoot.position.x * 0.25, DRAW_Y, courierRoot.position.z + depth),
    );
  }

  function clearDraftVisuals() {
    draftLine?.dispose();
    draftLine = null;
    draftDot?.dispose();
    draftDot = null;
  }

  function redrawDraft() {
    clearDraftVisuals();
    if (!draft.length) return;
    draftDot = MeshBuilder.CreateSphere(
      "draftDot",
      { diameter: isCoarse ? 0.72 : 0.55 },
      scene,
    );
    draftDot.position = draft[draft.length - 1].clone();
    const dm = new StandardMaterial("dd", scene);
    dm.emissiveColor = new Color3(0.65, 1, 1);
    dm.disableLighting = true;
    draftDot.material = dm;
    glow.addIncludedOnlyMesh(draftDot);
    if (draft.length < 2) return;
    draftLine = MeshBuilder.CreateLines(
      "draft",
      { points: draft.map((p) => p.clone()) },
      scene,
    );
    draftLine.color = new Color3(0.7, 1, 1);
    // LinesMesh is thin; second tube-ish halo via thicker second line offset is overkill -
    // bump glow so the path reads on murky water.
    glow.addIncludedOnlyMesh(draftLine);
  }

  function clearChannel() {
    for (const m of channelMeshes) m.dispose();
    channelMeshes = [];
  }

  function clearLockedVisuals() {
    lockedLine?.dispose();
    lockedLine = null;
    tube?.dispose();
    tube = null;
    tubeOuter?.dispose();
    tubeOuter = null;
    clearChannel();
    if (ribbonFx) {
      ribbonFx.dispose();
      ribbonFx = null;
    }
    if (gustFx) {
      gustFx.dispose();
      gustFx = null;
    }
  }

  /** Wind cuts a temporary path through flood water along the ribbon. */
  function carveBahaChannel(path: Vector3[]) {
    clearChannel();
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      // darker clearer water trench (reads as parted flood)
      const trench = MeshBuilder.CreateDisc(
        `trench_${i}`,
        { radius: 0.55, tessellation: 16 },
        scene,
      );
      trench.rotation.x = Math.PI / 2;
      trench.position = new Vector3(p.x, WATER_Y + 0.02, p.z);
      const tm = new StandardMaterial(`tm_${i}`, scene);
      tm.diffuseColor = new Color3(0.05, 0.07, 0.08);
      tm.specularColor = new Color3(0.9, 0.95, 1);
      tm.specularPower = 128;
      tm.alpha = 0.75;
      tm.emissiveColor = new Color3(0.02, 0.06, 0.08);
      trench.material = tm;
      trench.isPickable = false;
      channelMeshes.push(trench);

      // spray along channel
      if (i % 2 === 0) {
        const spray = MeshBuilder.CreateSphere(`spray_${i}`, { diameter: 0.2 }, scene);
        spray.position = new Vector3(p.x, WATER_Y + 0.25, p.z);
        const sm = new StandardMaterial(`sm_${i}`, scene);
        sm.emissiveColor = new Color3(0.7, 0.85, 1);
        sm.alpha = 0.35;
        sm.disableLighting = true;
        spray.material = sm;
        glow.addIncludedOnlyMesh(spray);
        channelMeshes.push(spray);
      }
    }
  }

  function spawnGust(at: Vector3) {
    const g = new ParticleSystem("gust", isCoarse ? 100 : 200, scene);
    g.particleTexture = whitePixel(scene);
    g.emitter = at.clone();
    g.minEmitBox = new Vector3(-0.3, 0, -0.3);
    g.maxEmitBox = new Vector3(0.3, 0.5, 0.3);
    g.color1 = new Color4(0.85, 0.95, 1, 0.9);
    g.color2 = new Color4(0.5, 0.75, 0.9, 0.5);
    g.colorDead = new Color4(0.2, 0.3, 0.4, 0);
    g.minSize = 0.1;
    g.maxSize = 0.4;
    g.minLifeTime = 0.25;
    g.maxLifeTime = 0.55;
    g.emitRate = 500;
    g.targetStopDuration = 0.3;
    g.manualEmitCount = isCoarse ? 100 : 200;
    g.direction1 = new Vector3(-3, 1, -3);
    g.direction2 = new Vector3(3, 4, 3);
    g.minEmitPower = 4;
    g.maxEmitPower = 10;
    g.blendMode = ParticleSystem.BLENDMODE_ADD;
    g.gravity = new Vector3(0, -2, 0);
    g.start();
    gustFx = g;
    window.setTimeout(() => {
      if (gustFx === g) {
        g.dispose();
        gustFx = null;
      }
    }, 900);
  }

  function spawnRibbonWind(path: Vector3[]) {
    const mid = path[Math.floor(path.length / 2)] ?? path[0];
    const ps = new ParticleSystem("ribbonWind", isCoarse ? 280 : 550, scene);
    ps.particleTexture = whitePixel(scene);
    ps.emitter = mid.clone();
    const minX = Math.min(...path.map((p) => p.x));
    const maxX = Math.max(...path.map((p) => p.x));
    const minZ = Math.min(...path.map((p) => p.z));
    const maxZ = Math.max(...path.map((p) => p.z));
    ps.minEmitBox = new Vector3(minX - mid.x, -0.1, minZ - mid.z);
    ps.maxEmitBox = new Vector3(maxX - mid.x, 0.8, maxZ - mid.z);
    ps.color1 = new Color4(0.7, 0.9, 1, 0.5);
    ps.color2 = new Color4(0.4, 0.7, 0.9, 0.25);
    ps.colorDead = new Color4(0.2, 0.3, 0.4, 0);
    ps.minSize = 0.04;
    ps.maxSize = 0.14;
    ps.minLifeTime = 0.3;
    ps.maxLifeTime = 0.7;
    ps.emitRate = isCoarse ? 140 : 260;
    ps.direction1 = new Vector3(-0.4, 0.8, -0.2);
    ps.direction2 = new Vector3(0.4, 2, 0.4);
    ps.minEmitPower = 0.8;
    ps.maxEmitPower = 2.5;
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.start();
    ribbonFx = ps;
  }

  function lockStroke() {
    if (draft.length < MIN_STROKE_POINTS || polylineLength(draft) < MIN_STROKE_LEN) {
      cancelStroke(true);
      return;
    }
    if (breath < BREATH_LOCK_COST * 0.45) {
      phase = "lost";
      hud.setStatus("Breath dry - the baha wins this run.");
      cancelStroke(false);
      return;
    }

    breath = Math.max(0, breath - BREATH_LOCK_COST);
    setBreathHud();

    const from = new Vector3(
      courierRoot.position.x,
      DRAW_Y,
      courierRoot.position.z,
    );
    // Elevated wind rail over flood + surface samples for channel
    lockedPath = [
      from,
      ...draft.map((p, i) => {
        const q = p.clone();
        // rail lifts slightly off water - ride the bend, not swim
        q.y = WATER_Y + 0.45 + Math.min(0.5, i * 0.02);
        return q;
      }),
    ];
    draft.length = 0;
    clearDraftVisuals();
    clearLockedVisuals();

    // Part the flood under the ribbon
    carveBahaChannel(
      lockedPath.map((p) => new Vector3(p.x, WATER_Y, p.z)),
    );

    lockedLine = MeshBuilder.CreateLines("locked", { points: lockedPath }, scene);
    lockedLine.color = new Color3(0.55, 0.95, 1);

    try {
      tube = MeshBuilder.CreateTube(
        "windCore",
        { path: lockedPath, radius: 0.16, tessellation: 10 },
        scene,
      );
      const tubeMat = new StandardMaterial("tubeMat", scene);
      tubeMat.emissiveColor = new Color3(0.45, 0.9, 1);
      tubeMat.alpha = 0.7;
      tubeMat.backFaceCulling = false;
      tube.material = tubeMat;
      glow.addIncludedOnlyMesh(tube);
      mirror.renderList!.push(tube);

      tubeOuter = MeshBuilder.CreateTube(
        "windHalo",
        { path: lockedPath, radius: 0.38, tessellation: 10 },
        scene,
      );
      const outerMat = new StandardMaterial("outerMat", scene);
      outerMat.emissiveColor = new Color3(0.2, 0.45, 0.7);
      outerMat.alpha = 0.2;
      outerMat.backFaceCulling = false;
      tubeOuter.material = outerMat;
      glow.addIncludedOnlyMesh(tubeOuter);
    } catch {
      /* */
    }

    spawnGust(from);
    spawnRibbonWind(lockedPath);

    const baseFov = camera.fov;
    camera.fov = baseFov * 1.07;
    window.setTimeout(() => {
      camera.fov = baseFov;
    }, 140);

    rideDuration = Math.max(polylineLength(lockedPath), 0.5) / RIDE_SPEED;
    rideT = 0;
    phase = "riding";
    drawing = false;
    wake.emitRate = isCoarse ? 100 : 180;
    splash.emitRate = 120;
    cloak.scaling.z = 1.4;
    hud.setStatus("Bend locked - path cut through the baha. Ride it.");
  }

  function cancelStroke(charge: boolean) {
    draft.length = 0;
    clearDraftVisuals();
    drawing = false;
    if (phase === "drawing") phase = "aim";
    if (charge) {
      breath = Math.max(0, breath - BREATH_CANCEL_COST);
      setBreathHud();
      hud.setStatus(
        isCoarse
          ? "Too short - drag farther across the flood, then lift."
          : "Too short - drag farther across the flood, then release.",
      );
    }
  }

  function resetRun() {
    phase = "aim";
    breath = BREATH_MAX;
    drawing = false;
    draft.length = 0;
    lockedPath = null;
    clearDraftVisuals();
    clearLockedVisuals();
    courierRoot.position = new Vector3(0, WATER_Y - 0.35, 2.0);
    courierRoot.rotation.set(0, 0, 0);
    wake.emitRate = 0;
    splash.emitRate = 40;
    cloak.scaling.z = 1;
    setBreathHud();
    hud.setHint(
      isCoarse
        ? "Draw wind over the baha - lift to cut a path - ride"
        : "Draw wind over the flood - release to cut a path - ride",
    );
    hud.setStatus("Again - shape monsoon wind through the baha. Reach high ground.");
  }

  function onPointerDown(
    clientX: number,
    clientY: number,
    pointerType = "mouse",
  ) {
    if (phase === "riding") return;
    if (phase === "won" || phase === "lost") {
      resetRun();
      return;
    }
    if (breath <= 0) {
      phase = "lost";
      hud.setStatus("Breath dry. Tap to try again.");
      return;
    }
    const p = projectPointer(clientX, clientY, pointerType);
    if (!p) {
      hud.setStatus(
        isCoarse
          ? "Finger-draw on the flood water (not the sky)."
          : "Aim at the flood water - draw the wind on the baha.",
      );
      return;
    }
    drawing = true;
    phase = "drawing";
    draft.length = 0;
    draft.push(p);
    redrawDraft();
    hud.setStatus(
      isCoarse
        ? "Shaping monsoon wind... lift finger to cut a path."
        : "Shaping monsoon wind... release to cut a path through the flood.",
    );
  }

  function onPointerMove(
    clientX: number,
    clientY: number,
    pointerType = "mouse",
  ) {
    if (!drawing || phase !== "drawing") return;
    const p = projectPointer(clientX, clientY, pointerType);
    if (!p) return;
    if (draft.length && Vector3.Distance(draft[draft.length - 1], p) < sampleDist) {
      return;
    }
    draft.push(p);
    redrawDraft();
  }

  function onPointerUp() {
    if (!drawing || phase !== "drawing") return;
    lockStroke();
  }

  /** Browser stole the gesture (Android scroll / multitouch) - lock if long enough. */
  function onPointerInterrupted() {
    if (!drawing || phase !== "drawing") return;
    if (draft.length >= MIN_STROKE_POINTS && polylineLength(draft) >= MIN_STROKE_LEN) {
      lockStroke();
    } else {
      cancelStroke(false);
      hud.setStatus(
        isCoarse
          ? "Gesture interrupted - one finger, drag on the flood, then lift."
          : "Gesture interrupted - try again.",
      );
    }
  }

  canvas.style.cursor = isCoarse ? "default" : "crosshair";
  canvas.style.touchAction = "none";
  canvas.style.webkitUserSelect = "none";
  canvas.style.userSelect = "none";
  // @ts-expect-error non-standard but real on WebKit/Chromium mobile
  canvas.style.webkitTouchCallout = "none";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "application");
  canvas.setAttribute(
    "aria-label",
    "Habagat flood strip. Draw wind with one finger, lift to lock and ride.",
  );

  let activePointerId: number | null = null;
  let activePointerType = "mouse";

  const onDown = (e: PointerEvent) => {
    // One-finger only - ignore extra touches (pinch / palm)
    if (activePointerId !== null && e.pointerId !== activePointerId) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    activePointerId = e.pointerId;
    activePointerType = e.pointerType || (hasTouch ? "touch" : "mouse");
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* capture optional; window listeners cover it */
    }
    onPointerDown(e.clientX, e.clientY, activePointerType);
  };

  const onMove = (e: PointerEvent) => {
    if (!drawing) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    e.preventDefault();
    const type = e.pointerType || activePointerType;
    // Android Chrome: high-frequency samples for smooth ribbons
    const coalesced =
      typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    if (coalesced.length > 0) {
      for (const ce of coalesced) {
        onPointerMove(ce.clientX, ce.clientY, type);
      }
    } else {
      onPointerMove(e.clientX, e.clientY, type);
    }
  };

  const onUp = (e: PointerEvent) => {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    e.preventDefault();
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* */
    }
    activePointerId = null;
    onPointerUp();
  };

  const onCancel = (e: PointerEvent) => {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    e.preventDefault();
    activePointerId = null;
    onPointerInterrupted();
  };

  // Pointer Events cover Android Chrome touch + desktop mouse.
  canvas.addEventListener("pointerdown", onDown, { passive: false });
  canvas.addEventListener("pointermove", onMove, { passive: false });
  canvas.addEventListener("pointerup", onUp, { passive: false });
  canvas.addEventListener("pointercancel", onCancel, { passive: false });
  canvas.addEventListener("lostpointercapture", (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId && drawing) {
      activePointerId = null;
      onPointerInterrupted();
    }
  });

  // Capture moves/up on window if capture is lost mid-drag (common on Android).
  window.addEventListener("pointermove", onMove, { passive: false });
  window.addEventListener("pointerup", onUp, { passive: false });
  window.addEventListener("pointercancel", onCancel, { passive: false });

  // Kill legacy touch defaults (pull-to-refresh / double-tap zoom / scroll).
  const blockTouch = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
  };
  canvas.addEventListener("touchstart", blockTouch, { passive: false });
  canvas.addEventListener("touchmove", blockTouch, { passive: false });
  canvas.addEventListener("touchend", blockTouch, { passive: false });
  document.addEventListener(
    "touchmove",
    (e) => {
      // While in-game, block page overscroll / pull-to-refresh.
      if (e.cancelable && (drawing || phase === "aim" || phase === "riding")) {
        e.preventDefault();
      }
    },
    { passive: false },
  );
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("gesturestart", (e) => e.preventDefault()); // Safari pinch

  let tWave = 0;
  let cloakPhase = 0;
  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
    tWave += dt;
    cloakPhase += dt * (phase === "riding" ? 16 : 6);
    cloak.rotation.y = Math.sin(cloakPhase) * 0.15;

    // Animate flood chop
    if (basePositions && waterPositions) {
      for (let i = 0; i < basePositions.length; i += 3) {
        const x = basePositions[i];
        const z = basePositions[i + 2];
        waterPositions[i + 1] =
          basePositions[i + 1] +
          Math.sin(x * 1.3 + tWave * 2.2) * 0.035 +
          Math.cos(z * 1.1 + tWave * 1.7) * 0.03;
      }
      water.updateVerticesData("position", waterPositions);
      water.refreshBoundingInfo();
    }

    // Pulse beacon
    const pulse = 0.85 + Math.sin(tWave * 3) * 0.15;
    goalLight.intensity = 2.4 * pulse;
    beaconMat.emissiveColor = new Color3(1, 0.8 * pulse, 0.35);

    if (phase === "riding" && lockedPath && lockedPath.length >= 2) {
      rideT += dt;
      const u = snappyProgress(rideT / rideDuration);
      const pos = catmullRom(lockedPath, u);
      courierRoot.position.x = pos.x;
      courierRoot.position.z = pos.z;
      // ride above water on the wind rail
      courierRoot.position.y = Math.max(WATER_Y - 0.15, pos.y - 0.55);
      const ahead = catmullRom(lockedPath, Math.min(1, u + 0.03));
      const dir = ahead.subtract(pos);
      if (dir.lengthSquared() > 1e-6) {
        courierRoot.rotation.y = Math.atan2(dir.x, dir.z);
      }
      courierRoot.rotation.z = Math.sin(u * Math.PI) * -0.14;

      if (u >= 1) {
        phase = "aim";
        lockedPath = null;
        wake.emitRate = 0;
        splash.emitRate = 40;
        cloak.scaling.z = 1;
        courierRoot.rotation.z = 0;
        courierRoot.position.y = WATER_Y - 0.35;
        window.setTimeout(() => clearLockedVisuals(), 600);
        const dGoal = Vector3.Distance(
          new Vector3(courierRoot.position.x, 0, courierRoot.position.z),
          new Vector3(goal.position.x, 0, goal.position.z),
        );
        if (dGoal < 3.0) {
          phase = "won";
          courierRoot.position.y = 1.1;
          splash.emitRate = 0;
          hud.setStatus("High ground. You bent the Habagat through the baha.");
          hud.setHint("Strip complete");
          spawnGust(goal.position.add(new Vector3(0, 2, 0)));
        } else if (breath <= 0) {
          phase = "lost";
          hud.setStatus("Breath dry - still in the flood.");
        } else {
          hud.setStatus("Still in the baha. Bend another path toward high ground.");
        }
      }
    }

    const target = courierRoot.position;
    const desired = new Vector3(
      target.x * 0.35,
      isCoarse ? 4.6 : 3.9,
      target.z - (isCoarse ? 6.0 : 5.2),
    );
    camera.position = Vector3.Lerp(
      camera.position,
      desired,
      1 - Math.pow(0.0007, dt),
    );
    camera.setTarget(new Vector3(target.x, target.y + 1.1, target.z + 4.2));
  });

  engine.runRenderLoop(() => scene.render());

  const onResize = () => applyCanvasSize();
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);
  // Android Chrome: URL bar show/hide changes layout without window.resize sometimes.
  const vv = window.visualViewport;
  vv?.addEventListener("resize", onResize);
  vv?.addEventListener("scroll", onResize);

  // Soft pause when tab backgrounded (saves battery on phone).
  const onVis = () => {
    if (document.hidden) engine.stopRenderLoop();
    else engine.runRenderLoop(() => scene.render());
  };
  document.addEventListener("visibilitychange", onVis);

  return {
    dispose: () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      vv?.removeEventListener("resize", onResize);
      vv?.removeEventListener("scroll", onResize);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      clearLockedVisuals();
      clearDraftVisuals();
      scene.dispose();
      engine.dispose();
    },
  };
}

function buildFloodCity(
  scene: Scene,
  glow: GlowLayer,
  mirror: MirrorTexture,
): Mesh[] {
  const meshes: Mesh[] = [];

  // Submerged curb / wall edges
  for (const side of [-1, 1] as const) {
    const wall = MeshBuilder.CreateBox(
      `wall_${side}`,
      { width: 1.6, height: 4.5, depth: STRIP_LEN + 6 },
      scene,
    );
    wall.position = new Vector3(
      side * (STRIP_W * 0.5 + 0.9),
      1.8,
      STRIP_LEN * 0.5,
    );
    const wm = new PBRMaterial(`wallMat_${side}`, scene);
    wm.albedoColor = new Color3(0.18, 0.17, 0.16);
    wm.roughness = 0.85;
    wm.metallic = 0.05;
    wall.material = wm;
    meshes.push(wall);

    // water stain band
    const stain = MeshBuilder.CreateBox(
      `stain_${side}`,
      { width: 1.62, height: 1.1, depth: STRIP_LEN + 6 },
      scene,
    );
    stain.position = new Vector3(
      side * (STRIP_W * 0.5 + 0.9),
      WATER_Y + 0.15,
      STRIP_LEN * 0.5,
    );
    const sm = new StandardMaterial(`stainMat_${side}`, scene);
    sm.diffuseColor = new Color3(0.1, 0.12, 0.11);
    sm.specularColor = new Color3(0.3, 0.35, 0.4);
    stain.material = sm;
    meshes.push(stain);
  }

  // Building silhouettes (compound / roadside)
  const zs = [7, 15, 23, 31, 39, 47];
  for (let i = 0; i < zs.length; i++) {
    const z = zs[i];
    for (const side of [-1, 1] as const) {
      const h = 3.5 + (i % 4);
      const b = MeshBuilder.CreateBox(
        `b_${side}_${i}`,
        { width: 2.4, height: h, depth: 3.5 },
        scene,
      );
      b.position = new Vector3(side * (STRIP_W * 0.5 + 2.3), h * 0.5, z);
      const bm = new PBRMaterial(`bm_${side}_${i}`, scene);
      bm.albedoColor = new Color3(0.22, 0.21, 0.2);
      bm.roughness = 0.8;
      b.material = bm;
      meshes.push(b);

      // lit windows
      const win = MeshBuilder.CreateBox(
        `win_${side}_${i}`,
        { width: 0.08, height: h * 0.4, depth: 2.0 },
        scene,
      );
      win.position = new Vector3(side * (STRIP_W * 0.5 + 1.15), h * 0.55, z);
      const cols = [
        new Color3(1, 0.85, 0.5),
        new Color3(0.7, 0.85, 1),
        new Color3(1, 0.5, 0.2),
      ];
      const c = cols[i % cols.length];
      const wMat = new StandardMaterial(`wMat_${side}_${i}`, scene);
      wMat.emissiveColor = c.scale(0.7);
      win.material = wMat;
      glow.addIncludedOnlyMesh(win);
      meshes.push(win);
    }
  }

  // Half-sunk vehicles (abstract blocks - flood identity)
  for (const [z, x, w] of [
    [12, 2.5, 2.8],
    [26, -2.2, 2.4],
    [40, 1.5, 3.0],
  ] as const) {
    const car = MeshBuilder.CreateBox(
      `car_${z}`,
      { width: w, height: 0.9, depth: 1.4 },
      scene,
    );
    car.position = new Vector3(x, WATER_Y - 0.15, z);
    const cm = new PBRMaterial(`carMat_${z}`, scene);
    cm.albedoColor = new Color3(0.25, 0.28, 0.32);
    cm.metallic = 0.6;
    cm.roughness = 0.35;
    car.material = cm;
    meshes.push(car);
  }

  // Orange safety barrier drums (emergency mood)
  for (let i = 0; i < 5; i++) {
    const drum = MeshBuilder.CreateCylinder(
      `drum_${i}`,
      { height: 0.7, diameter: 0.4 },
      scene,
    );
    drum.position = new Vector3(
      (i % 2 === 0 ? -1 : 1) * 3.5,
      WATER_Y + 0.15,
      8 + i * 8,
    );
    const dm = new StandardMaterial(`drumMat_${i}`, scene);
    dm.diffuseColor = new Color3(0.95, 0.35, 0.08);
    dm.emissiveColor = new Color3(0.25, 0.08, 0.02);
    drum.material = dm;
    glow.addIncludedOnlyMesh(drum);
    meshes.push(drum);
  }

  for (const m of meshes) mirror.renderList!.push(m);
  return meshes;
}

function createHeavyRain(scene: Scene, mobileLite: boolean) {
  const ps = new ParticleSystem("rain", mobileLite ? 800 : 2000, scene);
  ps.particleTexture = whitePixel(scene);
  ps.emitter = new Vector3(0, 12, STRIP_LEN * 0.45);
  ps.minEmitBox = new Vector3(-STRIP_W, 0, -STRIP_LEN * 0.5);
  ps.maxEmitBox = new Vector3(STRIP_W, 0, STRIP_LEN * 0.5);
  ps.color1 = new Color4(0.75, 0.85, 0.95, 0.45);
  ps.color2 = new Color4(0.5, 0.6, 0.75, 0.2);
  ps.colorDead = new Color4(0.3, 0.35, 0.4, 0);
  ps.minSize = 0.02;
  ps.maxSize = 0.045;
  ps.minScaleX = 0.35;
  ps.maxScaleX = 0.5;
  ps.minScaleY = 3;
  ps.maxScaleY = 6;
  ps.minLifeTime = 0.4;
  ps.maxLifeTime = 0.9;
  ps.emitRate = mobileLite ? 700 : 1400;
  ps.direction1 = new Vector3(-0.35, -1, 0.1);
  ps.direction2 = new Vector3(0.25, -1, -0.08);
  ps.minEmitPower = 10;
  ps.maxEmitPower = 16;
  ps.gravity = new Vector3(0, -8, 0);
  ps.blendMode = ParticleSystem.BLENDMODE_ADD;
  ps.start();
}

function createMist(scene: Scene, mobileLite: boolean) {
  const ps = new ParticleSystem("mist", mobileLite ? 60 : 140, scene);
  ps.particleTexture = whitePixel(scene);
  ps.emitter = new Vector3(0, WATER_Y + 0.3, STRIP_LEN * 0.5);
  ps.minEmitBox = new Vector3(-STRIP_W * 0.45, 0, -STRIP_LEN * 0.4);
  ps.maxEmitBox = new Vector3(STRIP_W * 0.45, 0.6, STRIP_LEN * 0.4);
  ps.color1 = new Color4(0.35, 0.38, 0.4, 0.1);
  ps.color2 = new Color4(0.25, 0.28, 0.3, 0.05);
  ps.colorDead = new Color4(0.15, 0.15, 0.18, 0);
  ps.minSize = 1.5;
  ps.maxSize = 3.2;
  ps.minLifeTime = 2.5;
  ps.maxLifeTime = 5;
  ps.emitRate = mobileLite ? 10 : 20;
  ps.direction1 = new Vector3(-0.15, 0.05, -0.1);
  ps.direction2 = new Vector3(0.15, 0.15, 0.1);
  ps.minEmitPower = 0.08;
  ps.maxEmitPower = 0.3;
  ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  ps.start();
}
