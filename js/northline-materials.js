import * as THREE from './vendor/three/three.module.min.js';

const finishTextures = ['oak', 'travertine', 'concrete', 'wool', 'leather', 'brushed'];
const reliefFor = new WeakMap();

export async function loadOfficeSurfaces(anisotropy) {
  const names = ['district', 'district-light', 'upper-floor', ...finishTextures, ...finishTextures.map((name) => name + '-relief')];
  const loader = new THREE.TextureLoader();
  const loaded = await Promise.allSettled(names.map((name) =>
    loader.loadAsync(new URL(`../assets/images/northline/${name}.webp`, import.meta.url).href)));
  const failure = loaded.find((result) => result.status === 'rejected');
  if (failure) {
    for (const result of loaded) if (result.status === 'fulfilled') result.value.dispose();
    throw failure.reason;
  }
  const surfaces = Object.fromEntries(names.map((name, index) => [name, loaded[index].value]));
  for (const [name, map] of Object.entries(surfaces)) {
    map.name = name;
    map.colorSpace = name.endsWith('-relief') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (name.startsWith('district')) {
      map.mapping = THREE.EquirectangularReflectionMapping;
    } else {
      map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
      map.anisotropy = Math.min(8, anisotropy);
    }
  }
  for (const name of finishTextures) reliefFor.set(surfaces[name], surfaces[name + '-relief']);
  return surfaces;
}

