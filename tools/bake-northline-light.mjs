import * as THREE from '../js/vendor/three/three.module.min.js';
import { applyDaylight, loadDaylight, minimum, maximum, dimensions } from '../js/northline-daylight.js';
import { lightOffice, probePositions } from '../js/northline-lighting.js';

const [nx,ny,nz] = dimensions;
const probeCount = nx * ny * nz;
const indexOf = (x, y, z) => x + nx * (y + ny * z);
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

// Authoring only. Voxelise triangles once, then trace low-frequency light
// transport against real room openings, solid furniture and window reveals.
const voxelOrigin = [-12.2, -.8, -16.2];
const resolution = .20;
const voxelSize = [123, 32, 136];
const [vx, vy, vz] = voxelSize;

function reflectance(material) {
  const color = material.color?.clone() || new THREE.Color(.6, .6, .6);
  const image = material.map?.image;
  if (image && !material.map.isDataTexture && typeof document !== 'undefined' && (image.width || image.naturalWidth)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, 1, 1);
    const [r,g,b] = ctx.getImageData(0,0,1,1).data;
    color.multiply(new THREE.Color().setRGB(r/255, g/255, b/255, THREE.SRGBColorSpace));
  }
  color.multiplyScalar(1 - (material.metalness || 0));
  return color.toArray().map((channel) => clamp(channel, .035, .82));
}

function voxelise(scene) {
  const ids = new Uint16Array(vx * vy * vz);
  const colors = [[0,0,0]];
  const materialIds = new Map();
  const volume = new THREE.Box3(new THREE.Vector3(...voxelOrigin), new THREE.Vector3(
    ...voxelSize.map((v,k) => voxelOrigin[k] + resolution * v)));
  const matrix = new THREE.Matrix4(), world = new THREE.Matrix4();
  const bounds = new THREE.Box3(), triBounds = new THREE.Box3(), cell = new THREE.Box3();
  const size = new THREE.Vector3(), triangle = new THREE.Triangle();
  const axis = ['x','y','z'];
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.visible) return;
    const material = mesh.material;
    if (Array.isArray(material) || material.transparent || material.transmission) return;
    if (!materialIds.has(material)) {
      materialIds.set(material, colors.length);
      colors.push(reflectance(material));
    }
    const id = materialIds.get(material), geometry = mesh.geometry;
    geometry.computeBoundingBox();
    const indices = geometry.index?.array, positions = geometry.attributes.position;
    const count = indices?.length ?? positions.count;
    const vertices = Array.from({length: positions.count}, () => new THREE.Vector3());
    for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
      world.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(instance, matrix); world.multiply(matrix); }
      bounds.copy(geometry.boundingBox).applyMatrix4(world);
      if (!bounds.intersectsBox(volume)) continue;
      bounds.getSize(size);
      // Screws and wires below the sampling footprint would become opaque
      // 20 cm cubes; broad thin surfaces such as partitions still participate.
      if ([size.x,size.y,size.z].sort((a,b) => b-a)[1] < .105) continue;
      for (let i=0; i<positions.count; i++) vertices[i].fromBufferAttribute(positions,i).applyMatrix4(world);
      for (let i=0;i<count;i+=3) {
        triangle.a = vertices[indices ? indices[i] : i];
        triangle.b = vertices[indices ? indices[i+1] : i+1];
        triangle.c = vertices[indices ? indices[i+2] : i+2];
        triBounds.makeEmpty().expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
        if (!triBounds.intersectsBox(volume)) continue;
        const lo = axis.map((a,k) => clamp(Math.floor((triBounds.min[a] - voxelOrigin[k]) / resolution),0,voxelSize[k]-1));
        const hi = axis.map((a,k) => clamp(Math.floor((triBounds.max[a] - voxelOrigin[k]) / resolution),0,voxelSize[k]-1));
        for (let z=lo[2]; z<=hi[2]; z++) for (let y=lo[1]; y<=hi[1]; y++) for (let x=lo[0]; x<=hi[0]; x++) {
          const cellIndex = x + vx * (y + vy * z);
          if (ids[cellIndex] === id) continue;
          cell.min.set(voxelOrigin[0]+x*resolution,voxelOrigin[1]+y*resolution,voxelOrigin[2]+z*resolution);
          cell.max.copy(cell.min).addScalar(resolution);
          if (cell.intersectsTriangle(triangle)) ids[cellIndex] = id;
        }
      }
    }
  });
  return { ids, colors };
}

// Extend the nearest available radiance into solid voxels. Wall fragments
// interpolate valid air samples even when one probe lies behind the plaster.
function extendThroughSolids(field, valid) {
  const known = valid.slice(), queue = [];
  for (let i=0; i<probeCount; i++) if (known[i]) queue.push(i);
  for (let j=0; j<queue.length; j++) {
    const i = queue[j], x=i%nx, y=Math.floor(i/nx)%ny, z=Math.floor(i/(nx*ny));
    const neighbours = [x>0 && i-1,x<nx-1 && i+1,y>0 && i-nx,y<ny-1 && i+nx,z>0 && i-nx*ny,z<nz-1 && i+nx*ny];
    for (const n of neighbours) {
      if (n === false || known[n]) continue;
      field.copyWithin(n*4, i*4, i*4+4);
      known[n]=1;
      queue.push(n);
    }
  }
}

