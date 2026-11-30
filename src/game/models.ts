import * as THREE from 'three';

export interface PlayerCarRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  brakeLights: THREE.MeshStandardMaterial;
  nitroFlames: THREE.Mesh[];
  headlightGlows: THREE.Mesh[];
}

export interface TrafficCarRig {
  group: THREE.Group;
  wheels: THREE.Group[];
  lane: number;
  speed: number;
  width: number;
  length: number;
  passed: boolean;
  nearMissAwarded: boolean;
}

/**
 * Helper to create a detailed wheel assembly (tire + metallic rim + center cap).
 */
function createWheel(radius: number, width: number, rimColor = 0xdbeafe): THREE.Group {
  const wheel = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.88,
    metalness: 0.05,
  });
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheel.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.22,
    metalness: 0.88,
  });
  const rimGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  const hubMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.35,
    metalness: 0.7,
  });
  const hubGeo = new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.04, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  wheel.add(hub);

  return wheel;
}

/**
 * Composite 11-part procedural player supercar facing -Z (away from chase camera).
 * Grounded cleanly at y = 0.
 */
export function createPlayerCar(shadowTex: THREE.CanvasTexture): PlayerCarRig {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Ground contact shadow plane
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 4.9),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  group.add(contactShadow);

  // Materials with clear roughness/metalness separation
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: 0xff2a3c, // Vibrant racing crimson
    metalness: 0.65,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x17191f,
    metalness: 0.25,
    roughness: 0.68,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1322,
    metalness: 0.15,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.2,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const brakeLights = new THREE.MeshStandardMaterial({
    color: 0xff1e2d,
    emissive: 0xff1e2d,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.15,
  });

  // 1. Sculpted Extruded Side-Profile Main Chassis
  const profile = new THREE.Shape();
  profile.moveTo(-2.15, 0.24);
  profile.lineTo(2.1, 0.24);
  profile.lineTo(2.15, 0.56); // Rear bumper rise
  profile.lineTo(1.75, 0.76); // Rear deck
  profile.lineTo(0.85, 0.82);
  profile.lineTo(-0.35, 0.82); // Beltline
  profile.lineTo(-1.35, 0.68); // Hood slope
  profile.lineTo(-2.18, 0.44); // Front nose
  profile.closePath();

  const chassisGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  chassisGeo.center();
  // Rotate so X profile length runs along Z (-Z is front)
  chassisGeo.rotateY(Math.PI / 2);
  const chassis = new THREE.Mesh(chassisGeo, paintMat);
  chassis.position.set(0, 0.52, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyPivot.add(chassis);

  // 2. Carbon-fiber lower aero splitter & side skirts
  const underbody = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.12, 4.46), carbonMat);
  underbody.position.set(0, 0.24, 0.02);
  underbody.castShadow = true;
  bodyPivot.add(underbody);

  // 3. Racing twin center hood/roof stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 3.85), stripeMat);
  stripe.position.set(0, 0.84, -0.1);
  bodyPivot.add(stripe);

  // 4. Aerodynamic glass cockpit canopy
  const canopyGeo = new THREE.BoxGeometry(1.42, 0.42, 1.92);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.96, 0.08);
  canopy.scale.set(0.95, 1, 1);
  canopy.castShadow = true;
  bodyPivot.add(canopy);

  // Painted roof cap over canopy
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.07, 1.25), paintMat);
  roofCap.position.set(0, 1.18, 0.14);
  bodyPivot.add(roofCap);

  // 5. Rear GT Wing Spoiler + twin carbon struts
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.06, 0.34), carbonMat);
  wingBlade.position.set(0, 1.12, 1.98);
  wingBlade.rotation.x = 0.12;
  wingBlade.castShadow = true;
  bodyPivot.add(wingBlade);

  const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.38), paintMat);
  wingTipL.position.set(-0.96, 1.11, 1.98);
  const wingTipR = wingTipL.clone();
  wingTipR.position.x = 0.96;
  bodyPivot.add(wingTipL, wingTipR);

  const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.14), carbonMat);
  strutL.position.set(-0.56, 0.96, 1.96);
  const strutR = strutL.clone();
  strutR.position.x = 0.56;
  bodyPivot.add(strutL, strutR);

  // 6. Full-width rear LED taillight bar + lower diffuser
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.09, 0.06), brakeLights);
  tailBar.position.set(0, 0.66, 2.22);
  bodyPivot.add(tailBar);

  // 7. LED Headlights
  const headlightGlows: THREE.Mesh[] = [];
  const headGeo = new THREE.BoxGeometry(0.38, 0.1, 0.08);
  const headL = new THREE.Mesh(headGeo, headlightMat);
  headL.position.set(-0.66, 0.52, -2.21);
  const headR = new THREE.Mesh(headGeo, headlightMat);
  headR.position.set(0.66, 0.52, -2.21);
  bodyPivot.add(headL, headR);
  headlightGlows.push(headL, headR);

  // 8. Side mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.2, 0.1, 0.14);
  const mirrorL = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorL.position.set(-0.95, 0.88, -0.45);
  const mirrorR = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorR.position.set(0.95, 0.88, -0.45);
  bodyPivot.add(mirrorL, mirrorR);

  // 9. Twin chrome exhaust tips + Nitro flame cones
  const nitroFlames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });

  for (const exX of [-0.52, 0.52]) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.085, 0.22, 12).rotateX(Math.PI / 2),
      chromeMat,
    );
    pipe.position.set(exX, 0.3, 2.22);
    bodyPivot.add(pipe);

    const flameGeo = new THREE.ConeGeometry(0.11, 0.95, 10);
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, 0.48);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(exX, 0.3, 2.28);
    flame.visible = false;
    bodyPivot.add(flame);
    nitroFlames.push(flame);
  }

  // 10. Four Wheel Assemblies (front wheels have steering pivots)
  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  const wheelRadius = 0.36;
  const wheelPositions: Array<{ x: number; z: number; front: boolean }> = [
    { x: -0.94, z: -1.36, front: true },
    { x: 0.94, z: -1.36, front: true },
    { x: -0.96, z: 1.38, front: false },
    { x: 0.96, z: 1.38, front: false },
  ];

  for (const wp of wheelPositions) {
    const w = createWheel(wheelRadius, 0.32, 0xe2e8f0);
    wheels.push(w);
    if (wp.front) {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wheelRadius, wp.z);
      pivot.add(w);
      group.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      w.position.set(wp.x, wheelRadius, wp.z);
      group.add(w);
    }
  }

  return {
    group,
    bodyPivot,
    wheels,
    frontWheelPivots,
    brakeLights,
    nitroFlames,
    headlightGlows,
  };
}

