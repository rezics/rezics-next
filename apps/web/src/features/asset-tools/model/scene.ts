import {
  ACESFilmicToneMapping,
  AnimationMixer,
  Color,
  DirectionalLight,
  DoubleSide,
  GridHelper,
  Group,
  HemisphereLight,
  MeshBasicMaterial,
  MeshNormalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SkeletonHelper,
  Vector3,
  WebGLRenderer,
  type AnimationAction,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ModelIssue } from './admission';
import type { inspectModel, Model } from './read';

export const surfaces = ['original', 'clay', 'normal', 'wire'] as const;
export const cameras = ['home', 'front', 'side', 'top'] as const;
type Camera = (typeof cameras)[number];
const directions = {
  home: [0.56, 0.27, 1],
  front: [0, 0, 1],
  side: [1, 0, 0],
  top: [0, 1, 0.0001],
} as const;
export const defaults = {
  surface: 'original' as (typeof surfaces)[number],
  grid: true,
  skeleton: false,
  light: false,
  spin: false,
  exposure: 100,
  clip: 0,
  playing: false,
  speed: 1,
};
export type Options = typeof defaults;
export type Viewer = ReturnType<typeof createViewer>;

function lighting(renderer: WebGLRenderer) {
  const room = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  try {
    return pmrem.fromScene(room, 0.04);
  } finally {
    room.dispose();
    pmrem.dispose();
  }
}

