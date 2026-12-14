import * as THREE from './vendor/three/three.module.min.js';

import { architecturalPrint, displayTexture, facadeGlazing, graphicTexture, interiorGlass, loadOfficeSurfaces, surfaceMaterial } from './northline-materials.js?v=2';
import { addArchitecture } from './northline-architecture.js';
import { createFurniture } from './northline-furniture.js';
import { addLuminaires } from './northline-luminaires.js';
import { applyDaylight, loadDaylight } from './northline-daylight.js';
import { lightOffice, loadReflections } from './northline-lighting.js';

let seed;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function standard(color, roughness, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function roomAt(x, y, z) {
  if (y < -.18 || y > 3.44 || z > 7.50) return -1;
  if (z > 1.23 || Math.abs(x) < 2.08) return 0;
  if (z > -6.15) return x < 0 ? 1 : 2;
  return x < 0 ? 3 : 4;
}

export function furnishedOffice(scene, surfaces) {
  seed = 1627;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const cushion = new THREE.BoxGeometry(1, 1, 1, 6, 6, 6);
  const point = new THREE.Vector3();
  const center = new THREE.Vector3();
  const coordinates = cushion.attributes.position;
  const normals = cushion.attributes.normal;
  for (let i = 0; i < coordinates.count; i++) {
    point.fromBufferAttribute(coordinates, i);
    center.copy(point).clampScalar(-0.38, 0.38);
    point.sub(center).normalize();
    normals.setXYZ(i, point.x, point.y, point.z);
    point.multiplyScalar(0.12).add(center);
    coordinates.setXYZ(i, point.x, point.y, point.z);
  }
  const materials = {
    walnut: surfaceMaterial(surfaces.oak, 0xb99b87, .53, [1.45, .82], true),
    oak: surfaceMaterial(surfaces.oak, 0xf2e8d9, .54, [1.45, .82], true),
    floor: surfaceMaterial(surfaces.oak, 0xe0cbb6, .52, [2.1, .83], true),
    stone: surfaceMaterial(surfaces.travertine, 0xf3ebdd, .57, [1.85, 1.3]),
    concrete: surfaceMaterial(surfaces.concrete, 0xe5e4df, .83, [1.28, 1.28]),
    plaster: surfaceMaterial(surfaces.concrete, 0xfff8ee, .91, [2.8, 2.8]),
    fabric: surfaceMaterial(surfaces.wool, 0xebdfc8, .96, [.17, .17]),
    moss: surfaceMaterial(surfaces.wool, 0x829087, .97, [.17, .17]),
    carpet: surfaceMaterial(surfaces.wool, 0x918a79, .99, [.23, .23]),
    steel: surfaceMaterial(surfaces.brushed, 0x838986, .32, [.34,.34], true, .96),
    bronze: surfaceMaterial(surfaces.brushed, 0xb68b5e, .36, [.34,.34], true, .94),
    leather: surfaceMaterial(surfaces.leather, 0x845c47, .47, [.19,.19]),
    dark: standard(0x2c302d, .69),
    paper: standard(0xe8e2d5, .86),
    ivory: standard(0xe6ddc8, .83),
    tan: standard(0xbd926a, .78),
    leaf: standard(0x65734f, .62),
    leafLight: standard(0x819165, .66),
    stem: standard(0x78684c, .83),
    planter: surfaceMaterial(surfaces.concrete, 0xd1bcaa, .78, [.58, .58]),
    spandrel: standard(0x5b6868, .31, .55),
    facadeGlass: facadeGlazing(surfaces),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffe4bd, toneMapped: false }),
    screen: new THREE.MeshStandardMaterial({
      color: 0x132026, roughness: .27, emissive: 0xd8e4e3,
      emissiveMap: displayTexture(), emissiveIntensity: .82
    }),
    artwork: new THREE.MeshStandardMaterial({ map: architecturalPrint(), roughness: .91 }),
    acoustic: surfaceMaterial(graphicTexture(128, 128, (ctx) => {
      ctx.fillStyle = '#eeebe3';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#a9a79d';
      for (let y = 4; y < 128; y += 8) {
        for (let x = 4; x < 128; x += 8) {
          ctx.beginPath();
          ctx.arc(x, y, 1.08, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }), 0xf7f6f1, .97, [.21,.21]),
    glass: interiorGlass()
  };
  materials.acoustic.map.wrapS = materials.acoustic.map.wrapT = THREE.RepeatWrapping;
  const batches = new Map();
  const cylinders = new Map();
  const pose = new THREE.Object3D();
  const softMaterials = new Set(['fabric', 'moss', 'leather', 'tan']);
  function instance(material, shape, matrix) {
    if (!batches.has(material)) batches.set(material, new Map());
    const meshes = batches.get(material);
    if (!meshes.has(shape)) meshes.set(shape, []);
    meshes.get(shape).push(matrix.clone());
  }
  function place(material, shape, x, y, z, width, height, depth, yaw = 0, pitch = 0, roll = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(pitch, yaw, roll, 'YXZ');
    pose.scale.set(width, height, depth);
    pose.updateMatrix();
    if (material === 'glass') {
      const pane = new THREE.Mesh(shape, materials.glass);
      pane.applyMatrix4(pose.matrix);
      pane.userData.room = roomAt(x,y,z);
      scene.add(pane);
    } else {
      instance(material, shape, pose.matrix);
    }
  }
  function box(material, x, y, z, width, height, depth, yaw = 0, pitch = 0, roll = 0) {
    place(material, softMaterials.has(material) ? cushion : unit, x, y, z, width, height, depth, yaw, pitch, roll);
  }
  function tube(topRatio) {
    const key = Math.round(topRatio * 100);
    if (!cylinders.has(key)) cylinders.set(key, new THREE.CylinderGeometry(key / 100, 1, 1, 32));
    return cylinders.get(key);
  }
  function cylinder(material, x, y, z, radius, height, top = radius) {
    place(material, tube(top / radius), x, y, z, radius, height, radius);
  }
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function rod(material, x1, y1, z1, x2, y2, z2, radius, ratio = 1) {
    start.set(x1, y1, z1);
    end.set(x2, y2, z2).sub(start);
    pose.position.copy(start).addScaledVector(end, .5);
    pose.scale.set(radius, end.length(), radius);
    pose.quaternion.setFromUnitVectors(up, end.normalize());
    pose.updateMatrix();
    instance(material, tube(ratio), pose.matrix);
  }
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0,  .28,.09,-.34, .28,.16,0, .28,.09,.34,
    .67,.08,-.42, .67,.18,0, .67,.08,.42, 1,-.10,0
  ], 3));
  blade.setIndex([0,1,2,0,2,3, 1,4,2,4,5,2, 2,5,3,5,6,3, 4,7,5,5,7,6]);
  blade.computeVertexNormals();
  materials.leaf.side = materials.leafLight.side = THREE.DoubleSide;
  function grass(x, y, z) {
    for (let i = 0; i < 16; i++) {
      const angle = i * 2.4;
      const length = .22 + random() * .24;
      place(i % 3 ? 'leaf' : 'leafLight', blade, x + .08 * Math.cos(angle), y,
        z + .08 * Math.sin(angle), length, length, .025, angle, 0, .72 + random() * .66);
    }
  }

  // Soft contact occlusion stays underneath the furniture even when the sun
  // is behind a partition. All footprints share one texture and draw call.
  const footprint = new THREE.PlaneGeometry(1, 1);
  materials.contact = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    map: graphicTexture(128, 128, (ctx) => {
      const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      fade.addColorStop(0, 'rgba(36,29,24,.57)');
      fade.addColorStop(.50, 'rgba(36,29,24,.37)');
      fade.addColorStop(.82, 'rgba(36,29,24,.10)');
      fade.addColorStop(1, 'rgba(36,29,24,0)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 128, 128);
    })
  });
  function contact(x, z, width, depth, y = .046) {
    place('contact', footprint, x, y, z, width, depth, 1, 0, -Math.PI / 2);
  }

  // A continuous corridor connects both wings to the glazed reception.
  box('floor', 0, -.16, -3.8, 22.5, .32, 22.2);
  box('concrete', 0, -.20, 8.56, 22.55, .38, 3.0);
  // Leave an actual opening through the structure above the return stair.
  function slabAroundStair(material, y, h, width, rear, front, openingWidth, openingFront) {
    const wing = (width - openingWidth) / 2;
    for (const side of [-1, 1]) {
      box(material, side * (wing + openingWidth) / 2, y, (rear + front) / 2, wing, h, front - rear);
    }
    box(material, 0, y, (front + openingFront) / 2, openingWidth, h, front - openingFront);
  }
  slabAroundStair('concrete', 3.55, .27, 22.65, -15.10, 7.5, 3.0, -10.84);
  box('stone', 0, .007, 4.3, 4.00, .016, 5.7);
  box('stone', 0, .009, -6.73, 3.75, .018, 15.9);
  for (const x of [-1.89, 1.89]) box('bronze', x, .022, -3.6, .035, .022, 21.4);
  for (let z = -14.72; z < 7.10; z += 1.26) {
    box('concrete', 0, .021, z, 3.75, .004, .010);
  }
  // Individual floorboards catch the light at their joints.
  for (const side of [-1, 1]) {
    for (let x = 2.07; x < 11.08; x += .22) {
      const stagger = random() * 2.1;
      for (let z = -14.9 - stagger; z < 7.17; z += 2.1) {
        const lo = Math.max(-14.9, z), hi = Math.min(7.17, z + 2.1);
        if (hi - lo > .01) box('floor', x * side, .001, (lo + hi) / 2, .216, .008, hi - lo - .006);
      }
    }
  }

  function frontage(z, ranges) {
    for (const [left, right] of ranges) {
      const mid = (left + right) / 2;
      box('glass', mid, 1.68, z, right - left - .06, 3.22, .023);
      box('steel', left, 1.70, z, .079, 3.4, .125);
      for (const jamb of [left + .041, right - .041]) {
        box('dark', jamb, 1.69, z, .009, 3.23, .037);
      }
      for (const edge of [.101,3.25]) box('dark', mid, edge, z, right - left - .083, .014, .037);
      // Two weep slots drain the lower pressure cap to the outside.
      for (const dx of [-.32,.32]) box('dark', mid + dx, .053, z + Math.sign(z) * .074, .033, .007, .004);
    }
    box('steel', 11.08, 1.70, z, .10, 3.4, .125);
    for (const y of [.05, 3.32]) box('steel', 0, y, z, 22.24, .12, .14);
  }
  frontage(7.18, [[-11.08,-8.28],[-8.28,-5.48],[-5.48,-2.66],[-2.66,-1.03],[1.13,2.66],[2.66,5.48],[5.48,8.28],[8.28,11.08]]);
  box('steel', -1.03, 1.68, 7.18, .10, 3.31, .17);
  box('steel', .05, 2.19, 7.18, 2.16, .10, .15);
  box('glass', .05, 2.775, 7.18, 2.10, 1.07, .024);
  // A recessed curtain wall sits behind a grid of stone piers. Every bay
  // has its own insulating glass, pressure caps, sill and recessed spandrel.
  for (const level of [-5, -4, -3, -2, -1, 1, 2]) {
    const base = level * 3.70;
    if (level === 1) slabAroundStair('spandrel', base + 1.82, 3.67, 22.30, -14.815, 6.755, 3.08, -9.10);
    else box('spandrel', 0, base + 1.82, -4.03, 22.30, 3.67, 21.57);
    box('stone', 0, base + .17, 7.10, 22.54, .38, .81);
    box('bronze', 0, base + .405, 7.03, 22.40, .057, .60);
    for (let bay = 0; bay < 8; bay++) {
      const x = (bay - 3.5) * 2.8;
      box('facadeGlass', x, base + 1.92, 6.85, 2.69, 2.96, .09);
      box('steel', x, base + 2.40, 6.935, 2.70, .044, .067);
      box('bronze', x, base + 1.96, 6.938, .044, 2.98, .088);
      box('stone', x - 1.37, base + 1.91, 7.01, .145, 3.57, .65);
      box('bronze', x, base + .50, 7.01, 2.68, .044, .37);
    }
    box('stone', 11.12, base + 1.91, 7.01, .145, 3.57, .65);
    for (const side of [-1, 1]) {
      box('stone', side * 11.18, base + .17, -4.08, .45, .38, 22.60);
      for (let bay = 0; bay < 8; bay++) {
        const z = 5.52 - bay * 2.78;
        box('facadeGlass', side * 11.19, base + 1.92, z, 2.66, 2.96, .05, side * Math.PI / 2);
        box('bronze', side * 11.23, base + 1.91, z, .07, 3.0, .044);
        box('steel', side * 11.23, base + 2.40, z, .07, .044, 2.69);
        box('stone', side * 11.24, base + 1.91, z + 1.35, .36, 3.55, .14);
      }
    }
  }
  box('stone', 0, 11.08, -4.04, 22.88, .26, 22.70);
  box('bronze', 0, 11.23, -4.04, 22.96, .049, 22.78);
  box('stone', 0, 3.55, 7.60, 22.74, .30, 2.67);
  box('bronze', 0, 3.40, 8.85, 22.71, .055, .12);
  for (let x = -11.20; x < 11.25; x += .16) box('oak', x, 3.37, 7.99, .138, .049, 1.65);
  for (const x of [-10.96, -5.54, 5.54, 10.96]) {
    box('stone', x, 1.66, 7.51, .28, 3.35, .59);
    box('bronze', x, .088, 7.51, .293, .165, .607);
  }
  for (let x = -11.15; x < 11.21; x += 1.18) {
    for (const z of [7.85, 9.22]) box('stone', x + .57, .016, z, 1.165, .028, 1.357);
  }
  box('stone', 0, -.23, 10.02, 22.72, .37, .18);
  box('bronze', 0, -.06, 10.08, 22.74, .028, .071);
  box('bronze', 0, .088, 9.96, 22.51, .14, .075);
  for (let i = 0; i < 14; i++) {
    const x = (i - 6.5) * 1.60;
    box('glass', x, .588, 9.96, 1.586, 1.018, .026);
    box('steel', x, 1.104, 9.96, 1.591, .027, .041);
  }
  for (const side of [-1, 1]) {
    // The planted terraces have a clear central approach and a metal coping.
    box('stone', side * 8.01, .26, 9.50, 5.62, .50, .74);
    box('dark', side * 8.01, .517, 9.50, 5.38, .024, .54);
    for (let i = 0; i < 15; i++) grass(side * (5.55 + i * .35), .53, 9.50);
    box('bronze', side * 8.01, .523, 9.86, 5.65, .033, .056);
  }
  frontage(-14.82, [[-11.08,-8.3],[-8.3,-5.5],[-5.5,-2.7],[-2.7,0],[0,2.7],[2.7,5.5],[5.5,8.3],[8.3,11.08]]);

  for (const x of [-11.06, 11.06]) {
    for (let i = 0; i <= 8; i++) {
      const z = 7.13 - i * 2.74;
      box('steel', x, 1.68, z, .13, 3.4, .077);
      if (i < 8) box('glass', x, 1.66, z - 1.37, .023, 3.24, 2.68);
    }
    for (const y of [.05, 3.34]) box('steel', x, y, -3.82, .14, .11, 22.01);
    const inside = x - Math.sign(x) * .115;
    for (let i = 0; i < 8; i++) {
      const z = 5.76 - i * 2.74;
      box('bronze', inside, 3.15, z, .11, .096, 2.67);
      const drop = [.13, .56, .24, .76][i % 4];
      place('fabric', unit, inside, 3.11 - drop / 2, z, .012, drop, 2.61);
      box('bronze', inside, 3.106 - drop, z, .025, .023, 2.62);
    }
  }

  // The wall segments leave actual door openings at each camera crossing.
  for (const side of [-1, 1]) {
    const x = 2.08 * side;
    for (const [front, back] of [[1.24, -1.67], [-4.13, -9.04], [-11.57, -14.8]]) {
      box('walnut', x, 1.68, (front + back) / 2, .15, 3.38, front - back);
      box('steel', x, 1.66, front, .19, 3.33, .074);
      box('steel', x, 1.66, back, .19, 3.33, .074);
    }
    for (const [front, back] of [[-1.67, -4.13], [-9.04, -11.57]]) {
      box('glass', x, 2.79, (front + back) / 2, .018, 1.11, front - back - .06);
      box('steel', x, 2.184, (front + back) / 2, .14, .088, front - back);
      // A fixed sidelight and a 1.16 m door leaf occupy the full framed bay.
      box('glass', x, 1.07, front - .31, .012, 2.10, .58);
      box('bronze', x, 1.07, front - .615, .071, 2.14, .032);
      box('glass', x, 1.07, back + .31, .012, 2.10, .58);
      box('bronze', x, 1.07, back + .615, .071, 2.14, .032);
    }
    for (const z of [1.24, -6.15]) {
      const spans = side === 1 && z === 1.24 ? [[2.135,2.57],[5.08,10.965]] : [[2.135,10.965]];
      for (const [from,to] of spans) {
        const middle = side * (from + to) / 2;
        box('plaster', middle, 1.67, z, to - from, 3.34, .15);
        for (const face of [-1, 1]) {
          box('oak', middle, .067, z + face * .084, to - from, .125, .035);
          box('bronze', middle, 3.29, z + face * .087, to - from, .028, .04);
        }
      }
    }
    for (let z = 1.10; z < 6.65; z += .15) {
      box('oak', side * 7.96, 1.68, z, .048, 3.27, .075);
    }
    box('bronze', side * 1.82, 3.37, -7.00, .062, .05, 15.50);
    box('lamp', side * 1.82, 3.33, -7.00, .036, .019, 15.25);
    for (let z = -14.40; z < 6.9; z += 1.45) {
      box('acoustic', side * 6.54, 3.383, z, 8.77, .064, 1.435);
    }
    for (const z of [-10.45, -2.9]) {
      // Narrow ceiling diffusers and open door leaves give each threshold depth.
      box('steel', side * 7.1, 3.345, z - 1.31, 2.74, .033, .16);
      for (const offset of [-.05, 0, .05]) box('bronze', side * 7.1, 3.32, z - 1.31 + offset, 2.64, .019, .012);
      const hingeZ = z < -6 ? -10.955 : -3.515;
      box('glass', side * 2.67, 1.07, hingeZ, 1.16, 2.11, .014);
      box('bronze', side * 3.25, 1.07, hingeZ, .028, 2.13, .028);
      box('bronze', side * 3.09, 1.04, hingeZ + .045, .18, .026, .032);
    }
  }

  const { desk, chair, sofa, plant, receptionDesk } = createFurniture({ place, box, cylinder, rod, contact, random, materials });
  addArchitecture({ box, place, rod, cylinder, materials });
  addLuminaires({ place, box, cylinder, rod, materials });
  const shade = new THREE.LatheGeometry([
    [.04, .83], [.28, .83], [.53,.70], [.80,.42], [.96,.12], [1, .01], [1,-.035], [.94,-.05]
  ].map(([x,y]) => new THREE.Vector2(x,y)), 40);
  function monitor(x, z, facing = 1) {
    box('steel', x, .763, z - .075 * facing, .247, .024, .19);
    rod('steel', x, .775, z - .125 * facing, x, 1.114, z - .084 * facing, .020);
    box('dark', x, 1.117, z - .064 * facing, .106, .085, .064);
    box('steel', x, 1.174, z - .029 * facing, .616, .354, .030);
    box('dark', x, 1.174, z - .010 * facing, .613, .350, .011);
    box('screen', x, 1.177, z, .599, .333, .006);
  }

  // Reception: a travertine desk, timber fins and a low waiting bench.
  receptionDesk(4.94, 3.28);
  box('walnut', 8.03, 1.61, 4.00, .11, 3.20, 5.60);
  box('bronze', 7.90, 1.85, 4.22, .084, 1.30, 1.93);
  box('artwork', 7.849, 1.85, 4.22, .014, 1.245, 1.873);
  box('leather', 4.18, 1.151, 3.34, .46, .018, .29, -.14);
  box('paper', 4.17, 1.163, 3.34, .411, .010, .256, -.14);
  rod('bronze', 4.26, 1.173, 3.28, 4.29, 1.173, 3.45, .006);
  cylinder('stone', 5.96, 1.256, 3.12, .088, .236, .063);
  for (let n = 0; n < 3; n++) {
    const tx = 5.78 + n * .19, tz = 3.08 + n * .044;
    rod('stem', 5.96, 1.36, 3.12, tx, 1.66 + n * .039, tz, .005);
    place('leaf', blade, tx, 1.61 + n * .039, tz, .12, .11, .064, n * 1.7, 0, .69);
  }
  sofa(-5.27, 3.01, 3.06, 'moss');
  box('carpet', -5.24, .024, 2.55, 5.33, .041, 2.48);
  cylinder('walnut', -5.20, .38, 1.92, .56, .08);
  cylinder('bronze', -5.20, .18, 1.92, .22, .32);
  plant(-7.3, 3.63);
  plant(7.45, 4.89, 'palm');

  // Executive office: a window desk, a bookcase and leather seating.
  box('carpet', -6.45, .023, -2.97, 5.45, .034, 3.75);
  desk(-7.32, -2.98, 2.95, 1.15);
  chair(-7.32, -4.08, 'leather', -1, 'task');
  chair(-6.48, -1.94, 'tan', 1, 'guest');
  box('paper', -7.98, .763, -2.88, .48, .021, .35, .18);
  cylinder('bronze', -6.48, .805, -3.11, .087, .096);
  box('leather', -7.32, .766, -3.02, .94, .019, .55);
  box('steel', -7.32, .786, -3.06, .49, .021, .32);
  box('steel', -7.32, .947, -2.888, .49, .307, .018, 0, .13);
  rod('bronze', -8.46, .767, -3.22, -8.46, 1.145, -3.22, .014);
  cylinder('bronze', -8.46, .765, -3.22, .128, .028);
  rod('bronze', -8.46, 1.145, -3.22, -8.26, 1.265, -3.22, .011);
  place('bronze', shade, -8.25, 1.190, -3.22, .119, .118, .119);
  box('walnut', -7.35, 1.31, -.50, 4.15, 2.55, .40);
  for (const y of [.40,.84,1.28,1.72,2.16]) {
    box('oak', -7.35, y, -.75, 4.16, .062, .44);
    let x = -9.22;
    while (x < -5.62) {
      const w = .018 + random() * .046;
      const h = .18 + random() * .15;
      const cover = ['ivory','moss','leather','tan','dark'][Math.floor(random() * 5)];
      place(cover, unit, x + w / 2, y + .032 + h / 2, -.835, w, h, .193);
      box('paper', x + w / 2, y + h * .78, -.934, w * .68, .009, .004);
      x += w + .004 + (random() < .08 ? .12 + random() * .23 : 0);
    }
  }
  plant(-10.34, -4.60);

  // Meeting room: long conference table, eight upholstered chairs and pendant lights.
  box('carpet', 6.92, .020, -2.90, 6.22, .038, 4.54);
  desk(7.12, -3.04, 4.12, 1.54);
  for (const x of [5.66, 6.62, 7.61, 8.60]) {
    chair(x, -4.09, 'leather', -1);
    chair(x, -2.00, 'leather', 1);
  }
  box('paper', 6.37, .760, -2.77, .38, .019, .28, .21);
  box('dark', 7.15, .763, -3.04, .62, .025, .15);
  for (const [x,z] of [[5.68,-2.64],[7.77,-3.51],[8.59,-2.58]]) {
    cylinder('ivory', x, .801, z, .041, .096, .048);
    cylinder('leather', x, .850, z, .039, .003);
    box('moss', x + .24, .763, z + .01, .23, .023, .31, .07);
    box('paper', x + .24, .778, z + .01, .214, .008, .29, .07);
  }
  box('steel', 8.64, 2.03, -6.01, 2.21, 1.14, .092);
  box('screen', 8.64, 2.03, -5.95, 2.11, 1.04, .017);
  plant(10.35, -4.78);

  // Creative studio: workbench, individual displays and a sample board.
  box('carpet', -6.96, .02, -10.78, 6.00, .035, 4.88);
  desk(-6.70, -10.57, 5.75, 1.43, 'oak');
  for (const x of [-8.73,-6.70,-4.67]) {
    monitor(x, -10.73);
    chair(x, -9.60, 'moss');
    box('dark', x, .761, -10.24, .48, .014, .15);
    for (let row = 0; row < 4; row++) {
      for (let key = 0; key < 13; key++) box('steel', x - .206 + key * .033,
        .771, -10.289 + row * .032, .026, .007, .025);
    }
    box('leather', x + .37, .763, -10.25, .17, .007, .21);
    box('ivory', x + .37, .784, -10.25, .058, .038, .093);
  }
  box('walnut', -7.51, 1.95, -13.77, 5.75, 1.52, .11);
  for (const x of [-9.82, -5.20]) {
    box('steel', x, .684, -13.81, .054, 1.18, .054);
    box('steel', x, .102, -13.81, .067, .041, .58);
    for (const z of [-14.03, -13.59]) box('dark', x, .057, z, .078, .079, .057);
  }
  for (let i = 0; i < 7; i++) {
    const x = -9.83 + i * .68;
    box(['artwork','ivory','screen','tan'][i % 4], x, 1.94 + (i % 3) * .10, -13.693, .48, .69, .024, 0, 0, i % 2 ? -.033 : .041);
    box('bronze', x, 2.237 + (i % 3) * .10, -13.667, .018, .018, .01);
  }
  plant(-3.65, -12.80);

  // Visitor office: conversation seating, textured panels and a stone table.
  box('carpet', 6.86, .022, -10.95, 5.92, .036, 5.12);
  sofa(7.13, -9.52, 3.28, 'fabric');
  sofa(7.37, -12.55, 2.65, 'moss', -1);
  cylinder('stone', 7.24, .43, -11.00, .76, .075);
  cylinder('bronze', 7.24, .215, -11.00, .21, .38);
  box('ivory', 7.13, .477, -11.07, .47, .027, .30, -.14);
  box('walnut', 8.96, 1.90, -6.27, 2.70, 1.29, .084);
  box('artwork', 8.96, 1.90, -6.322, 2.61, 1.20, .017);
  cylinder('ivory', 7.52, .57, -11.22, .082, .20, .061);
  cylinder('bronze', 7.52, .673, -11.22, .050, .005);
  plant(9.95, -11.89, 'palm');

  // The guide sits in the sill. Both 12 mm laminated leaves slide behind
  // fixed sidelights; their travel is determined by camera position.
  box('steel', .05, 2.238, 7.08, 4.46, .156, .178);
  box('dark', .05, 2.264, 7.184, .148, .048, .047);
  box('steel', .05, .027, 7.09, 4.32, .013, .057);
  const doorLeaves = [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    leaf.position.set(.05 + side * .532, 0, 7.09);
    const component = (material, x, y, z, w, h, d) => {
      const part = new THREE.Mesh(unit, material);
      part.scale.set(w, h, d);
      part.position.set(x, y, z);
      part.userData.room = 0;
      leaf.add(part);
    };
    component(materials.glass, 0, 1.082, 0, 1.058, 2.085, .012);
    component(materials.steel, side * .514, 1.088, 0, .027, 2.108, .035);
    component(materials.bronze, 0, .070, 0, 1.065, .066, .039);
    component(materials.bronze, 0, 2.102, 0, 1.065, .056, .038);
    scene.add(leaf);
    return leaf;
  });

  for (const [material, shapes] of batches) {
    for (const [shape, matrices] of shapes) {
      // Room-sized batches let the frustum cull whole furniture sets and
      // ensure that brushed metal reflects the room where it is installed.
      const zones = new Map();
      for (const matrix of matrices) {
        const p = matrix.elements;
        const zone = roomAt(p[12],p[13],p[14]);
        if (!zones.has(zone)) zones.set(zone, []);
        zones.get(zone).push(matrix);
      }
      for (const [zone, transforms] of zones) {
        const mesh = new THREE.InstancedMesh(shape, materials[material], transforms.length);
        mesh.name = material;
        mesh.userData.room = zone;
        transforms.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        mesh.castShadow = !['floor', 'lamp', 'screen', 'contact'].includes(material);
        mesh.receiveShadow = !['lamp','screen','contact'].includes(material);
        if (material === 'contact') mesh.renderOrder = 1;
        scene.add(mesh);
      }
    }
  }
  return { doorLeaves, materials };
}