export type TrafficVariant = 'coupe' | 'sedan' | 'hatch' | 'suv';

const TRAFFIC_COLORS = [
  0x2563eb, // Electric Cobalt
  0xf59e0b, // Racing Amber
  0x10b981, // Emerald Metallic
  0xe2e8f0, // Pearl Silver
  0x8b5cf6, // Deep Violet
  0xf97316, // Tangerine
  0x06b6d4, // Cyan
];

/**
 * Creates a composite multi-part AI traffic car with grounded bottom-center pivot.
 */
export function createTrafficCar(
  variant: TrafficVariant,
  shadowTex: THREE.CanvasTexture,
  colorIndex?: number,
): TrafficCarRig {
  const group = new THREE.Group();
  const color =
    TRAFFIC_COLORS[
      colorIndex !== undefined ? colorIndex % TRAFFIC_COLORS.length : Math.floor(Math.random() * TRAFFIC_COLORS.length)
    ];

  const paintMat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.55,
    roughness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.35,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.72,
    metalness: 0.15,
  });

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.2,
  });

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfef08a,
    emissiveIntensity: 1.4,
  });

  const dims = {
    coupe: { w: 1.88, h: 0.52, l: 4.25, cabH: 0.42, cabL: 1.85, cabZ: 0.1 },
    sedan: { w: 1.9, h: 0.56, l: 4.45, cabH: 0.48, cabL: 2.15, cabZ: 0.05 },
    hatch: { w: 1.82, h: 0.56, l: 3.75, cabH: 0.5, cabL: 2.0, cabZ: 0.22 },
    suv: { w: 2.02, h: 0.68, l: 4.75, cabH: 0.58, cabL: 2.65, cabZ: 0.25 },
  }[variant];

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(dims.w * 1.28, dims.l * 1.12),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.7,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  // Lower trim/bumper skirt
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(dims.w + 0.04, 0.14, dims.l + 0.04), trimMat);
  skirt.position.y = 0.25;
  skirt.castShadow = true;
  group.add(skirt);

  // Main body hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(dims.w, dims.h, dims.l), paintMat);
  hull.position.y = 0.32 + dims.h * 0.5;
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Cabin glasshouse
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(dims.w * 0.84, dims.cabH, dims.cabL),
    glassMat,
  );
  cabin.position.set(0, 0.32 + dims.h + dims.cabH * 0.46, dims.cabZ);
  cabin.castShadow = true;
  group.add(cabin);

  // Painted roof panel
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(dims.w * 0.8, 0.06, dims.cabL * 0.82),
    paintMat,
  );
  roof.position.set(0, 0.32 + dims.h + dims.cabH * 0.94, dims.cabZ);
  group.add(roof);

  // Taillights (at +Z facing player camera behind traffic)
  const tailGeo = new THREE.BoxGeometry(0.36, 0.12, 0.06);
  const tailL = new THREE.Mesh(tailGeo, tailMat);
  tailL.position.set(-dims.w * 0.34, 0.42 + dims.h * 0.45, dims.l * 0.5 + 0.01);
  const tailR = tailL.clone();
  tailR.position.x = dims.w * 0.34;
  group.add(tailL, tailR);

  // Headlights (at -Z)
  const headGeo = new THREE.BoxGeometry(0.34, 0.12, 0.06);
  const headL = new THREE.Mesh(headGeo, headMat);
  headL.position.set(-dims.w * 0.34, 0.4 + dims.h * 0.4, -dims.l * 0.5 - 0.01);
  const headR = headL.clone();
  headR.position.x = dims.w * 0.34;
  group.add(headL, headR);

  // Wheels
  const wheels: THREE.Group[] = [];
  const wheelR = variant === 'suv' ? 0.4 : 0.34;
  const wz = dims.l * 0.31;
  const wx = dims.w * 0.48;
  for (const [x, z] of [
    [-wx, -wz],
    [wx, -wz],
    [-wx, wz],
    [wx, wz],
  ]) {
    const w = createWheel(wheelR, 0.28, 0xcbd5e1);
    w.position.set(x, wheelR, z);
    group.add(w);
    wheels.push(w);
  }

  return {
    group,
    wheels,
    lane: 0,
    speed: 18,
    width: dims.w,
    length: dims.l,
    passed: false,
    nearMissAwarded: false,
  };
}