/** The owner retains the imported model and disposes it after the viewport detaches. */
export function createViewer(
  canvas: HTMLCanvasElement,
  model: Model,
  inspected: ReturnType<typeof inspectModel>,
  reportTime: (time: number) => void,
  failed: () => void,
) {
  const { bounds, meshes } = inspected;
  const { root, clips } = model;
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) throw new ModelIssue('graphics');
  const renderer = new WebGLRenderer({ canvas, context, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = ACESFilmicToneMapping;
  const camera = new PerspectiveCamera(36, 1, 0.003, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = 0.14;
  controls.maxDistance = 21;
  controls.autoRotateSpeed = 1.1;
  const mixer = new AnimationMixer(root);
  const scene = new Scene();
  const materials = {
    wire: new MeshBasicMaterial({ color: 0x2ab8a8, wireframe: true }),
    normal: new MeshNormalMaterial({ side: DoubleSide }),
    clay: new MeshStandardMaterial({ color: 0xd0d3da, metalness: 0.06, roughness: 0.7, side: DoubleSide }),
  };
  const stage = new Group();
  // Normalize the parent, preserving animated local transforms, clips and authored dimensions.
  const radius = bounds.getSize(new Vector3()).length() / 2;
  stage.scale.setScalar(1 / radius);
  stage.position.copy(bounds.getCenter(new Vector3())).multiplyScalar(-1 / radius);
  stage.add(root);
  const skeleton = new SkeletonHelper(stage);
  const grid = new GridHelper(8, 40, 0x718aa3, 0x718aa3);
  grid.material.transparent = true;
  grid.material.opacity = 0.28;
  grid.position.y = bounds.min.y / radius + stage.position.y - 0.003;
  const key = new DirectionalLight(0xffe9d7, 2.7);
  key.position.set(3, 5, 4);
  const rim = new DirectionalLight(0x83ceff, 2.6);
  rim.position.set(-3, 2, -2);
  scene.add(stage, skeleton, grid, key, rim, new HemisphereLight(0xf4f9ff, 0x617086, 1.15));
  const background = new Color();
  scene.background = background;
  let environment: ReturnType<typeof lighting> | undefined;
  let options = defaults;
  let action: AnimationAction | undefined;
  let activeClip = -1;
  let disposed = false;
  let visible = true;
  let pending = 0;
  let previous = 0;
  let reported = 0;

  function request() {
    if (!disposed && !pending && visible && !document.hidden) pending = requestAnimationFrame(frame);
  }
  function frame(now: number) {
    pending = 0;
    if (disposed || !visible || document.hidden) return;
    try {
      const delta = previous ? Math.min((now - previous) / 1000, 0.08) : 0;
      previous = now;
      if (action && options.playing) {
        mixer.update(delta * options.speed);
        if (now - reported > 80) {
          reported = now;
          reportTime(action.time);
        }
      }
      if (options.spin) controls.update(delta);
      renderer.render(scene, camera);
      if (options.spin || (action && options.playing)) request();
    } catch {
      failed();
    }
  }
  function seek(time: number) {
    if (!action) return;
    action.time = Math.max(0, Math.min(time, action.getClip().duration));
    mixer.update(0);
    reportTime(action.time);
    request();
  }
  function update(next: Options) {
    const last = options;
    options = next;
    if (last.surface !== next.surface) {
      for (const [mesh, original] of meshes)
        mesh.material = next.surface === 'original' ? original : materials[next.surface];
    }
    controls.autoRotate = next.spin;
    grid.visible = next.grid;
    skeleton.visible = next.skeleton;
    background.setHex(next.light ? 0xe6ebf1 : 0x172335);
    renderer.toneMappingExposure = next.exposure / 100;
    if (next.clip !== activeClip) {
      activeClip = next.clip;
      action?.stop();
      const clip = clips[activeClip];
      action = clip ? mixer.clipAction(clip).reset().play() : undefined;
      mixer.update(0);
      reportTime(0);
    }
    if (action && last.playing && !next.playing) reportTime(action.time);
    if (last.spin !== next.spin || last.playing !== next.playing) previous = 0;
    request();
  }
  function fit(preset: Camera = 'home') {
    const vertical = (camera.fov * Math.PI) / 360;
    const halfAngle = Math.atan(Math.tan(vertical) * Math.min(1, camera.aspect));
    controls.target.set(0, 0, 0);
    camera.position.fromArray(directions[preset]).setLength(1.07 / Math.sin(halfAngle));
    controls.update(0);
    request();
  }
  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    const previousAspect = camera.aspect;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (previousAspect !== camera.aspect) {
      camera.position
        .sub(controls.target)
        .multiplyScalar(Math.min(1, previousAspect) / Math.min(1, camera.aspect))
        .add(controls.target);
      controls.update(0);
    }
    request();
  }
  function keyControls(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const dx = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const dy = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
    if (dx || dy) {
      if (event.shiftKey) controls.pan(dx * 25, -dy * 25);
      else if (dx) controls.rotateLeft((dx * Math.PI) / 12);
      else controls.rotateUp((dy * Math.PI) / 12);
    } else if (event.key === '+' || event.key === '=') controls.dollyIn(0.85);
    else if (event.key === '-') controls.dollyOut(0.85);
    else if (event.key === 'Home') fit();
    else return;
    event.preventDefault();
  }
  function wake() {
    previous = 0;
    request();
  }
  const size = new ResizeObserver(resize);
  const viewport = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? false;
    wake();
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(pending);
    size.disconnect();
    viewport.disconnect();
    document.removeEventListener('visibilitychange', wake);
    canvas.removeEventListener('keydown', keyControls);
    canvas.removeEventListener('webglcontextlost', failed);
    controls.removeEventListener('change', request);
    controls.dispose();
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    for (const [mesh, original] of meshes) mesh.material = original;
    for (const material of Object.values(materials)) material.dispose();
    skeleton.dispose();
    grid.dispose();
    environment?.dispose();
    stage.remove(root);
    renderer.dispose();
    // A replacement pane owns a new canvas. Keep the context only for a remount on this canvas.
    if (!canvas.isConnected && !context?.isContextLost()) renderer.forceContextLoss();
  }
  try {
    environment = lighting(renderer);
    scene.environment = environment.texture;
    controls.addEventListener('change', request);
    canvas.addEventListener('keydown', keyControls);
    canvas.addEventListener('webglcontextlost', failed);
    document.addEventListener('visibilitychange', wake);
    viewport.observe(canvas);
    size.observe(canvas);
    resize();
    fit();
    update(defaults);
  } catch (error) {
    dispose();
    throw error;
  }
  function capture() {
    if (disposed || context?.isContextLost()) throw new ModelIssue('graphics');
    renderer.render(scene, camera);
    return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  }
  return { update, seek, fit, capture, dispose };
}