const view = (x, y, z, towardX, towardY, towardZ) => [[x, y, z], [towardX, towardY, towardZ]];
const reception = view(-.62, 1.64, 5.10, 4.85, 1.39, 2.81);
const executive = view(-3.89, 1.64, -1.95, -7.65, 1.14, -3.27);
const meeting = view(4.10, 1.65, -1.22, 7.64, 1.17, -3.38);
const creative = view(-3.46, 1.64, -8.65, -7.50, 1.16, -10.87);
const visitors = view(3.74, 1.63, -9.43, 7.78, 1.17, -11.18);

const passages = [
  [
    view(-2.15, 1.67, 9.39, .76, 1.49, 5.26),
    view(-.95, 1.67, 8.82, .73, 1.49, 4.71),
    view(-.12, 1.66, 7.70, .95, 1.47, 4.24),
    view(.04, 1.65, 6.56, 2.02, 1.45, 3.88),
    reception
  ],
  [
    reception,
    view(-.03, 1.69, 1.61, .02, 1.43, -2.91),
    view(-.21, 1.68, -2.73, -3.15, 1.44, -3.35),
    view(-2.53, 1.66, -2.84, -6.25, 1.40, -3.27),
    executive
  ],
  [
    executive,
    view(-2.91, 1.67, -2.83, -3.92, 1.53, -4.65),
    view(-.69, 1.68, -2.93, 2.51, 1.49, -4.53),
    view(1.5, 1.68, -2.94, 5.37, 1.38, -3.18),
    meeting
  ],
  [
    meeting,
    view(2.75, 1.68, -2.82, .92, 1.52, -4.04),
    view(.13, 1.67, -3.40, .05, 1.48, -7.40),
    view(.00, 1.67, -7.30, -.83, 1.49, -10.99),
    view(-.62, 1.68, -10.14, -4.90, 1.45, -10.63),
    view(-2.57, 1.68, -10.22, -6.65, 1.38, -10.71),
    creative
  ],
  [
    creative,
    view(-2.85, 1.68, -10.20, -3.61, 1.53, -12.91),
    view(-.48, 1.68, -10.25, 2.64, 1.43, -12.47),
    view(1.54, 1.67, -10.26, 5.48, 1.43, -11.28),
    visitors
  ]
].map((poses) => {
  const points = poses.map(([position]) => new THREE.Vector3(...position));
  // Unwrap the heading before interpolating it so that crossing north never
  // takes the long way around. Pitch stays independent of roll.
  let previousYaw;
  const angles = poses.map(([, target], i) => {
    const look = new THREE.Vector3(...target).sub(points[i]).normalize();
    let yaw = Math.atan2(-look.x, -look.z);
    if (previousYaw !== undefined) yaw += Math.round((previousYaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;
    previousYaw = yaw;
    return new THREE.Vector3(yaw, Math.asin(look.y), 0);
  });
  return {
    path: new THREE.CatmullRomCurve3(points),
    aim: new THREE.CatmullRomCurve3(angles, false, 'catmullrom', .38)
  };
});

export async function createOfficeRenderer(canvas) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: false });
  const loaded = await Promise.allSettled([
    loadOfficeSurfaces(renderer.capabilities.getMaxAnisotropy()), loadDaylight(),
    typeof DecompressionStream === 'function' ? loadReflections() : []
  ]);
  const failure = loaded.find((item) => item.status === 'rejected');
  if (failure) {
    for (const item of loaded) {
      if (item.status !== 'fulfilled') continue;
      if (item.value.isTexture) item.value.dispose();
      else Object.values(item.value).forEach((texture) => texture.dispose());
    }
    renderer.dispose();
    throw failure.reason;
  }
  const [surfaces,daylight,reflections] = loaded.map((item) => item.value);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  const { doorLeaves, materials } = furnishedOffice(scene, surfaces);
  const { sun, follow } = lightOffice(scene, surfaces, true);
  const localFinishes = new Map();
  scene.traverse((mesh) => {
    const base = mesh.material, zone = mesh.userData.room;
    if (!reflections[zone] || !base?.isMeshStandardMaterial ||
        !(base.metalness > .5 || base.userData.glazing || base.clearcoat)) return;
    const key = base.uuid + '/' + zone;
    if (!localFinishes.has(key)) {
      const local = base.clone();
      local.onBeforeCompile = base.onBeforeCompile;
      local.customProgramCacheKey = base.customProgramCacheKey;
      local.envMap = reflections[zone];
      local.envMapIntensity = 1;
      localFinishes.set(key, local);
    }
    mesh.material = localFinishes.get(key);
  });
  applyDaylight(scene, daylight);

  const camera = new THREE.PerspectiveCamera(56, 1, 0.065, 270);
  const lensAngles = new THREE.Vector3();
  let lastWidth;
  let lastHeight;
  let lastLeg;
  let lastProgress;

  return {
    async prepare(width, height) {
      passages[0].path.getPoint(0, camera.position);
      passages[0].aim.getPoint(0, lensAngles);
      camera.rotation.set(lensAngles.y, lensAngles.x, 0, 'YXZ');
      camera.updateMatrixWorld();
      await renderer.compileAsync(scene, camera);
      this.draw(0, 0, width, height);
      // Populate the room-specific vertex buffers and filtered reflections
      // behind the entrance still. Scissoring keeps this pass inexpensive.
      renderer.setScissor(0,0,1,1);
      renderer.setScissorTest(true);
      try {
        for (let room = 0; room < passages.length; room++) this.draw(room,1,width,height);
      } finally {
        renderer.setScissorTest(false);
      }
      this.draw(0,0,width,height);
    },
    draw(leg, progress, width, height) {
      if (!width || !height) return;
      const resized = width !== lastWidth || height !== lastHeight;
      const poseChanged = leg !== lastLeg || progress !== lastProgress;
      if (!resized && !poseChanged) return;
      if (resized) {
        lastWidth = width;
        lastHeight = height;
        camera.aspect = width / height;
        camera.fov = camera.aspect < 0.9 ? 68 : 56;
        camera.updateProjectionMatrix();
        // Keep one multisampled framebuffer throughout the tour. Resizing it
        // at each doorway stalls the compositor on integrated graphics.
        const budget = width < 700 ? 510000 : 850000;
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.35, Math.sqrt(budget / (width * height))));
        renderer.setSize(width, height, false);
      }
      lastLeg = leg;
      lastProgress = progress;
      const { path, aim } = passages[leg];
      const t = path.getUtoTmapping(progress);
      path.getPoint(t, camera.position);
      aim.getPoint(t, lensAngles);
      camera.rotation.set(lensAngles.y, lensAngles.x, 0, 'YXZ');
      follow(camera.position);
      const open = THREE.MathUtils.smoothstep(9.36 - camera.position.z, 0, 1.34);
      doorLeaves[0].position.x = .05 - .532 - 1.075 * open;
      doorLeaves[1].position.x = .05 + .532 + 1.075 * open;
      renderer.render(scene, camera);
    },
    dispose() {
      const resources = new Set([...Object.values(surfaces), ...Object.values(materials), ...reflections, daylight]);
      scene.traverse((object) => {
        if (object.isInstancedMesh) resources.add(object);
        if (object.geometry) resources.add(object.geometry);
        if (object.material) {
          resources.add(object.material);
          for (const value of Object.values(object.material)) if (value?.isTexture) resources.add(value);
        }
      });
      resources.forEach((resource) => resource.dispose());
      sun.shadow.dispose();
      renderer.dispose();
    }
  };
}
