import * as THREE from './vendor/three/three.module.min.js';

const revolution = Math.PI * 2;

// Rotational shades share the same profile but the seam, pleats and two
// perimeter wires are visible in silhouette, including when viewed from below.
function shadeSurface(profile, folds, depth, soft) {
  const sectors = folds * (soft ? 4 : 2);
  const positions = [], uvs = [], indices = [];
  for (let level = 0; level < profile.length; level++) {
    const [y, radius] = profile[level];
    for (let i = 0; i <= sectors; i++) {
      const u = i / sectors, angle = u * revolution;
      const pleat = .5 + .5 * Math.cos(angle * folds);
      const r = radius * (1 - depth * pleat);
      positions.push(r * Math.cos(angle), y, r * Math.sin(angle));
      uvs.push(u * 9, (y - profile[0][0]) * 7);
      if (level < profile.length - 1 && i < sectors) {
        const a = level * (sectors + 1) + i, b = a + sectors + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function roundedPerimeter(length, depth, radius) {
  const points = [];
  for (let corner = 0; corner < 4; corner++) {
    const start = corner * Math.PI / 2;
    const cx = (length / 2 - radius) * (corner === 0 || corner === 3 ? 1 : -1);
    const cz = (depth / 2 - radius) * (corner < 2 ? 1 : -1);
    for (let i = 0; i <= 8; i++) {
      const angle = start + i * Math.PI / 16;
      points.push(new THREE.Vector2(cx + radius * Math.cos(angle), cz + radius * Math.sin(angle)));
    }
  }
  return points;
}

function ringFrame(length, depth, radius, section, height) {
  const shape = new THREE.Shape(roundedPerimeter(length, depth, radius));
  shape.closePath();
  const hole = new THREE.Path(roundedPerimeter(length - 2 * section, depth - 2 * section,
    radius - section).reverse());
  hole.closePath();
  shape.holes.push(hole);
  const profile = new THREE.ExtrudeGeometry(shape, {
    depth: height, bevelEnabled: true, bevelSize: .0015, bevelThickness: .0015, bevelSegments: 1
  });
  return profile.rotateX(Math.PI / 2);
}

function wire(points, radius, steps) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) =>
    new THREE.Vector3(...p))), steps, radius, 6, false);
}

