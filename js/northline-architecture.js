import * as THREE from './vendor/three/three.module.min.js';

// Profiles are drawn in metres. Local X is the direction of travel and Y is up.
function extrudedProfile(points, width) {
  const outline = new THREE.Shape();
  outline.moveTo(...points[0]);
  for (const point of points.slice(1)) outline.lineTo(...point);
  outline.closePath();
  const shape = new THREE.ExtrudeGeometry(outline, { depth: width, bevelEnabled: false });
  return shape.translate(0, 0, -width / 2);
}

function serviceStair({ box, place, rod }) {
  const floorHeight = 3.70;
  const rise = floorHeight / 22;
  const going = .28;
  const treads = 10; // Each landing supplies the eleventh rise.
  const near = -10.84;
  const far = near - treads * going;
  const mid = floorHeight / 2;
  const width = 1.22;
  const finish = .034;
  const outline = [[0, -.18]];
  for (let i = 0; i < treads; i++) {
    const top = (i + 1) * rise - finish;
    outline.push([i * going, top], [(i + 1) * going, top]);
  }
  outline.push([treads * going, treads * rise - .18]);
  const flight = extrudedProfile(outline, width);
  // Honed stone nosing with a 2 mm eased edge and a drip cut underneath.
  const tread = extrudedProfile([
    [-.016, -.003], [-.013, 0], [going - .001, 0], [going - .001, -finish],
    [.004, -finish], [.001, -.028], [-.012, -.028], [-.016, -.025]
  ], width + .014);

  const flights = [
    { x: .70, base: 0, z: near, direction: -1 },
    { x: -.70, base: mid, z: far, direction: 1 }
  ];
  for (const { x, base, z, direction } of flights) {
    const yaw = -direction * Math.PI / 2;
    place('concrete', flight, x, base, z, 1, 1, 1, yaw);
    for (let i = 0; i < treads; i++) {
      const y = base + (i + 1) * rise;
      const edge = z + direction * i * going;
      place('stone', tread, x, y, edge, 1, 1, 1, yaw);
      box('bronze', x, y + .0008, edge + direction * .038, width - .070, .0015, .013);
      // The inward-facing guard is fixed through the slab edge, clear of the walking line.
      const inner = x - Math.sign(x) * .62;
      const outer = x + Math.sign(x) * .62;
      for (const advance of [.056, .195]) {
        const f = (i + advance / going) / treads;
        const railY = base + rise + .96 + f * (mid - rise);
        box('steel', inner, (railY + y - .051) / 2, edge + direction * advance, .014, railY - y + .051, .015);
      }
      if (i % 3 === 0 || i === treads - 1) {
        const postZ = edge + direction * .092;
        const railY = base + rise + .96 + ((i + .092 / going) / treads) * (mid - rise);
        box('steel', outer, (y + railY) / 2, postZ, .027, railY - y, .033);
        box('liftSteel', outer, y - .050, postZ, .023, .109, .087);
        for (const offset of [-.026, .026]) {
          rod('steel', outer, y - .054, postZ + offset, outer + Math.sign(x) * .019, y - .054, postZ + offset, .007);
        }
      }
    }
    const inner = x - Math.sign(x) * .62;
    rod('bronze', inner, base + rise + .96, z, inner, base + mid + .96, z + direction * treads * going, .022);
  }

  const farEdge = far - 1.10;
  box('concrete', 0, mid - .124, far - .550, 2.86, .186, 1.10);
  box('stone', 0, mid - .016, far - .550, 2.87, .032, 1.10);
  box('concrete', -.70, floorHeight - .106, near + .56, 1.45, .18, 1.12);
  box('stone', -.70, floorHeight - .008, near + .56, 1.45, .016, 1.12);
  // The tread-to-landing rail is a continuous formed tube: circular bends
  // leave no overlapping caps or sharp elbows on its grasping surface.
  const railNodes = [
    [1.32, rise + .96, near + .26], [1.32, rise + .96, near],
    [1.32, mid + .96, far], [1.32, mid + .96, farEdge + .09],
    [-1.32, mid + .96, farEdge + .09], [-1.32, mid + .96, far],
    [-1.32, floorHeight + .96, near], [-1.32, floorHeight + .96, near + .29]
  ].map((p) => new THREE.Vector3(...p));
  const path = new THREE.CurvePath();
  let previous = railNodes[0];
  for (let i = 1; i < railNodes.length - 1; i++) {
    const node = railNodes[i];
    const before = node.clone().addScaledVector(railNodes[i - 1].clone().sub(node).normalize(), .064);
    const after = node.clone().addScaledVector(railNodes[i + 1].clone().sub(node).normalize(), .064);
    path.add(new THREE.LineCurve3(previous, before));
    path.add(new THREE.QuadraticBezierCurve3(before, node, after));
    previous = after;
  }
  path.add(new THREE.LineCurve3(previous, railNodes.at(-1)));
  place('bronze', new THREE.TubeGeometry(path, 180, .024, 10, false), 0, 0, 0, 1, 1, 1);
  for (const side of [-1, 1]) {
    rod('steel', side * 1.32, mid, farEdge + .09, side * 1.32, mid + .96, farEdge + .09, .018);
    box('plaster', side * 1.49, 5.27, -11.97, .106, 3.14, 5.48);
  }
  for (let i = -9; i <= 9; i++) {
    box('steel', i * .137, mid + .48, farEdge + .09, .015, .96, .016);
  }
  // Guard the open edge beside the upper landing and lead into the next floor.
  for (const x of [-.01, .32, .65, .98, 1.31]) {
    box('steel', x, floorHeight + .53, near + .026, .023, 1.06, .026);
  }
  box('bronze', .65, floorHeight + 1.06, near + .026, 1.37, .038, .041);
  box('plaster', 0, 6.98, -11.97, 3.03, .16, 5.48);
  box('dark', -.24, floorHeight + 1.08, -9.18, 1.04, 2.16, .092);
  box('oak', -.24, floorHeight + 1.06, -9.245, .93, 2.081, .052);
  box('bronze', .095, floorHeight + 1.01, -9.294, .142, .022, .032);
}

