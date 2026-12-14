import * as THREE from './vendor/three/three.module.min.js';

// Photometric positions are in the same metres as the diffusers.
export function lightOffice(scene, surfaces, live = false) {
  scene.background = surfaces.district;
  scene.environment = surfaces['district-light'];
  scene.backgroundIntensity = .98;
  scene.environmentIntensity = .72;
  scene.backgroundRotation.y = scene.environmentRotation.y = .68;
  const sun = new THREE.DirectionalLight(0xffedda, 2.86);
  sun.position.set(23, 14, 17);
  sun.target.position.set(-2, 0, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 17, bottom: -18, near: .1, far: 76 });
  sun.shadow.normalBias = .012;
  sun.shadow.bias = -.00014;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xf1f5ff, 0xd8c6af, .98));

  const fixtures = [
    [4.25,2.45,2.89, 4.30,.91,3.22, 5.2,4.0],
    [5.78,2.55,3.70, 5.76,.91,3.58, 5.0,3.7],
    [-7.35,2.68,-1.08, -7.35,1.42,-.80, 2.3,3.0],
    [7.12,2.58,-3.04, 7.12,.76,-3.04, 9.8,4.3],
    [-6.70,2.79,-10.58, -6.70,.76,-10.58, 8.4,4.2]
  ];
  const lights = fixtures.slice(0, live ? 2 : fixtures.length).map(() => {
    const light = new THREE.SpotLight(0xffdeb1, 1, 1, .93, .8, 2);
    scene.add(light, light.target);
    return light;
  });
  function aim(light, fixture, weight) {
    const [x,y,z,tx,ty,tz,intensity,range] = fixture;
    light.position.set(x,y,z);
    light.target.position.set(tx,ty,tz);
    light.distance = range;
    light.intensity = intensity * weight;
  }
  lights.forEach((light, i) => aim(light, fixtures[i], 1));
  // All fixtures contribute to the baked room reflections. At walking
  // distance, evaluate only the two nearest ceiling fixtures per fragment.
  const ranked = fixtures.map((fixture) => ({fixture,distance:0}));
  function follow(position) {
    for (const entry of ranked) {
      entry.distance = Math.hypot(position.x-entry.fixture[0],position.z-entry.fixture[2]);
    }
    ranked.sort((a,b) => a.distance-b.distance);
    lights.forEach((light,i) => {
      const entry = ranked[i];
      aim(light,entry.fixture,1-THREE.MathUtils.smoothstep(entry.distance,5.5,7.1));
    });
  }
  const readingLamp = new THREE.PointLight(0xffdfb4, 2.1, 3.1, 2);
  readingLamp.position.set(9.07,1.55,-9.57);
  scene.add(readingLamp);
  return { sun, follow };
}

export const probePositions = [
  [3.62,1.52,4.53], [-6.02,1.56,-2.85], [6.28,1.56,-2.65],
  [-5.33,1.55,-10.0], [6.34,1.51,-11.1]
];

export async function loadReflections() {
  const url = new URL('../assets/images/northline/room-reflections.bin.gz', import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error('Northline reflection probes: HTTP ' + response.status);
  let buffer = await response.arrayBuffer();
  const signature = new Uint8Array(buffer,0,Math.min(2,buffer.byteLength));
  if (signature[0] === 31 && signature[1] === 139) {
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    buffer = await new Response(stream).arrayBuffer();
  }
  const width = 256, height = 128, stride = width * height * 4;
  if (buffer.byteLength !== probePositions.length * stride * 2) throw new Error('Invalid Northline reflection atlas');
  return probePositions.map((_, i) => {
    const data = new Uint16Array(buffer, i * stride * 2, stride);
    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  });
}
