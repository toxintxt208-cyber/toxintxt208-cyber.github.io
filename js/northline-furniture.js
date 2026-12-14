import * as THREE from './vendor/three/three.module.min.js';

const TAU = Math.PI * 2;
const signedPower = (value, exponent) => Math.sign(value) * Math.abs(value) ** exponent;

function indexedSurface(vertices, indices, uvs) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A piece of joinery has a flat face, a millimetre-scale edge profile and a
// separately cut perimeter. The radius is measured in metres on both axes.
function joinery(width, depth, height, radius, bevel, fluted = false) {
  const contour = new THREE.Shape();
  const x = width / 2, z = depth / 2;
  contour.moveTo(x - radius, z);
  contour.lineTo(-x + radius, z);
  contour.absarc(-x + radius, z - radius, radius, Math.PI / 2, Math.PI, false);
  contour.lineTo(-x, -z + radius);
  contour.absarc(-x + radius, -z + radius, radius, Math.PI, 1.5 * Math.PI, false);
  contour.lineTo(x - radius, -z);
  contour.absarc(x - radius, -z + radius, radius, 1.5 * Math.PI, TAU, false);
  contour.lineTo(x, z - radius);
  contour.absarc(x - radius, z - radius, radius, 0, Math.PI / 2, false);
  const length = contour.getLength();
  const scallops = Math.round(length / .050);
  // Preserve the exact tangent points at the end of all four long sides.
  const outline = fluted ? contour.getSpacedPoints(scallops * 6) : contour.getPoints(8);
  const points = outline.filter((p, i) => i === 0 || p.distanceToSquared(outline[i - 1]) > 1e-12);
  if (points.at(-1).distanceToSquared(points[0]) < 1e-10) points.pop();
  const vertices = [], uvs = [], indices = [];
  const count = points.length;
  const inset = points.map((p, i) => {
    const previous = points[(i + count - 1) % count], next = points[(i + 1) % count];
    const direction = next.clone().sub(previous).normalize();
    return new THREE.Vector2(-direction.y, direction.x);
  });
  const half = height / 2;
  const profile = [[bevel, -half], [bevel * .28, -half + bevel * .28],
    [0, -half + bevel], [0, half - bevel], [bevel * .28, half - bevel * .28], [bevel, half]];
  for (let row = 0; row < profile.length; row++) {
    const [offset,y] = profile[row];
    points.forEach((point, i) => {
      const flute = fluted ? .014 * (.5 + .5 * Math.cos(TAU * i / 6)) : 0;
      const px = point.x + inset[i].x * (offset + flute);
      const pz = point.y + inset[i].y * (offset + flute);
      vertices.push(px, y, pz);
      uvs.push(px / width + .5, pz / depth + .5);
      if (!row) return;
      const a = (row - 1) * count + i, b = (row - 1) * count + (i + 1) % count;
      indices.push(a, a + count, b, b, a + count, b + count);
    });
  }
  // Separate the face vertices from the rolled edge for flat shading on the slab.
  for (const [row, sign] of [[0, -1], [profile.length - 1, 1]]) {
    const centre = vertices.length / 3;
    vertices.push(0, sign * half, 0);
    uvs.push(.5,.5);
    for (let i = 0; i < count; i++) {
      const j = (row * count + i) * 3, px = vertices[j], pz = vertices[j + 2];
      vertices.push(px, sign * half, pz);
      uvs.push(px / width + .5, pz / depth + .5);
      const a = centre + 1 + i, b = centre + 1 + (i + 1) % count;
      if (sign > 0) indices.push(centre, b, a);
      else indices.push(centre, a, b);
    }
  }
  return indexedSurface(vertices, indices, uvs);
}