function diffuserPaper() {
  const size = 96, pixels = new Uint8Array(size * size * 4);
  let seed = 74481;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const i = (y * size + x) * 4;
      const fiber = 5 * Math.sin(x * .39 + Math.sin(y * .14)) + 3 * Math.cos(y * 1.37);
      const shade = 231 + fiber + ((seed >>> 24) / 255 - .5) * 19;
      pixels[i] = shade;
      pixels[i+1] = shade - 2;
      pixels[i+2] = shade - 5;
      pixels[i+3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function addLuminaires({place, box, cylinder, rod, materials}) {
  materials.lanternPaper = new THREE.MeshStandardMaterial({
    color: 0xfff0d5, map: diffuserPaper(), roughness: .91, side: THREE.DoubleSide,
    emissive: 0xffd6a0, emissiveIntensity: .43
  });
  materials.lampLinen = new THREE.MeshStandardMaterial({
    color: 0xffe7c0, map: materials.fabric.map, roughness: .97, side: THREE.DoubleSide,
    emissive: 0xffc992, emissiveIntensity: .16
  });
  const ring = new THREE.TorusGeometry(1, .013, 6, 64).rotateX(Math.PI / 2);
  const hang = (x,z,y) => {
    cylinder('steel', x, 3.334, z, .041, .028);
    cylinder('bronze', x, 3.307, z, .014, .026);
    rod('steel', x, 3.30, z, x, y, z, .004);
  };

  // Twin paper lanterns over the concierge counter. A sprung wire cage holds
  // the folded skin and a removable opal lens diffuses the LED from below.
  const paperProfile = [[0,.37],[.035,.52],[.13,.79],[.27,.95],[.41,1],
    [.55,.98],[.68,.86],[.80,.69],[.9,.49],[.96,.32],[1,.23]];
  const paper = shadeSurface(paperProfile, 36, .027, true);
  const wireProfile = paperProfile.map(([h,r]) => [r * 1.001, h, 0]);
  const meridian = wire(wireProfile,.007,22);
  function lantern(x,z,base,radius,h) {
    hang(x,z,base+h+.035);
    cylinder('bronze', x, base+h+.018, z, .051, .044);
    place('lanternPaper',paper,x,base,z,radius,h,radius);
    for (let i = 0; i < 8; i++) {
      place('oak',meridian,x,base,z,radius,h,radius,i*revolution/8);
    }
    for (const [level,size] of [[0,.37],[.41,1],[.8,.69],[1,.23]]) {
      const r = radius*size;
      place('bronze',ring,x,base+level*h,z,r,r,r);
    }
    cylinder('lamp',x,base+.008,z,radius*.355,.009);
  }
  lantern(4.25,2.89,2.46,.405,.51);
  lantern(5.78,3.70,2.56,.318,.39);

  // A bent rectangular extrusion encloses two continuous opal lenses. Both
  // radii follow the aluminium profile instead of overlapping at the mitres.
  const meetingX = 7.12, meetingZ = -3.04, canopyY = 2.65;
  place('bronze',ringFrame(2.80,.80,.20,.060,.056),meetingX,canopyY,meetingZ,1,1,1);
  for (const inset of [.012,.039]) {
    const lens = ringFrame(2.80-2*inset,.80-2*inset,.20-inset,.012,.004);
    place('lamp',lens,meetingX,canopyY-.057,meetingZ,1,1,1);
  }
  for (const side of [-1,1]) {
    for (const end of [-1,1]) {
      const x = meetingX + side*.97, z = meetingZ + end*.37;
      hang(x,z,canopyY+.012);
      cylinder('bronze',x,canopyY+.010,z,.014,.024);
    }
  }

  // Pendant channels above the shared studio bench. A deep return and
  // transverse baffles shield the LEDs from a seated operator's sightline.
  for (const z of [-11.02,-10.08]) {
    const x = -6.70, width = 3.62;
    box('steel',x,2.852,z,width,.039,.091);
    for (const side of [-1,1]) {
      box('steel',x,2.822,z+side*.042,width,.044,.009);
      box('bronze',x+side*(width/2-.005),2.832,z,.010,.063,.094);
      hang(x+side*1.23,z,2.87);
    }
    box('lamp',x,2.829,z,width-.025,.007,.062);
    for (let i=0;i<24;i++) {
      box('steel',x-width/2+.097+i*.148,2.817,z,.005,.026,.076);
    }
  }

  // Shelf lighting under the lip of each open bay. The separate brass head
  // on the crown throws a soft wash onto the top row of book spines.
  for (const shelf of [.84,1.28,1.72,2.16]) {
    box('bronze',-7.35,shelf-.034,-.958,4.01,.019,.024);
    box('lamp',-7.35,shelf-.047,-.952,3.97,.005,.011);
  }
  for (const side of [-1,1]) {
    const x = -7.35 + side*.626;
    cylinder('bronze',x,2.597,-.54,.043,.028);
    rod('bronze',x,2.604,-.54,x,2.724,-.64,.010);
    rod('bronze',x,2.724,-.64,x,2.710,-1.071,.009);
  }
  rod('bronze',-8.27,2.712,-1.08,-6.43,2.712,-1.08,.029);
  box('lamp',-7.35,2.684,-1.079,1.77,.006,.024);
  cylinder('lamp',-8.25,1.188,-3.22,.109,.003);

  // Freestanding linen lamp. The weight sits on felt pads; a cord leaves
  // the underside of the foot and plugs into a flush brass service outlet.
  const x = 9.07, z = -9.57;
  cylinder('dark',x,.056,z,.164,.025);
  cylinder('stone',x,.095,z,.189,.058,.181);
  cylinder('bronze',x,.135,z,.041,.037);
  cylinder('bronze',x,.834,z,.014,1.385);
  cylinder('walnut',x,.688,z,.024,.750,.022);
  cylinder('bronze',x,1.528,z,.039,.073);
  const linen = shadeSurface([[-.177,.266],[-.169,.273],[.176,.192],[.185,.186]],54,.043,false);
  place('lampLinen',linen,x,1.565,z,1,1,1);
  for (const [y,r] of [[1.389,.266],[1.748,.186]]) place('bronze',ring,x,y,z,r,r,r);
  for (let i=0;i<3;i++) {
    const a = i*revolution/3;
    rod('bronze',x,1.503,z,x+.259*Math.cos(a),1.393,z+.259*Math.sin(a),.003);
  }
  const bulb = new THREE.SphereGeometry(1,16,12);
  place('lamp',bulb,x,1.579,z,.044,.063,.044);
  const cable = wire([[.14,.043,0],[.24,.047,-.075],[.33,.047,-.117],
    [.39,.047,-.21],[.53,.048,-.251],[.598,.060,-.227]],.004,22);
  place('dark',cable,x,0,z,1,1,1);
  box('bronze',x+.62,.045,z-.226,.122,.004,.099);
  box('dark',x+.602,.053,z-.222,.043,.018,.031);

  // A fan of printed colour proofs is held at one corner by a binding post,
  // in the clear space between the two rightmost keyboards.
  const pivotX=-5.67,pivotZ=-10.32;
  const covers=['moss','tan','ivory','dark'];
  for (let i=0;i<covers.length;i++) {
    const angle = -.56+i*.28, h=.755+i*.0037;
    const alongX=Math.cos(angle), alongZ=-Math.sin(angle);
    box('paper',pivotX+.117*alongX,h,pivotZ+.117*alongZ,.263,.0034,.072,angle);
    box(covers[i],pivotX+.184*alongX,h+.002,pivotZ+.184*alongZ,.106,.0009,.062,angle);
  }
  cylinder('bronze',pivotX,.770,pivotZ,.007,.011);
}
