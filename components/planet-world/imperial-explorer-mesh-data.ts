import * as THREE from 'three';

/**
 * Lightweight low-poly hull geometry for the Imperial survey explorer.
 * Kept synchronous so the same vessel factory can be used by orbit, flight,
 * and harbor scenes without asynchronous GLTF loading.
 */
export function createImperialExplorerHullGeometry() {
  // Bow to stern stations. The craft is deliberately an exploration vessel,
  // with a broad central body, raised shoulders and a tapered forward profile.
  const stations = [
    { z: -0.50, width: 0.015, top: 0.025, bottom: -0.018 },
    { z: -0.39, width: 0.105, top: 0.105, bottom: -0.065 },
    { z: -0.24, width: 0.185, top: 0.145, bottom: -0.105 },
    { z: -0.04, width: 0.205, top: 0.125, bottom: -0.12 },
    { z: 0.17, width: 0.18, top: 0.105, bottom: -0.105 },
    { z: 0.34, width: 0.145, top: 0.085, bottom: -0.082 },
    { z: 0.45, width: 0.09, top: 0.06, bottom: -0.055 },
    { z: 0.49, width: 0.025, top: 0.035, bottom: -0.03 },
  ];
  const vertices: number[] = [];
  const indices: number[] = [];
  const sides = 8;
  for (const station of stations) {
    for (let side = 0; side < sides; side += 1) {
      const angle = (side / sides) * Math.PI * 2;
      const y = Math.sin(angle);
      const x = Math.cos(angle) * station.width;
      const halfHeight = (station.top - station.bottom) * 0.5;
      const centerY = (station.top + station.bottom) * 0.5;
      vertices.push(x, centerY + y * halfHeight, station.z);
    }
  }
  for (let station = 0; station < stations.length - 1; station += 1) {
    for (let side = 0; side < sides; side += 1) {
      const a = station * sides + side;
      const b = station * sides + ((side + 1) % sides);
      const c = (station + 1) * sides + side;
      const d = (station + 1) * sides + ((side + 1) % sides);
      indices.push(a, b, c, b, d, c);
    }
  }
  const bowCenter = vertices.length / 3;
  vertices.push(0, 0.002, -0.515);
  const sternCenter = vertices.length / 3;
  vertices.push(0, 0.002, 0.505);
  for (let side = 0; side < sides; side += 1) {
    indices.push(bowCenter, (side + 1) % sides, side);
    const last = (stations.length - 1) * sides;
    indices.push(sternCenter, last + side, last + ((side + 1) % sides));
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = 'imperial-explorer-low-poly-hull';
  return geometry;
}