function liftLobby({ box, place, rod }) {
  const x = 3.825;
  const front = 1.34;
  const top = 2.14;
  const opening = 1.12;
  const halfBay = 1.255;
  const jamb = .084;
  // Reinforced shaft and recessed entrance. The reveals conceal the carrier
  // tracks and give the two centre-opening leaves a visible setback.
  box('concrete', x - halfBay + .075, 1.70, .275, .15, 3.40, 2.03);
  box('concrete', x + halfBay - .075, 1.70, .275, .15, 3.40, 2.03);
  box('concrete', x, 1.70, -.673, 2.51, 3.40, .15);
  box('dark', x, 1.08, 1.166, opening + .10, 2.16, .06);
  const sideWidth = halfBay - opening / 2 - jamb;
  for (const sign of [-1, 1]) {
    const pier = x + sign * (halfBay - sideWidth / 2);
    for (let panel = 0; panel < 3; panel++) {
      box('stone', pier, .577 + panel * 1.123, 1.242, sideWidth - .003, 1.118, .17);
    }
    box('bronze', pier, .064, front, sideWidth, .122, .030);
    const edge = x + sign * (opening / 2 + jamb / 2);
    box('liftSteel', edge, top / 2 + .018, 1.253, jamb, top + .016, .186);
    box('bronze', edge + sign * (.5 * jamb - .009), top / 2 + .018, front + .008,
      .011, top + .016, .023);
  }
  box('stone', x, (top + 3.40) / 2, 1.241, opening + 2 * jamb - .006, 3.40 - top - .012, .17);
  box('liftSteel', x, top + .013, 1.253, opening + 2 * jamb, .078, .186);
  for (const sign of [-1, 1]) {
    const cx = x + sign * (opening / 4 + .002);
    box('liftSteel', cx, top / 2 + .015, 1.221, opening / 2 - .0035, top - .017, .032);
    box('steel', x + sign * .005, top / 2 + .015, 1.2385, .0035, top - .021, .003);
  }
  box('liftSteel', x, .020, 1.341, opening + .14, .023, .208);
  for (const z of [1.274, 1.306, 1.338]) box('dark', x, .032, z, opening, .002, .006);
  box('steel', x, 2.374, 1.339, .234, .070, .018);
  box('dark', x, 2.374, 1.350, .214, .053, .006);
  for (const sign of [-1, 1]) {
    rod('lamp', x, 2.386, 1.354, x + sign * .017, 2.367, 1.354, .0026);
  }
  const callX = x + .873;
  box('liftSteel', callX, 1.056, 1.341, .091, .229, .019);
  // A geometry for a button collar oriented toward the person waiting.
  const button = new THREE.CylinderGeometry(1, 1, 1, 20);
  for (const y of [1.095, 1.017]) {
    place('bronze', button, callX, y, 1.355, .022, .012, .022, 0, Math.PI / 2);
    place('dark', button, callX, y, 1.362, .016, .004, .016, 0, Math.PI / 2);
  }
  for (const y of [.958, 1.154]) {
    place('steel', button, callX, y, 1.352, .003, .004, .003, 0, Math.PI / 2);
  }
}

