import * as THREE from './vendor/three/three.module.min.js';

// Probe centres, in the same metres and axes as the independent office mesh.
export const minimum = [-11.2, .12, -14.9];
export const maximum = [11.2, 3.85, 7.55];
export const dimensions = [33, 8, 35];
const [nx, ny, nz] = dimensions;
const probeCount = nx * ny * nz;

// Unsigned normalized RGBA contains linear RGB diffuse daylight and the
// fraction of unoccluded rays. A 3D texture interpolates the eight probes.
export async function loadDaylight(url = new URL('../assets/images/northline/daylight.bin', import.meta.url)) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Northline daylight field: HTTP ' + response.status);
  const data = new Uint8Array(await response.arrayBuffer());
  if (data.length !== probeCount * 4) throw new Error('Northline daylight field: invalid size');
  const texture = new THREE.Data3DTexture(data, nx, ny, nz);
  texture.name = 'Office diffuse daylight';
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

export function applyDaylight(scene, texture) {
  const materials = new Set();
  scene.traverse((object) => {
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const mat of list) if (mat?.isMeshStandardMaterial && !mat.userData.glazing) materials.add(mat);
  });
  for (const material of materials) {
    const compile = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + ':office-daylight-1';
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.nlDaylightField = { value: texture };
      shader.uniforms.nlDaylightMin = { value: new THREE.Vector3(...minimum) };
      shader.uniforms.nlDaylightSpan = { value: new THREE.Vector3(...maximum).sub(shader.uniforms.nlDaylightMin.value) };
      const varying = 'varying vec3 nlLightPosition;\n';
      shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec4 nlInstancePosition = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          nlInstancePosition = instanceMatrix * nlInstancePosition;
        #endif
        nlLightPosition = (modelMatrix * nlInstancePosition).xyz;
      `);
      shader.fragmentShader = varying + 'uniform highp sampler3D nlDaylightField;\n' +
        'uniform vec3 nlDaylightMin; uniform vec3 nlDaylightSpan;\n' +
        shader.fragmentShader.replace('#include <lights_fragment_end>', `
          #include <lights_fragment_end>
          vec3 nlWorldNormal = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
          vec3 nlGrid = (nlLightPosition + .13 * nlWorldNormal - nlDaylightMin) / nlDaylightSpan;
          // Leave other floors and the outside terrace under the outdoor rig.
          if (all(greaterThanEqual(nlGrid, vec3(-.025))) && all(lessThanEqual(nlGrid, vec3(1.025)))) {
            vec3 counts = vec3(textureSize(nlDaylightField, 0));
            vec3 coords = (clamp(nlGrid, 0., 1.) * (counts - 1.) + .5) / counts;
            vec4 daylight = texture(nlDaylightField, coords);
            reflectedLight.indirectDiffuse *= clamp(vec3(.37) + 2.10 * daylight.rgb, .37, 1.);
            reflectedLight.indirectSpecular *= mix(.68, 1., min(1., daylight.a * 2.2)) * .25 + .75;
          }
        `);
    };
    material.needsUpdate = true;
  }
}

