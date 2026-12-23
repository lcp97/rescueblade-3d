import * as THREE from 'three';

/** Light beam and floating marker over a goal still to reach. */
export interface Beacon {
  root: THREE.Group;
  beam: THREE.Mesh;
  marker: THREE.Mesh;
}

export const BEACON_YELLOW = 0xffd23f;
export const BEACON_BASE = 0xf0642d;
const BEAM_HEIGHT = 700;

export function buildBeacon(color: number): Beacon {
  const root = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 16, BEAM_HEIGHT, 16, 1, true).translate(0, BEAM_HEIGHT / 2, 0),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  beam.renderOrder = 2;
  // A chevron pointing down, floating above the goal.
  const marker = new THREE.Mesh(
    new THREE.ConeGeometry(9, 16, 4).rotateX(Math.PI),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, fog: false }),
  );
  root.add(beam, marker);
  root.visible = false;
  return { root, beam, marker };
}

/** Puts it over a goal; it fades out as the copter comes close, so it never hides what it marks. */
export function placeBeacon(b: Beacon, x: number, y: number, z: number, height: number, from: { x: number; y: number; z: number }, time: number, phase = 0): void {
  b.root.visible = true;
  b.root.position.set(x, y, z);
  const near = THREE.MathUtils.smoothstep(Math.hypot(x - from.x, z - from.z, (y - from.y) * 0.5), 60, 260);
  (b.beam.material as THREE.MeshBasicMaterial).opacity = 0.3 * near * (0.75 + 0.25 * Math.sin(time * 3 + phase));
  b.beam.visible = near > 0.01;
  b.marker.position.y = height + 8 * Math.sin(time * 2.5 + phase);
  b.marker.rotation.y = time * 1.5;
  (b.marker.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.6 * near;
}