/**
 * Multi-part procedural roadside tree (bark trunk + 3-tier foliage crown).
 * Grounded at y = 0.
 */
export function createTreeGroup(type: 'pine' | 'broadleaf'): THREE.Group {
  const tree = new THREE.Group();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5c3a21,
    roughness: 0.92,
    metalness: 0.02,
  });

  if (type === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 2.2, 8), trunkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    tree.add(trunk);

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x166534,
      roughness: 0.85,
      metalness: 0.02,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0x15803d,
      roughness: 0.82,
      metalness: 0.02,
    });

    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.6, 8), foliageMat);
    c1.position.y = 2.8;
    c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.38, 2.4, 8), tipMat);
    c2.position.y = 4.3;
    c2.castShadow = true;
    const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.0, 8), tipMat);
    c3.position.y = 5.6;
    c3.castShadow = true;

    tree.add(c1, c2, c3);
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.5, 8), trunkMat);
    trunk.position.y = 1.25;
    trunk.castShadow = true;
    tree.add(trunk);

    const crownMatA = new THREE.MeshStandardMaterial({
      color: 0x228b22,
      roughness: 0.82,
    });
    const crownMatB = new THREE.MeshStandardMaterial({
      color: 0x15803d,
      roughness: 0.86,
    });

    const mainCrown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 1), crownMatA);
    mainCrown.position.y = 3.5;
    mainCrown.castShadow = true;

    const sideA = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), crownMatB);
    sideA.position.set(0.85, 3.0, 0.4);
    const sideB = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), crownMatB);
    sideB.position.set(-0.75, 3.2, -0.45);

    tree.add(mainCrown, sideA, sideB);
  }

  return tree;
}

/**
 * Multi-part skyline building with podium, main tower facade, rooftop parapet & beacon.
 */
export function createBuildingGroup(
  width: number,
  height: number,
  depth: number,
  facadeTex: THREE.CanvasTexture,
  trimColor: number,
): THREE.Group {
  const group = new THREE.Group();

  const podiumMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.72,
    metalness: 0.25,
  });

  const towerMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.42,
    metalness: 0.35,
    emissive: 0xffffff,
    emissiveMap: facadeTex,
    emissiveIntensity: 0.28,
  });

  // 1. Ground-floor architectural podium
  const podiumH = 3.2;
  const podium = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.8, podiumH, depth + 0.8),
    podiumMat,
  );
  podium.position.y = podiumH * 0.5;
  podium.receiveShadow = true;
  group.add(podium);

  // 2. Main tower block
  const towerH = height - podiumH;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(width, towerH, depth), towerMat);
  tower.position.y = podiumH + towerH * 0.5;
  tower.castShadow = true;
  tower.receiveShadow = true;
  group.add(tower);

  // 3. Rooftop mechanical penthouse + spire
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.6, 1.4, depth * 0.6),
    podiumMat,
  );
  cap.position.y = height + 0.7;
  group.add(cap);

  if (height > 26) {
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 4.2, 6), podiumMat);
    spire.position.y = height + 3.5;
    group.add(spire);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
    );
    beacon.position.y = height + 5.65;
    group.add(beacon);
  }

  return group;
}

/**
 * Multi-part highway streetlight pole with cantilevered arm and warm LED lamp head.
 */
export function createStreetLamp(facingRight: boolean): THREE.Group {
  const lamp = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.75,
    roughness: 0.35,
  });

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });

  const dir = facingRight ? 1 : -1;

  // Base flange
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8), poleMat);
  base.position.y = 0.25;
  lamp.add(base);

  // Vertical mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 7.2, 8), poleMat);
  mast.position.y = 3.6;
  lamp.add(mast);

  // Cantilevered arm toward highway
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.12), poleMat);
  arm.position.set(dir * 1.05, 7.1, 0);
  lamp.add(arm);

  // Lamp housing + glowing emitter
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.34), poleMat);
  head.position.set(dir * 1.95, 7.05, 0);
  lamp.add(head);

  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.24), bulbMat);
  bulb.position.set(dir * 1.95, 6.96, 0);
  lamp.add(bulb);

  return lamp;
}