// Superellipsoid padding retains a soft crown in reflected light. Seam curves
// follow the same exponent and do not cut through the upholstery at the corners.
function pillowPoint(longitude, latitude) {
  const ring = signedPower(Math.cos(latitude), .58);
  return new THREE.Vector3(
    .5 * ring * signedPower(Math.cos(longitude), .44),
    .5 * signedPower(Math.sin(latitude), .58),
    .5 * ring * signedPower(Math.sin(longitude), .44)
  );
}

function pillowGeometry() {
  const vertices = [], uvs = [], indices = [];
  const rows = 12, columns = 32;
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col < columns; col++) {
      const p = pillowPoint(col / columns * TAU, (row / rows - .5) * Math.PI);
      vertices.push(p.x, p.y, p.z);
      uvs.push(col / columns, row / rows);
      if (!row) continue;
      const a = (row-1)*columns+col, b = (row-1)*columns+(col+1)%columns;
      indices.push(a,a+columns,b, b,a+columns,b+columns);
    }
  }
  return indexedSurface(vertices, indices, uvs);
}

function tube(points, radius, closed = false, segments = points.length * 2) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), segments, radius, 6, closed);
}

function lathe(profile, segments = 32) {
  return new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)), segments);
}

// Section of a moulded bent-ply chair plotted from its waterfall front to the
// backrest crest. Positive relief follows the local face normal into the seat.
function chairContour() {
  const path = new THREE.CatmullRomCurve3([
    [-.257,.438],[-.248,.470],[-.203,.478],[-.065,.464],[.083,.445],
    [.177,.464],[.21,.512],[.211,.595],[.213,.665],[.236,.746],[.284,.842],[.294,.909]
  ].map(([z,y]) => new THREE.Vector3(0,y,z)));
  function point(u, t, relief) {
    const p = path.getPointAt(t), tangent = path.getTangentAt(t);
    const back = THREE.MathUtils.smoothstep(t, .45, .85);
    const halfWidth = .228 + .018 * Math.sin(Math.PI * t) + .025 * back;
    const flank = Math.abs(u) ** 2.4;
    // Wrap the shell around the hips and shoulders. Trim its upper outside corners.
    p.x = u * halfWidth;
    p.y += flank * (.038 * (1 - back) - .052 * back * t ** 6) + relief * tangent.z;
    p.z += flank * (-.064 * back + .025 * (1 - t) ** 7) - relief * tangent.y;
    return p;
  }
  function sheet(uLimit, t0, t1, low, high, padded) {
    const vertices = [], uvs = [], indices = [];
    const columns = 13, rows = 22, stride = columns + 1;
    const layer = stride * (rows + 1);
    for (let face = 0; face < 2; face++) {
      for (let row = 0; row <= rows; row++) {
        const v = row / rows, t = THREE.MathUtils.lerp(t0,t1,v);
        for (let column = 0; column <= columns; column++) {
          const u = (column / columns * 2 - 1) * uLimit;
          const dome = padded ? .011 * Math.sin(v * Math.PI) * (1 - u*u) : 0;
          const p = point(u, t, face ? high + dome : low);
          vertices.push(p.x,p.y,p.z);
          uvs.push(column / columns, v);
          const a = face*layer + row*stride + column;
          if (row < rows && column < columns) {
            if (face) indices.push(a,a+stride,a+1, a+1,a+stride,a+stride+1);
            else indices.push(a,a+1,a+stride, a+1,a+stride+1,a+stride);
          }
        }
      }
    }
    const rim = [];
    for (let col = 0; col <= columns; col++) rim.push(col);
    for (let row = 1; row <= rows; row++) rim.push(row*stride+columns);
    for (let col = columns-1; col >= 0; col--) rim.push(rows*stride+col);
    for (let row = rows-1; row > 0; row--) rim.push(row*stride);
    rim.forEach((a,i) => {
      const b = rim[(i+1)%rim.length];
      indices.push(a,a+layer,b, b,a+layer,b+layer);
    });
    return indexedSurface(vertices,indices,uvs);
  }
  function welt(t0,t1) {
    const points = [];
    const edge = .929;
    for (let i = 0; i < 10; i++) points.push(point(-edge + i/10*edge*2,t0,.017));
    for (let i = 0; i < 14; i++) points.push(point(edge,t0+(t1-t0)*i/14,.017));
    for (let i = 0; i < 10; i++) points.push(point(edge - i/10*edge*2,t1,.017));
    for (let i = 0; i < 14; i++) points.push(point(-edge,t1-(t1-t0)*i/14,.017));
    return tube(points,.0023,true,52);
  }
  return {
    shell: sheet(1,0,1,-.012,0,false),
    pad: sheet(.94,.044,.988,.001,.018,true),
    welt: welt(.045,.987)
  };
}

