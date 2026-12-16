import {
  AnimationClip,
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  NumberKeyframeTrack,
  PointLight,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Model } from './read';

/** A tiny harbour lamp made entirely in memory. Its animated parts use the imported model controls. */
export function lantern(): Model {
  const root = new Group();
  const metal = (color: number, roughness = 0.3) => new MeshStandardMaterial({ color, metalness: 0.76, roughness });
  const copper = metal(0xcb713a);
  const gold = metal(0xffbd65, 0.22);
  const enamel = metal(0x147676, 0.42);
  const iron = metal(0x303747, 0.47);
  const amber = new MeshStandardMaterial({ color: 0xffb151, emissive: 0xff6f13, emissiveIntensity: 3.5 });
  const glass = new MeshStandardMaterial({
    color: 0xffdd9a,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    roughness: 0.07,
    metalness: 0.44,
  });
  function mount(
    parent: Object3D,
    geometry: BufferGeometry,
    material: MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
  ) {
    const item = new Mesh(geometry, material);
    item.position.set(x, y, z);
    parent.add(item);
    return item;
  }
  const shell = (top: number, bottom: number, height: number, y: number, material = copper) =>
    mount(root, new CylinderGeometry(top, bottom, height, 48), material, 0, y, 0);
  const ring = (y: number, radius: number, material = gold, width = 0.025) => {
    const item = mount(root, new TorusGeometry(radius, width, 10, 64), material, 0, y, 0);
    item.rotation.x = Math.PI / 2;
  };
  shell(0.64, 0.61, 0.09, 0.045, iron);
  shell(0.65, 0.65, 0.12, 0.15, enamel);
  shell(0.46, 0.64, 0.19, 0.305, enamel);
  shell(0.56, 0.47, 0.08, 0.44);
  ring(0.22, 0.64);
  ring(0.49, 0.555);
  ring(0.09, 0.64, copper);
  shell(0.48, 0.48, 1.1, 1.05, glass);
  shell(0.22, 0.32, 0.09, 0.54, iron);
  shell(0.16, 0.18, 0.09, 0.63, gold);
  // The faceted lens and concentric ribs catch a warm point light.
  const core = mount(root, new CapsuleGeometry(0.146, 0.43, 8, 32), amber, 0, 1.018, 0);
  core.name = 'Filament';
  const light = new PointLight(0xff862e, 1.65, 2.6);
  light.name = 'Light';
  light.position.y = 1.05;
  root.add(light);
  for (let i = 0; i < 9; i++) ring(0.65 + i * 0.1, 0.38, glass, 0.04);
  for (let i = 0; i < 6; i++) {
    const post = new Group();
    root.add(post);
    post.rotation.y = (i * Math.PI) / 3;
    mount(post, new CylinderGeometry(0.027, 0.027, 1.12, 12), copper, 0.529, 1.05, 0);
    mount(post, new SphereGeometry(0.044, 12, 8), gold, 0.639, 0.16, 0);
    for (const y of [0.555, 1.544]) mount(post, new CylinderGeometry(0.048, 0.048, 0.132, 12), gold, 0.529, y, 0);
  }
  ring(1.1, 0.53, copper, 0.013);
  shell(0.605, 0.56, 0.1, 1.65);
  ring(1.6, 0.56);
  shell(0.29, 0.67, 0.29, 1.845, enamel);
  ring(1.7, 0.66, copper, 0.04);
  ring(1.99, 0.29);
  shell(0.255, 0.255, 0.19, 2.085, iron);
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const vent = mount(
      root,
      new BoxGeometry(0.037, 0.108, 0.02),
      copper,
      Math.sin(angle) * 0.254,
      2.08,
      Math.cos(angle) * 0.254,
    );
    vent.rotation.y = angle;
  }
  shell(0.22, 0.32, 0.08, 2.22);
  ring(2.183, 0.32);
  mount(root, new TorusGeometry(0.104, 0.027, 12, 32), gold, 0, 2.33, 0);
  const handle = new Group();
  handle.name = 'Handle';
  handle.position.y = 1.545;
  root.add(handle);
  mount(handle, new TorusGeometry(0.723, 0.034, 12, 64, Math.PI), copper, 0, 0.53, 0);
  for (const sign of [-1, 1]) {
    mount(handle, new CylinderGeometry(0.034, 0.034, 0.54, 16), copper, sign * 0.723, 0.262, 0);
    mount(handle, new CylinderGeometry(0.081, 0.081, 0.2, 18), gold, sign * 0.648, 0, 0).rotation.z = Math.PI / 2;
    mount(handle, new SphereGeometry(0.052, 16, 8), enamel, sign * 0.751, 0, 0);
  }
  const tracks = [
    new NumberKeyframeTrack('Handle.rotation[x]', [0, 1, 2, 3, 4], [0, 0.28, 0, -0.28, 0]),
    new NumberKeyframeTrack('Light.intensity', [0, 0.75, 1.9, 2.2, 3, 4], [1.65, 2.6, 1.3, 1.95, 2.6, 1.65]),
    new NumberKeyframeTrack('Filament.scale[y]', [0, 1, 2, 3, 4], [1, 0.84, 1, 1.16, 1]),
  ];
  return { root, clips: [new AnimationClip('', 4, tracks)] };
}