// For parallel faces the outgoing ray is parallel to the incident one. In a
// 12 mm sheet its lateral shift at 45 degrees is only 4 mm. Composite the
// sharp scene directly and use the two air/glass interfaces for reflectance.
export function interiorGlass() {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xe4efe9, metalness: 0, roughness: .025, ior: 1.52,
    transparent: true, depthWrite: false, thickness: .012,
    attenuationColor: 0xb0d4ca, attenuationDistance: .40
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.nlGlassIOR = {value: material.ior};
    shader.uniforms.nlGlassThickness = {value: material.thickness};
    shader.fragmentShader = 'uniform float nlGlassIOR; uniform float nlGlassThickness;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        float cosI = max(abs(dot(normal, geometryViewDir)), .001);
        float cosT = sqrt(1. - (1. - cosI*cosI)/(nlGlassIOR*nlGlassIOR));
        float rS = (cosI - nlGlassIOR*cosT)/(cosI + nlGlassIOR*cosT);
        float rP = (nlGlassIOR*cosI - cosT)/(nlGlassIOR*cosI + cosT);
        float f = .5*(rS*rS + rP*rP);
        float sheet = 2.*f/(1.+f);
        float absorb = 1.-exp(-.95*nlGlassThickness/cosT);
        float alpha = sheet + (1.-sheet)*absorb;
        vec3 highlights = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
        gl_FragColor = vec4((highlights * (2./(1.+f)) + vec3(.10,.24,.19)*absorb)/max(alpha,.001),alpha);
      `);
  };
  material.userData.glazing = true;
  return material;
}

// These sealed floors are only viewed from outside. Project the interior onto
// a plane behind each window, then reflect the same sky seen by the camera.
export function facadeGlazing(surfaces) {
  const glass = new THREE.MeshBasicMaterial({ map: surfaces['upper-floor'] });
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.nlDistrict = { value: surfaces.district };
    const varyings = 'varying vec3 nlPosition; varying vec3 nlNormal; varying vec3 nlBay;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      nlPosition = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
      nlNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
      nlBay = instanceMatrix[3].xyz;`);
    shader.fragmentShader = 'uniform sampler2D nlDistrict;\n' + varyings + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 normal = normalize(nlNormal);
      vec3 viewDir = normalize(cameraPosition - nlPosition);
      vec3 tangent = abs(normal.y) < .9 ? normalize(cross(vec3(0.,1.,0.), normal)) : vec3(1.,0.,0.);
      float front = max(dot(viewDir, normal), .2);
      float floorNo = floor(nlBay.y / 3.70);
      vec2 roomUv = vec2(dot(nlPosition, tangent) / 10.8 + floorNo * .38,
                         vMapUv.y) - vec2(dot(viewDir, tangent) * .12, viewDir.y * .23) / front;
      vec3 interior = texture2D(map, vec2(roomUv.x, clamp(roomUv.y, .02, .98))).rgb;
      float bayRandom = fract(sin(dot(floor(nlBay), vec3(4.12, 9.53, 3.42))) * 437.13);
      if (bayRandom > .65 && vMapUv.y > .99 - .41 * bayRandom) {
        interior = mix(interior, vec3(.34, .32, .27), .79);
      }
      vec3 reflection = reflect(-viewDir, normal);
      float azimuth = atan(reflection.z, reflection.x) + .68;
      vec2 skyUv = vec2(fract(azimuth * .15915494 + .5), asin(clamp(reflection.y,-1.,1.)) * .31830989 + .5);
      vec3 sky = texture2D(nlDistrict, skyUv).rgb;
      float fresnel = .32 + .55 * pow(1. - front, 3.);
      diffuseColor.rgb *= mix(interior * (.52 + .26 * bayRandom), sky * vec3(.83,.94,.98), fresnel);
    `);
  };
  return glass;
}

// The boxes share geometry. Project their scans in metres so a counter edge,
// a full wall and a single timber fin retain the same visible grain size.
export function surfaceMaterial(map, color, roughness, metres, alongGrain = false, metalness = 0) {
  const properties = { color, map, roughness, metalness };
  const relief = reliefFor.get(map);
  if (relief) properties.normalMap = relief;
  // Woven wool scatters highlights along the contour; keep the varnish of
  // honed timber and the clear finish on leather separate from that fabric lobe.
  let material;
  if (map.name === 'wool') {
    material = new THREE.MeshPhysicalMaterial({
      ...properties, sheen: .32, sheenColor: color, sheenRoughness: .83
    });
  } else if (map.name === 'leather') {
    material = new THREE.MeshPhysicalMaterial({
      ...properties, clearcoat: .13, clearcoatRoughness: .46
    });
  } else {
    material = new THREE.MeshStandardMaterial(properties);
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.nlTileSize = { value: new THREE.Vector2(...metres) };
    shader.vertexShader = 'uniform vec2 nlTileSize;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 localMetres = position * size;
        vec3 axis = abs(normal);
        vec2 face = axis.y > max(axis.x, axis.z) ? localMetres.xz :
                    axis.x > axis.z ? localMetres.zy : localMetres.xy;
        ${alongGrain ? `vec2 extent = axis.y > max(axis.x, axis.z) ? size.xz : axis.x > axis.z ? size.zy : size.xy;
        if (extent.y > extent.x) face = face.yx;` : ''}
        vec3 origin = instanceMatrix[3].xyz;
        vMapUv = face / nlTileSize + vec2(dot(origin.xz, vec2(.73,.37)), origin.y + origin.z * .41);
        #ifdef USE_NORMALMAP
          vNormalMapUv = vMapUv;
        #endif
      #endif`);
    if (!relief) return;
    // One linear sample carries tangent normal XY, roughness variation and
    // pore occlusion (or exposed conductor coverage on the brushed finish).
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      vec4 finishSample = texture2D(normalMap, vNormalMapUv);
      roughnessFactor = clamp(roughnessFactor + (finishSample.b - .5) * .56, .06, 1.);
    `).replace('#include <normal_fragment_maps>', `
      vec2 xy = (finishSample.rg * 2. - 1.) * normalScale;
      xy *= 1. - 2. * mod(floor(vNormalMapUv), 2.);
      normal = normalize(tbn * vec3(xy, sqrt(max(.001, 1. - dot(xy,xy)))));
    `);
    if (map.name === 'brushed') {
      shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\n metalnessFactor *= finishSample.a;');
    } else {
      shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse *= finishSample.a;
        #ifdef USE_ENVMAP
          reflectedLight.indirectSpecular *= computeSpecularOcclusion(
            saturate(dot(geometryNormal, geometryViewDir)), finishSample.a, material.roughness);
        #endif
      `);
    }
  };
  material.customProgramCacheKey = () => ['northline-finish', alongGrain, Boolean(relief), map.name === 'brushed'].join('-');
  return material;
}

export function graphicTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// An architectural study for the framed reception print and studio pinboard.
export function architecturalPrint() {
  return graphicTexture(768, 512, (ctx) => {
    ctx.fillStyle = '#ede7d7';
    ctx.fillRect(0, 0, 768, 512);
    ctx.save();
    ctx.translate(108, 65);
    ctx.fillStyle = '#545e58';
    ctx.fillRect(0, 0, 216, 376);
    ctx.fillStyle = '#bd8f66';
    ctx.beginPath();
    ctx.arc(300, 158, 146, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#353e38';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 33; i++) {
      ctx.beginPath();
      ctx.moveTo(150 + i * 8, 382);
      ctx.lineTo(150 + i * 8, 245 - i * 3.1);
      ctx.lineTo(401 + i * 5, 104 - i * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  });
}

export function displayTexture() {
  return graphicTexture(768, 432, (ctx) => {
    ctx.fillStyle = '#263b40';
    ctx.fillRect(0, 0, 768, 432);
    ctx.strokeStyle = '#a8bcb3';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 53; i++) {
      const x = i * 13;
      ctx.beginPath();
      ctx.moveTo(x - 82, 432);
      ctx.bezierCurveTo(x + 160, 300 - i, x - 65, 170 + i, x + 110, 0);
      ctx.stroke();
    }
  });
}