export function bakeDaylight(scene) {
  const { ids, colors } = voxelise(scene);
  const samples = 80;
  const directions = Array.from({ length: samples }, (_, i) => {
    const y=1-2*(i+.5)/samples, r=Math.sqrt(1-y*y), angle=i*Math.PI*(3-Math.sqrt(5));
    return [r*Math.cos(angle), y, r*Math.sin(angle)];
  });
  const direct = new Float32Array(probeCount*4), valid = new Uint8Array(probeCount);
  const neighbours = new Uint16Array(probeCount*samples), surfaces = new Uint16Array(neighbours.length);
  const stride = maximum.map((v,k) => (v-minimum[k])/(dimensions[k]-1));
  for (let z=0; z<nz; z++) for (let y=0; y<ny; y++) for (let x=0; x<nx; x++) {
    const i=indexOf(x,y,z), p=[x,y,z].map((v,k) => minimum[k]+v*stride[k]);
    const v=p.map((n,k) => (n-voxelOrigin[k])/resolution);
    const origin=v.map(Math.floor);
    if (ids[origin[0]+vx*(origin[1]+vy*origin[2])]) continue;
    valid[i]=1;
    for (let ray=0;ray<samples;ray++) {
      const d=directions[ray], cell=origin.slice(), step=d.map(Math.sign);
      const delta = d.map((n) => n === 0 ? Infinity : Math.abs(resolution/n));
      const crossing = d.map((n,k) => n === 0 ? Infinity : (n>0 ? cell[k]+1-v[k] : v[k]-cell[k])*delta[k]);
      let length=0, hit=0;
      while (cell[0]>=0 && cell[0]<vx && cell[1]>=0 && cell[1]<vy && cell[2]>=0 && cell[2]<vz) {
        hit=ids[cell[0]+vx*(cell[1]+vy*cell[2])];
        if (hit) break;
        const k = crossing[0]<crossing[1] ? (crossing[0]<crossing[2]?0:2) : (crossing[1]<crossing[2]?1:2);
        length=crossing[k]; crossing[k]+=delta[k]; cell[k]+=step[k];
      }
      if (!hit) {
        // Linear radiance of the diffuse overcast sky and lower city hemisphere.
        const exposure=d[1]>0 ? .68+.32*d[1] : .30;
        direct[i*4] += exposure * (d[1]>0 ? .88 : 1.03) / samples;
        direct[i*4+1] += exposure / samples;
        direct[i*4+2] += exposure * (d[1]>0 ? 1.13 : .85) / samples;
        direct[i*4+3] += 1/samples;
      } else {
        const airSide = Math.max(0, length - .24);
        const near=p.map((n,k) => clamp(Math.round((n + d[k]*airSide-minimum[k])/stride[k]),0,dimensions[k]-1));
        neighbours[i*samples+ray]=indexOf(...near); surfaces[i*samples+ray]=hit;
      }
    }
  }
  extendThroughSolids(direct,valid);
  const bounced = direct.slice();
  for (let i=0; i<probeCount; i++) {
    if (!valid[i]) continue;
    for (let ray=0; ray<samples; ray++) {
      const path=i*samples+ray, hit=surfaces[path];
      if (!hit) continue;
      const source=neighbours[path]*4, reflectance=colors[hit];
      for (let c=0; c<3; c++) bounced[i*4+c] += direct[source+c]*reflectance[c]/samples;
    }
  }
  extendThroughSolids(bounced,valid);
  return Uint8Array.from(bounced, (v) => Math.round(255*clamp(v,0,1)));
}

// Authoring pass. Each cubemap sees the finished room and its actual lamps.
// Export linear half floats; the browser prefilters them for surface roughness.
export async function bakeReflections(scene, surfaces) {
  const renderer = new THREE.WebGLRenderer();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const { sun } = lightOffice(scene, surfaces);
  const daylight = await loadDaylight();
  applyDaylight(scene, daylight);
  // Clear architectural glazing transmits the surroundings into the probes.
  // Excluding it also prevents feeding the glass its own reflection.
  scene.traverse((obj) => { if (obj.material?.userData.glazing) obj.visible = false; });
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const eye = new THREE.CubeCamera(.025, 115, cube);
  const sheet = new THREE.WebGLRenderTarget(256,128, {type: THREE.HalfFloatType, depthBuffer:false});
  const plane = new THREE.PlaneGeometry(2,2);
  const material = new THREE.ShaderMaterial({
    uniforms: { probe: {value: cube.texture} },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform samplerCube probe; varying vec2 vUv;
      void main() {
        float longitude=(vUv.x-.5)*6.2831853, latitude=(vUv.y-.5)*3.14159265;
        vec3 direction=vec3(cos(latitude)*cos(longitude), sin(latitude), cos(latitude)*sin(longitude));
        gl_FragColor=textureCube(probe,direction);
      }`
  });
  const conversion = new THREE.Scene();
  conversion.add(new THREE.Mesh(plane,material));
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const pixels = new Uint16Array(256*128*4*probePositions.length);
  try {
    for (const [i, position] of probePositions.entries()) {
      eye.position.set(...position);
      eye.update(renderer,scene);
      renderer.setRenderTarget(sheet);
      renderer.render(conversion,camera);
      renderer.readRenderTargetPixels(sheet,0,0,256,128,pixels.subarray(i*256*128*4,(i+1)*256*128*4));
      renderer.setRenderTarget(null);
    }
    return new Uint8Array(pixels.buffer);
  } finally {
    material.dispose(); plane.dispose(); sheet.dispose(); cube.dispose();
    daylight.dispose(); sun.shadow.dispose(); renderer.dispose();
  }
}