function corridorServices({ box, rod, cylinder }) {
  for (const z of [1.04, -6.19]) {
    // Cast frame on the partition grid, with a shadow gap at the junction
    // between the timber wall and the mineral finish.
    box('concrete', 0, 3.247, z, 4.16, .323, .276);
    for (const side of [-1, 1]) {
      const x = side * 1.963;
      box('concrete', x, 1.553, z, .176, 3.106, .277);
      box('bronze', x, .078, z, .184, .149, .282);
      box('dark', x - side * .091, 1.66, z + .128, .006, 3.02, .010);
      cylinder('dark', side * .79, 3.079, z, .062, .010);
      cylinder('lamp', side * .79, 3.073, z, .043, .004);
    }
  }
  // A supply trunk suspended below the beams. Sleeves, hanger rods and two
  // louvred terminal boxes make the ceiling installation legible in section.
  const x = -1.36, y = 2.871, radius = .140;
  rod('duct', x, y, 1.18, x, y, -10.67, radius);
  for (let i = 0; i < 10; i++) {
    const z = .92 - i * 1.24;
    rod('liftSteel', x, y, z - .016, x, y, z + .016, radius + .005);
    if (i % 2 === 0) {
      box('steel', x, y - radius - .012, z, .383, .023, .043);
      for (const side of [-1, 1]) {
        const hanger = x + side * .166;
        rod('liftSteel', hanger, y - radius - .020, z, hanger, 3.39, z, .0045);
        box('steel', hanger, 3.401, z, .055, .029, .055);
      }
    }
  }
  for (const z of [-2.05, -8.30]) {
    box('duct', x + .080, y - .016, z, .261, .149, .570);
    box('dark', x + .214, y - .016, z, .012, .124, .523);
    for (let i = 0; i < 9; i++) {
      box('liftSteel', x + .225, y - .015, z - .228 + i * .057, .026, .100, .008, -.34);
    }
  }
}

export function addArchitecture(parts) {
  const { materials } = parts;
  for (const [finish, color, roughness] of [['liftSteel', 0xbdc1bc, .38], ['duct', 0xa5aba8, .57]]) {
    const metal = materials.steel.clone();
    // Material.clone doesn't carry shader hooks. Both alloys use the same
    // brushed-metal scan and its channels as the frame finish.
    metal.onBeforeCompile = materials.steel.onBeforeCompile;
    metal.customProgramCacheKey = materials.steel.customProgramCacheKey;
    metal.color.setHex(color);
    metal.roughness = roughness;
    metal.metalness = .87;
    materials[finish] = metal;
  }
  serviceStair(parts);
  liftLobby(parts);
  corridorServices(parts);
}