function botanicalLeaf(narrow) {
  const vertices = [], indices = [], uvs = [];
  const rows = narrow ? 6 : 10, columns = 4;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const breadth = Math.max(.002, Math.sin(Math.PI * t ** (narrow ? .91 : .83))) ** .83;
    for (let j = 0; j <= columns; j++) {
      const u = j / columns * 2 - 1;
      const edge = Math.abs(u);
      const ridge = .11 * (1 - edge) * breadth;
      const camber = .16 * Math.sin(Math.PI * t) - .20*t*t;
      const ripple = Math.sin(t * Math.PI * 6 - edge * 2) * .028 * edge * breadth;
      vertices.push(t,camber+ridge+ripple + .065*u*t, .50*u*breadth);
      uvs.push(t,j / columns);
      if (i < rows && j < columns) {
        const a = i*(columns+1)+j;
        indices.push(a,a+1,a+columns+1,a+1,a+columns+2,a+columns+1);
      }
    }
  }
  return indexedSurface(vertices,indices,uvs);
}

export function createFurniture({place,box,cylinder,rod,contact,random}) {
  const ply = chairContour();
  const pillow = pillowGeometry();
  const ficusLeaf = botanicalLeaf(false), palmLeaf = botanicalLeaf(true);
  const wheel = new THREE.CylinderGeometry(1,1,1,12).rotateZ(Math.PI/2);
  const tabletop = new Map();
  const local = (material,geometry,x,y,z,yaw = 0) => place(material,geometry,x,y,z,1,1,1,yaw);
  const planter = lathe([[.01,.025],[.152,.025],[.171,.042],[.192,.148],[.247,.394],
    [.263,.488],[.266,.535],[.261,.548],[.248,.551],[.242,.537],[.234,.476]],40);
  const shellPad = [[-.264,.49,-.159],[-.286,.578,-.184],[-.277,.655,-.143],
    [-.269,.679,-.035],[-.263,.686,.160],[-.242,.65,.196]];
  const arms = [-1,1].map((side) => tube(shellPad.map(([x,y,z]) => new THREE.Vector3(side*x,y,z)),.011,false,18));

  function slab(material,x,y,z,width,height,depth,radius,bevel,fluted = false) {
    const id = [width,height,depth,radius,bevel,fluted].join('/');
    if (!tabletop.has(id)) tabletop.set(id,joinery(width,depth,height,radius,bevel,fluted));
    local(material,tabletop.get(id),x,y,z);
  }

  function desk(x,z,width,depth,material = 'walnut') {
    contact(x,z,width*1.16,depth*1.56);
    const meeting = depth >= 1.5;
    slab(material,x,.730,z,width,.040,depth,meeting ? .33 : .085,.0055);
    slab('bronze',x,.705,z,width-.064,.011,depth-.064,meeting ? .305 : .06,.002);
    box('steel',x,.649,z,width*.73,.073,.070);
    for (const side of [-1,1]) {
      const ax = x + side * width * .306;
      if (meeting) {
        for (const end of [-1,1]) {
          const fz = z + end * depth * .266;
          rod('walnut',ax,.705,z+end*.19,ax+side*.085,.066,fz,.057,.77);
          cylinder('bronze',ax+side*.085,.057,fz,.052,.029);
        }
      } else {
        box('steel',ax,.375,z,.062,.62,.095);
        slab('steel',ax,.076,z,.103,.047,depth*.66,.04,.006);
        box('steel',ax,.675,z,.079,.058,depth*.66);
      }
    }
  }

  function chair(x,z,material='leather',facing=1,model='conference') {
    const yaw = facing < 0 ? Math.PI : 0;
    const heightScale = model === 'task' ? 1.14 : 1;
    const shellY = -.459 * (heightScale - 1);
    contact(x,z,.80,.84);
    for (const [name,geo] of [['walnut',ply.shell],[material,ply.pad],[material,ply.welt]]) {
      place(name,geo,x,shellY,z,1,heightScale,1,yaw);
    }
    for (const arm of arms) local('bronze',arm,x,0,z,yaw);
    for (const side of [-1,1]) {
      place(material,pillow,x+side*.267,.688,z+.054*facing,.032,.026,.208,yaw);
    }
    if (model === 'guest') {
      for (const side of [-1,1]) {
        for (const end of [-1,1]) {
          rod('walnut',x+side*.171,.432,z+end*.155,x+side*.219,.049,z+end*.216,.030,.68);
        }
      }
      return;
    }
    box('dark',x,.405,z,.224,.053,.165);
    cylinder('steel',x,.283,z,.025,.220);
    cylinder('bronze',x,.194,z,.038,.136);
    for (let i=0;i<5;i++) {
      const a = i*TAU/5 + .31, ox = .278*Math.cos(a), oz=.278*Math.sin(a);
      rod('steel',x,.178,z,x+ox,.095,z+oz,.035,.54);
      if (model === 'task' || material === 'moss') {
        place('dark',wheel,x+ox,.068,z+oz,.022,.025,.025,-a);
      } else cylinder('dark',x+ox,.069,z+oz,.022,.046);
    }
  }

  const sewnSeat = new Map();
  function seatSeam(width,depth) {
    const key = width.toFixed(3)+'/'+depth;
    if (!sewnSeat.has(key)) {
      const points = Array.from({length:32},(_,i)=>{
        const p=pillowPoint(i/32*TAU,.36);
        return p.multiply(new THREE.Vector3(width,.162,depth));
      });
      sewnSeat.set(key,tube(points,.0033,true,72));
    }
    return sewnSeat.get(key);
  }

  function sofa(x,z,width,material,facing=1) {
    contact(x,z,width*1.15,1.43);
    const yaw = facing < 0 ? Math.PI : 0;
    for (const side of [-1,1]) {
      for (const end of [-1,1]) {
        const sx = x+side*(width/2-.25), sz=z+end*.29;
        rod('bronze',sx,.185,sz,sx+side*.042,.054,sz+end*.028,.027,.77);
      }
    }
    slab('walnut',x,.180,z,width-.17,.060,.743,.073,.006);
    place(material,pillow,x,.274,z,width-.072,.183,.797,yaw);
    place(material,pillow,x,.562,z+.342*facing,width-.038,.64,.195,yaw,.094);
    for (const side of [-1,1]) {
      place(material,pillow,x+side*(width/2-.11),.470,z,.218,.411,.84,yaw,.058,-side*.027);
    }
    const count = Math.round(width/.9), step=(width-.418)/count;
    for (let i=0;i<count;i++) {
      const cx=x-width/2+.209+step*(i+.5);
      const cushionWidth=step-.014;
      place(material,pillow,cx,.404,z-.072*facing,cushionWidth,.162,.650,yaw);
      local(material,seatSeam(cushionWidth,.650),cx,.404,z-.072*facing,yaw);
      place(material,pillow,cx,.685,z+.217*facing,cushionWidth,.421,.181,yaw,.18,(i%2-.5)*.022);
    }
    const contrast = material === 'moss' ? 'fabric' : 'moss';
    place(contrast,pillow,x-width/2+.411,.632,z+.062*facing,.408,.375,.146,yaw,.21,-.26);
    if (width>3) place(material,pillow,x+width/2-.430,.622,z+.034*facing,.444,.34,.15,yaw,.17,.29);
  }

  function ficus(x,z) {
    const spin = random()*TAU;
    for (let stem=0;stem<4;stem++) {
      const a=spin+stem*2.40, h=1.60+random()*.42;
      const footX=x+.045*Math.cos(a), footZ=z+.045*Math.sin(a);
      const bendX=x+.19*Math.cos(a), bendZ=z+.19*Math.sin(a);
      const tipX=x+.29*Math.cos(a+.54), tipZ=z+.29*Math.sin(a+.54);
      rod('stem',footX,.512,footZ,bendX,1.18,bendZ,.018,.66);
      rod('stem',bendX,1.18,bendZ,tipX,h,tipZ,.012,.40);
      for (let j=0;j<11;j++) {
        const t=.04+j*.09, angle=a+j*2.40+random()*.27;
        const sy=1.12+t*(h-1.12);
        const sx=bendX+(tipX-bendX)*t, sz=bendZ+(tipZ-bendZ)*t;
        const reach=.073+random()*.073;
        const bx=sx+reach*Math.cos(angle), bz=sz+reach*Math.sin(angle);
        rod('stem',sx,sy,sz,bx,sy+.055,bz,.005,.62);
        const length=.26+random()*.135;
        place(j%4 ? 'leaf':'leafLight',ficusLeaf,bx,sy+.055,bz,length,.36,.136+random()*.041,
          -angle,(random()-.5)*.65,.07+random()*.36);
      }
    }
  }

  function kentia(x,z) {
    const spin=random()*TAU;
    for (let f=0;f<11;f++) {
      const a=spin+f*2.40+random()*.14;
      const tall = .94 + random()*.57, reach=.42+random()*.24;
      const ax=Math.cos(a), az=Math.sin(a);
      const path=(t) => new THREE.Vector3(x+ax*(.05+reach*t*t), .51+tall*(1.60*t-.69*t*t),
        z+az*(.05+reach*t*t));
      let prev=path(0);
      for (let section=1;section<=4;section++) {
        const next=path(section/4);
        rod('stem',prev.x,prev.y,prev.z,next.x,next.y,next.z,.012*(1-.16*(section-1)),.79);
        prev=next;
      }
      for (let j=0;j<8;j++) {
        const t=.38+.078*j;
        for (const side of [-1,1]) {
          const p=path(t+.01*side);
          const angle=a+side*(1.02-.48*t);
          const length=(.23+.095*Math.sin(t*Math.PI))*(1.18-.47*t);
          place((j+f)%6 ? 'leaf':'leafLight',palmLeaf,p.x,p.y,p.z,length,.38,.040,
            -angle,.23*side,-.27+.26*t);
        }
      }
    }
  }

  function plant(x,z,species='ficus') {
    contact(x,z,.79,.76);
    local('planter',planter,x,0,z);
    cylinder('dark',x,.519,z,.235,.009);
    if (species==='palm') kentia(x,z);
    else ficus(x,z);
  }

  function receptionDesk(x,z) {
    contact(x,z,5.36,1.98,.012);
    slab('dark',x,.071,z,3.78,.134,.942,.155,.012);
    slab('walnut',x+.36,.576,z,3.06,.934,1.008,.209,.012,true);
    slab('bronze',x+.36,1.042,z,3.083,.021,1.022,.211,.0035);
    slab('stone',x+.36,1.093,z,3.19,.090,1.123,.241,.007);
    slab('walnut',x-1.51,.405,z,.838,.604,.990,.198,.012,true);
    slab('stone',x-1.53,.733,z,.92,.054,1.110,.221,.006);
  }
  return { desk,chair,sofa,plant,receptionDesk };
}
