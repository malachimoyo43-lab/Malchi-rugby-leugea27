import * as THREE from 'three';
import {
  FieldDimensions,
  Nation,
  SponsorInfo,
  StadiumTier,
  buildFieldDimensions
} from '../data/nations';

export const FIELD_LEFT_TRY = -50;
export const FIELD_RIGHT_TRY = 50;
export const FIELD_DEAD_BALL = 60;
export const FIELD_TOUCH_Z = 31;

export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  jerseyMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  shadow: THREE.Mesh;
  carrierMarker: THREE.Mesh;
}

export interface RefereeRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  shadow: THREE.Mesh;
}

export interface StadiumAssets {
  stadiumGroup: THREE.Group;
  cornerFlags: THREE.Mesh[];
  ballGroup: THREE.Group;
  ballMesh: THREE.Group;
  ballShadow: THREE.Mesh;
  ballTrail: THREE.Mesh[];
  teeMesh: THREE.Mesh;
  offsideLineMesh: THREE.Mesh;
  gainLineMesh: THREE.Mesh;
  bulbMat: THREE.MeshBasicMaterial;
  floodlightBeams: THREE.Mesh[];
  disposables: { dispose: () => void }[];
}

function createPitchTextures(
  maxAnisotropy: number,
  dims: FieldDimensions
): {
  colorTex: THREE.CanvasTexture;
  bumpTex: THREE.CanvasTexture;
  planeW: number;
  planeD: number;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Base mowed grass stripes (20 alternating bands + subtle cross-cut sheen)
  const stripes = 20;
  const sw = canvas.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f6f33' : '#267f3c';
    ctx.fillRect(i * sw, 0, sw, canvas.height);
  }

  // Cross-mow horizontal lawn checker bands (subtle stadium groundsman pattern)
  const hStripes = 10;
  const sh = canvas.height / hStripes;
  for (let r = 0; r < hStripes; r++) {
    if (r % 2 === 0) {
      ctx.fillStyle = 'rgba(180, 240, 185, 0.035)';
      ctx.fillRect(0, r * sh, canvas.width, sh);
    }
  }

  // Organic grass blade speckle & natural turf variation
  for (let i = 0; i < 14000; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(10,36,16,0.05)';
    const gx = Math.random() * canvas.width;
    const gy = Math.random() * canvas.height;
    ctx.fillRect(gx, gy, 3, 2);
  }

  const marginX = 6;
  const marginZ = 6;
  const halfSpanX = dims.deadBall + marginX;
  const halfSpanZ = dims.touchZ + marginZ;
  const planeW = halfSpanX * 2;
  const planeD = halfSpanZ * 2;

  // Map world [-halfSpanX..+halfSpanX] x [-halfSpanZ..+halfSpanZ] onto [0..2048] x [0..1024]
  const mapX = (wx: number) => ((wx + halfSpanX) / planeW) * canvas.width;
  const mapZ = (wz: number) => ((wz + halfSpanZ) / planeD) * canvas.height;

  // Authentic worn scrum/breakdown turf scuff patches scaled to pitch dimensions
  const xScale = dims.halfLength / 50;
  const zScale = dims.touchZ / 31;
  const wearSpots: [number, number, number, number][] = [
    [0, 0, 56, 30],
    [-dims.line22X, -9 * zScale, 36, 20],
    [dims.line22X, 9 * zScale, 36, 20],
    [-16 * xScale, 12 * zScale, 32, 18],
    [16 * xScale, -12 * zScale, 32, 18],
    [-(dims.halfLength - 4), 0, 26, 24],
    [dims.halfLength - 4, 0, 26, 24]
  ];
  wearSpots.forEach(([wx, wz, rx, ry]) => {
    const cx = mapX(wx);
    const cy = mapZ(wz);
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
    grad.addColorStop(0, 'rgba(92, 74, 42, 0.20)');
    grad.addColorStop(0.6, 'rgba(62, 78, 40, 0.10)');
    grad.addColorStop(1, 'rgba(62, 78, 40, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // In-goal subtle turf shade & apron contrast
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.fillRect(
    mapX(-dims.deadBall),
    mapZ(-dims.touchZ),
    mapX(dims.leftTry) - mapX(-dims.deadBall),
    mapZ(dims.touchZ) - mapZ(-dims.touchZ)
  );
  ctx.fillRect(
    mapX(dims.rightTry),
    mapZ(-dims.touchZ),
    mapX(dims.deadBall) - mapX(dims.rightTry),
    mapZ(dims.touchZ) - mapZ(-dims.touchZ)
  );

  // Darker mowed grass apron outside touchlines & dead-ball lines
  ctx.fillStyle = 'rgba(6, 24, 12, 0.34)';
  ctx.fillRect(0, 0, canvas.width, mapZ(-dims.touchZ));
  ctx.fillRect(0, mapZ(dims.touchZ), canvas.width, canvas.height - mapZ(dims.touchZ));
  ctx.fillRect(0, mapZ(-dims.touchZ), mapX(-dims.deadBall), mapZ(dims.touchZ) - mapZ(-dims.touchZ));
  ctx.fillRect(mapX(dims.deadBall), mapZ(-dims.touchZ), canvas.width - mapX(dims.deadBall), mapZ(dims.touchZ) - mapZ(-dims.touchZ));

  // White chalk lines
  ctx.strokeStyle = '#f2faef';
  ctx.lineWidth = 6;

  // Outer perimeter (dead-ball & touchlines)
  ctx.strokeRect(
    mapX(-dims.deadBall),
    mapZ(-dims.touchZ),
    mapX(dims.deadBall) - mapX(-dims.deadBall),
    mapZ(dims.touchZ) - mapZ(-dims.touchZ)
  );

  // Try lines
  [dims.leftTry, dims.rightTry].forEach(tx => {
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(mapX(tx), mapZ(-dims.touchZ));
    ctx.lineTo(mapX(tx), mapZ(dims.touchZ));
    ctx.stroke();
  });

  // Halfway line
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(mapX(0), mapZ(-dims.touchZ));
  ctx.lineTo(mapX(0), mapZ(dims.touchZ));
  ctx.stroke();

  // 22m lines
  [-dims.line22X, dims.line22X].forEach(x22 => {
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(mapX(x22), mapZ(-dims.touchZ));
    ctx.lineTo(mapX(x22), mapZ(dims.touchZ));
    ctx.stroke();
  });

  // 10m dashed lines
  [-dims.line10X, dims.line10X].forEach(x10 => {
    ctx.save();
    ctx.setLineDash([22, 20]);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = 'rgba(242, 250, 239, 0.82)';
    ctx.beginPath();
    ctx.moveTo(mapX(x10), mapZ(-dims.touchZ));
    ctx.lineTo(mapX(x10), mapZ(dims.touchZ));
    ctx.stroke();
    ctx.restore();
  });

  // 5m lines parallel to Try Lines
  [-dims.line5X, dims.line5X].forEach(x5 => {
    ctx.save();
    ctx.setLineDash([14, 22]);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(242, 250, 239, 0.56)';
    ctx.beginPath();
    ctx.moveTo(mapX(x5), mapZ(-dims.touchZ));
    ctx.lineTo(mapX(x5), mapZ(dims.touchZ));
    ctx.stroke();
    ctx.restore();
  });

  // 5m & 15m lineout tramlines along touch
  const tram5 = Math.max(8, dims.touchZ - 5);
  const tram15 = Math.max(4, dims.touchZ - 14);
  [-tram5, -tram15, tram15, tram5].forEach(tz => {
    ctx.save();
    ctx.setLineDash([18, 26]);
    ctx.lineWidth = 3.8;
    ctx.strokeStyle = 'rgba(242, 250, 239, 0.6)';
    ctx.beginPath();
    ctx.moveTo(mapX(dims.leftTry), mapZ(tz));
    ctx.lineTo(mapX(dims.rightTry), mapZ(tz));
    ctx.stroke();
    ctx.restore();
  });

  // Painted Yardage Chalk Numerals on Pitch (22 · 10 · 50 · 10 · 22)
  const yardMarks: [number, string][] = [
    [-dims.line22X, '22'],
    [-dims.line10X, '10'],
    [0, '50'],
    [dims.line10X, '10'],
    [dims.line22X, '22']
  ];
  ctx.fillStyle = 'rgba(245, 252, 245, 0.72)';
  ctx.font = '900 34px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const markZ = Math.max(12, dims.touchZ - 9);
  yardMarks.forEach(([wx, label]) => {
    ctx.fillText(label, mapX(wx), mapZ(markZ));
    ctx.save();
    ctx.translate(mapX(wx), mapZ(-markZ));
    ctx.rotate(Math.PI);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  });

  // Centre circle & spot
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(mapX(0), mapZ(0), 60, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f2faef';
  ctx.beginPath();
  ctx.arc(mapX(0), mapZ(0), 11, 0, Math.PI * 2);
  ctx.fill();

  // Turf sponsor/league chalk stenciling
  ctx.font = '800 34px "Barlow Condensed", sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.textAlign = 'center';
  ctx.fillText('MALACHI RUGBY', mapX(0), mapZ(-Math.max(8, dims.touchZ * 0.36)));
  ctx.fillText('VUSANI · MRL', mapX(0), mapZ(Math.max(8, dims.touchZ * 0.36)));

  // Technical area chalk boxes on north touchline apron
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 3;
  const techZ1 = -(dims.touchZ + 3.8);
  const techZ2 = -(dims.touchZ + 1.2);
  ctx.strokeRect(mapX(-22 * xScale), mapZ(techZ1), mapX(-6 * xScale) - mapX(-22 * xScale), mapZ(techZ2) - mapZ(techZ1));
  ctx.strokeRect(mapX(6 * xScale), mapZ(techZ1), mapX(22 * xScale) - mapX(6 * xScale), mapZ(techZ2) - mapZ(techZ1));

  const colorTex = new THREE.CanvasTexture(canvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = Math.min(16, maxAnisotropy || 4);
  colorTex.needsUpdate = true;

  // Grass-blade micro bump texture (Linear / NoColorSpace)
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 512;
  const bctx = bCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 22000; i++) {
    bctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#585858';
    bctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 4);
  }
  const bumpTex = new THREE.CanvasTexture(bCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(16, 10);
  bumpTex.needsUpdate = true;

  return { colorTex, bumpTex, planeW, planeD };
}

function createJerseyNumberTexture(
  num: number,
  bgHex: string,
  fgHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle vertical jersey weave stripe
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(58, 0, 12, 128);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.font = '900 76px "Barlow Condensed", sans-serif';
  ctx.fillText(String(num), 67, 68);
  ctx.fillStyle = fgHex;
  ctx.fillText(String(num), 64, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTeamJerseyTexture(
  nation: Nation,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = nation.color;
  const trim = nation.trimColor === nation.color ? '#ffffff' : nation.trimColor;
  const pattern = nation.kitPattern || 'yoke';

  // Base fabric fill
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle athletic ribbed knit texture
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let x = 0; x < 256; x += 6) {
    ctx.fillRect(x, 0, 2, 256);
  }

  if (pattern === 'hoops') {
    // Classic rugby horizontal hoops
    ctx.fillStyle = trim;
    [36, 100, 164, 218].forEach(y => {
      ctx.fillRect(0, y, 256, 24);
    });
  } else if (pattern === 'sash') {
    // Diagonal sash wrap around torso UV
    ctx.save();
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(0, 24);
    ctx.lineTo(256, 186);
    ctx.lineTo(256, 232);
    ctx.lineTo(0, 70);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (pattern === 'chevron') {
    // V-chevron across chest & back
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.lineTo(128, 124);
    ctx.lineTo(256, 44);
    ctx.lineTo(256, 82);
    ctx.lineTo(128, 162);
    ctx.lineTo(0, 82);
    ctx.closePath();
    ctx.fill();

    // Signature 3-feature accent band for Rainbow Nation 26
    if (nation.id === 'rainbow_nation_26') {
      ctx.fillStyle = '#e63946';
      ctx.fillRect(0, 18, 256, 12);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(0, 32, 256, 10);
    }
  } else if (pattern === 'stripes') {
    // Vertical rugby stripes
    ctx.fillStyle = trim;
    [22, 86, 150, 214].forEach(x => {
      ctx.fillRect(x, 0, 22, 256);
    });
  } else {
    // Shoulder yoke & side athletic panels
    ctx.fillStyle = trim;
    ctx.fillRect(0, 0, 256, 42);
    ctx.fillRect(0, 118, 18, 138);
    ctx.fillRect(238, 118, 18, 138);
  }

  // Lower hem accent border
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 238, 256, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy || 4);
  tex.needsUpdate = true;
  return tex;
}

function createChestSponsorTexture(
  jerseyHex: string,
  badgeHex: string,
  textHex: string,
  label: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = jerseyHex;
  ctx.fillRect(0, 0, 256, 96);

  // Sponsor chest banner
  ctx.fillStyle = badgeHex;
  ctx.fillRect(14, 18, 228, 60);
  ctx.strokeStyle = textHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 20, 224, 56);

  ctx.fillStyle = textHex;
  ctx.font = '900 30px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.toUpperCase(), 128, 49);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRugbyBallTextures(maxAnisotropy: number): {
  colorTex: THREE.CanvasTexture;
  bumpTex: THREE.CanvasTexture;
} {
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 1024;
  cCanvas.height = 512;
  const ctx = cCanvas.getContext('2d')!;

  ctx.fillStyle = '#f5f1e6';
  ctx.fillRect(0, 0, cCanvas.width, cCanvas.height);

  const grad = ctx.createLinearGradient(0, 0, 0, cCanvas.height);
  grad.addColorStop(0, '#dbd2be');
  grad.addColorStop(0.18, '#f8f5ec');
  grad.addColorStop(0.5, '#f4efe3');
  grad.addColorStop(0.82, '#f8f5ec');
  grad.addColorStop(1, '#d8ceb8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cCanvas.width, cCanvas.height);

  ctx.fillStyle = 'rgba(130, 118, 96, 0.14)';
  for (let y = 16; y < cCanvas.height - 16; y += 10) {
    for (let x = 0; x < cCanvas.width; x += 10) {
      const jitter = ((x * 13 + y * 7) % 5) - 2;
      ctx.beginPath();
      ctx.arc(x + jitter, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#3a3228';
  ctx.lineWidth = 4;
  for (let p = 0; p < 4; p++) {
    const sx = (p / 4) * cCanvas.width;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, cCanvas.height);
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sx + 4, 24);
    ctx.lineTo(sx + 4, cCanvas.height - 24);
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = '#156d38';
  ctx.fillRect(0, 34, cCanvas.width, 32);
  ctx.fillRect(0, cCanvas.height - 66, cCanvas.width, 32);
  ctx.fillStyle = '#d4af37';
  ctx.fillRect(0, 68, cCanvas.width, 7);
  ctx.fillRect(0, cCanvas.height - 75, cCanvas.width, 7);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [0.125, 0.625].forEach(u => {
    ctx.fillStyle = '#104926';
    ctx.font = '900 32px "Barlow Condensed", sans-serif';
    ctx.fillText('MALACHI XV', u * cCanvas.width, cCanvas.height * 0.48);
    ctx.fillStyle = '#b4891e';
    ctx.font = '800 16px "Barlow Condensed", sans-serif';
    ctx.fillText('4D MATCH PRO', u * cCanvas.width, cCanvas.height * 0.57);
  });
  [0.375, 0.875].forEach(u => {
    ctx.fillStyle = '#112238';
    ctx.font = '900 28px "Barlow Condensed", sans-serif';
    ctx.fillText('VUSANI', u * cCanvas.width, cCanvas.height * 0.48);
    ctx.fillStyle = '#156d38';
    ctx.font = '800 15px "Barlow Condensed", sans-serif';
    ctx.fillText('FOUNDATION', u * cCanvas.width, cCanvas.height * 0.57);
  });

  const colorTex = new THREE.CanvasTexture(cCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.anisotropy = Math.min(8, maxAnisotropy || 4);
  colorTex.needsUpdate = true;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 256;
  const bctx = bCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, bCanvas.width, bCanvas.height);

  bctx.fillStyle = '#d8d8d8';
  for (let y = 8; y < bCanvas.height - 8; y += 6) {
    for (let x = 0; x < bCanvas.width; x += 6) {
      bctx.beginPath();
      bctx.arc(x + (y % 12) * 0.25, y, 1.6, 0, Math.PI * 2);
      bctx.fill();
    }
  }
  bctx.strokeStyle = '#202020';
  bctx.lineWidth = 4;
  for (let p = 0; p < 4; p++) {
    const sx = (p / 4) * bCanvas.width;
    bctx.beginPath();
    bctx.moveTo(sx, 0);
    bctx.lineTo(sx, bCanvas.height);
    bctx.stroke();
  }

  const bumpTex = new THREE.CanvasTexture(bCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.needsUpdate = true;

  return { colorTex, bumpTex };
}

export function buildStadiumScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  homeNation: Nation,
  awayNation: Nation,
  stadiumTier: StadiumTier = 'international',
  dims: FieldDimensions = buildFieldDimensions(50, 31)
): StadiumAssets {
  const disposables: { dispose: () => void }[] = [];
  const stadiumGroup = new THREE.Group();
  const cornerFlags: THREE.Mesh[] = [];

  // Extended surrounding turf / embankment apron
  const apronColor =
    stadiumTier === 'schoolboy'
      ? 0x15391e
      : stadiumTier === 'club_low'
      ? 0x112b19
      : 0x0b2113;
  const apronGeo = new THREE.PlaneGeometry(440, 320);
  const apronMat = new THREE.MeshStandardMaterial({
    color: apronColor,
    roughness: 0.94,
    metalness: 0.0
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;
  apron.receiveShadow = true;
  stadiumGroup.add(apron);
  disposables.push(apronGeo, apronMat);

  // Main playable pitch surface dynamically fitted to dims
  const { colorTex: pitchTex, bumpTex: pitchBumpTex, planeW, planeD } = createPitchTextures(
    renderer.capabilities.getMaxAnisotropy(),
    dims
  );
  const pitchGeo = new THREE.PlaneGeometry(planeW, planeD);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    bumpMap: pitchBumpTex,
    bumpScale: 0.045,
    roughness: 0.88,
    metalness: 0.02
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 0;
  pitchMesh.receiveShadow = true;
  stadiumGroup.add(pitchMesh);
  disposables.push(pitchTex, pitchBumpTex, pitchGeo, pitchMat);

  const sideSpan = (dims.deadBall + 2) * 2;
  const endSpan = (dims.touchZ + 2) * 2;
  const sideHoardZ = dims.touchZ + 2.8;
  const endHoardX = dims.deadBall + 2.8;

  // Perimeter Boundary Hoardings / Schoolboy Timber Rails
  const hoardCanvas = document.createElement('canvas');
  hoardCanvas.width = 2048;
  hoardCanvas.height = 96;
  const hctx = hoardCanvas.getContext('2d')!;
  const sponsorPanels =
    stadiumTier === 'schoolboy'
      ? [
          { label: 'SCHOOLS 1ST XV CHAMPIONSHIP', bg: '#164e2e', fg: '#f6d66a' },
          { label: 'MALACHI FOUNDATION YOUTH', bg: '#143b24', fg: '#65e58b' },
          { label: 'VUSANI SCHOLARSHIPS', bg: '#1b2b3d', fg: '#ffffff' },
          { label: 'FAIR PLAY · HONOUR · PRIDE', bg: '#26382b', fg: '#fde047' }
        ]
      : [
          { label: 'MALACHI FOUNDATION', bg: '#155c34', fg: '#65e58b' },
          { label: 'VUSANI HOLDINGS', bg: '#132033', fg: '#f6d66a' },
          { label: 'VUSANI BUSINESS', bg: '#0f2942', fg: '#38bdf8' },
          { label: 'RISE · WORK · BUILD', bg: '#1a2f22', fg: '#fde047' },
          { label: 'MALACHI RUGBY', bg: '#0d3b21', fg: '#ffffff' },
          { label: 'MALACHI FOUNDATION', bg: '#155c34', fg: '#65e58b' },
          { label: 'VUSANI HOLDINGS', bg: '#132033', fg: '#f6d66a' },
          { label: 'BUILD · RISE · WORK', bg: '#27272a', fg: '#a7f3d0' }
        ];
  const pw = hoardCanvas.width / sponsorPanels.length;
  sponsorPanels.forEach((sp, i) => {
    hctx.fillStyle = sp.bg;
    hctx.fillRect(i * pw, 0, pw, hoardCanvas.height);
    hctx.strokeStyle = 'rgba(255,255,255,0.22)';
    hctx.lineWidth = 3;
    hctx.strokeRect(i * pw + 1.5, 1.5, pw - 3, hoardCanvas.height - 3);
    hctx.fillStyle = sp.fg;
    hctx.font = '800 22px "Barlow Condensed", sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.fillText(sp.label, i * pw + pw / 2, hoardCanvas.height / 2);
  });
  const hoardTex = new THREE.CanvasTexture(hoardCanvas);
  hoardTex.colorSpace = THREE.SRGBColorSpace;
  hoardTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);
  hoardTex.needsUpdate = true;

  const hoardMatHome = new THREE.MeshStandardMaterial({
    color: new THREE.Color(homeNation.color),
    roughness: 0.55,
    metalness: 0.1
  });
  const hoardMatAway = new THREE.MeshStandardMaterial({
    color: new THREE.Color(awayNation.color),
    roughness: 0.55,
    metalness: 0.1
  });
  const hoardMatDark = new THREE.MeshStandardMaterial({
    map: hoardTex,
    roughness: 0.48,
    metalness: 0.08
  });
  const hoardHeight = stadiumTier === 'schoolboy' ? 0.72 : stadiumTier === 'club_low' ? 0.95 : 1.25;
  const sideHoardGeo = new THREE.BoxGeometry(sideSpan, hoardHeight, 0.42);
  const endHoardGeo = new THREE.BoxGeometry(0.42, hoardHeight, endSpan);
  disposables.push(hoardTex, hoardMatHome, hoardMatAway, hoardMatDark, sideHoardGeo, endHoardGeo);

  const northHoard = new THREE.Mesh(sideHoardGeo, hoardMatDark);
  northHoard.position.set(0, hoardHeight / 2, -sideHoardZ);
  const southHoard = new THREE.Mesh(sideHoardGeo, hoardMatDark);
  southHoard.position.set(0, hoardHeight / 2, sideHoardZ);
  const westHoard = new THREE.Mesh(endHoardGeo, hoardMatHome);
  westHoard.position.set(-endHoardX, hoardHeight / 2, 0);
  const eastHoard = new THREE.Mesh(endHoardGeo, hoardMatAway);
  eastHoard.position.set(endHoardX, hoardHeight / 2, 0);
  stadiumGroup.add(northHoard, southHoard, westHoard, eastHoard);

  // Technical Dugouts & Substitutes Benches
  const benchGeo = new THREE.BoxGeometry(10.5, 0.52, 1.15);
  const shelterBackGeo = new THREE.BoxGeometry(11.0, 2.1, 0.18);
  const shelterRoofGeo = new THREE.BoxGeometry(11.0, 0.15, 2.1);
  const shelterMat = new THREE.MeshStandardMaterial({
    color: stadiumTier === 'schoolboy' ? 0x563922 : 0x1e2c24,
    roughness: 0.55,
    metalness: stadiumTier === 'schoolboy' ? 0.1 : 0.4
  });
  const roofGlassMat = new THREE.MeshStandardMaterial({
    color: 0x9bd7b2,
    transparent: true,
    opacity: 0.35,
    roughness: 0.2
  });
  disposables.push(benchGeo, shelterBackGeo, shelterRoofGeo, shelterMat, roofGlassMat);

  const benchX = Math.max(10, dims.halfLength * 0.28);
  [-benchX, benchX].forEach((bx, idx) => {
    const benchMat = idx === 0 ? hoardMatHome : hoardMatAway;
    const bench = new THREE.Mesh(benchGeo, benchMat);
    bench.position.set(bx, 0.32, -(sideHoardZ + 1.8));
    stadiumGroup.add(bench);
    if (stadiumTier !== 'schoolboy') {
      const back = new THREE.Mesh(shelterBackGeo, shelterMat);
      back.position.set(bx, 1.05, -(sideHoardZ + 2.7));
      const roof = new THREE.Mesh(shelterRoofGeo, roofGlassMat);
      roof.position.set(bx, 2.15, -(sideHoardZ + 1.7));
      stadiumGroup.add(back, roof);
    }
  });

  // H-Shaped Goalposts at both Try Lines with wrapped sponsor pads
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7f5,
    roughness: 0.28,
    metalness: 0.25
  });
  const padMatHome = new THREE.MeshStandardMaterial({
    color: new THREE.Color(homeNation.color),
    roughness: 0.65
  });
  const padMatAway = new THREE.MeshStandardMaterial({
    color: new THREE.Color(awayNation.color),
    roughness: 0.65
  });
  const padTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf6d66a,
    roughness: 0.5
  });
  const postHeight = stadiumTier === 'schoolboy' ? 9.2 : 11.2;
  const uprightGeo = new THREE.CylinderGeometry(0.11, 0.13, postHeight, 12);
  const crossbarGeo = new THREE.CylinderGeometry(0.1, 0.1, 5.8, 12);
  const padGeo = new THREE.CylinderGeometry(0.26, 0.27, 1.85, 12);
  const padBandGeo = new THREE.CylinderGeometry(0.275, 0.275, 0.24, 12);
  disposables.push(
    postMat,
    padMatHome,
    padMatAway,
    padTrimMat,
    uprightGeo,
    crossbarGeo,
    padGeo,
    padBandGeo
  );

  [dims.leftTry, dims.rightTry].forEach((tx, idx) => {
    const postGroup = new THREE.Group();
    postGroup.position.set(tx, 0, 0);
    const padMat = idx === 0 ? padMatHome : padMatAway;

    [-2.8, 2.8].forEach(pz => {
      const upright = new THREE.Mesh(uprightGeo, postMat);
      upright.position.set(0, postHeight / 2, pz);
      upright.castShadow = true;
      postGroup.add(upright);

      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(0, 0.92, pz);
      pad.castShadow = true;
      postGroup.add(pad);

      const padBand = new THREE.Mesh(padBandGeo, padTrimMat);
      padBand.position.set(0, 1.25, pz);
      postGroup.add(padBand);
    });

    const crossbar = new THREE.Mesh(crossbarGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(0, 3.0, 0);
    crossbar.castShadow = true;
    postGroup.add(crossbar);

    stadiumGroup.add(postGroup);
  });

  // 4 Corner Flags with Weighted Bases
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.55, 8);
  const flagBaseGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.12, 10);
  const flagGeo = new THREE.PlaneGeometry(0.58, 0.38);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x11181c, roughness: 0.7 });
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xe53935,
    roughness: 0.65,
    side: THREE.DoubleSide
  });
  disposables.push(poleGeo, flagBaseGeo, flagGeo, poleMat, baseMat, flagMat);

  [
    [dims.leftTry, -dims.touchZ],
    [dims.leftTry, dims.touchZ],
    [dims.rightTry, -dims.touchZ],
    [dims.rightTry, dims.touchZ]
  ].forEach(([fx, fz]) => {
    const fBase = new THREE.Mesh(flagBaseGeo, baseMat);
    fBase.position.set(fx, 0.06, fz);
    stadiumGroup.add(fBase);

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(fx, 0.78, fz);
    stadiumGroup.add(pole);

    const cloth = new THREE.Mesh(flagGeo, flagMat);
    cloth.position.set(fx + 0.29, 1.36, fz);
    stadiumGroup.add(cloth);
    cornerFlags.push(cloth);
  });

  // Differentiated Stadium Architecture by Level
  const concreteMat = new THREE.MeshStandardMaterial({
    color: stadiumTier === 'schoolboy' ? 0x4f3622 : 0x1b2b22,
    roughness: 0.88,
    metalness: 0.05
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: stadiumTier === 'schoolboy' ? 0x7c2d12 : 0x122219,
    roughness: 0.5,
    metalness: stadiumTier === 'schoolboy' ? 0.15 : 0.35
  });
  disposables.push(concreteMat, roofMat);

  const standSpanX = dims.deadBall * 1.92;
  const standSpanZ = dims.touchZ * 1.95;
  const sideStandBaseZ = sideHoardZ + 5.2;
  const endStandBaseX = endHoardX + 5.2;

  if (stadiumTier === 'schoolboy') {
    // Grass embankments + Heritage Timber Pavilion on North Touchline + Perimeter Trees
    const bermMat = new THREE.MeshStandardMaterial({ color: 0x1f572b, roughness: 0.95 });
    const bermGeo = new THREE.BoxGeometry(standSpanX, 1.3, 6.5);
    const pavilionGeo = new THREE.BoxGeometry(36, 4.2, 7.5);
    const pavilionRoofGeo = new THREE.BoxGeometry(38, 0.65, 9.2);
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.45, 4.2, 7);
    const canopyGeo = new THREE.SphereGeometry(2.6, 8, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b321c, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x1b5e2c, roughness: 0.85 });
    disposables.push(bermMat, bermGeo, pavilionGeo, pavilionRoofGeo, trunkGeo, canopyGeo, trunkMat, leafMat);

    // Heritage Timber Pavilion (North)
    const pav = new THREE.Mesh(pavilionGeo, concreteMat);
    pav.position.set(0, 2.1, -(sideStandBaseZ + 2.5));
    const pavRoof = new THREE.Mesh(pavilionRoofGeo, roofMat);
    pavRoof.position.set(0, 4.7, -(sideStandBaseZ + 2.2));
    pavRoof.rotation.x = 0.16;
    stadiumGroup.add(pav, pavRoof);

    // Grass bank (South)
    const berm = new THREE.Mesh(bermGeo, bermMat);
    berm.position.set(0, 0.65, sideStandBaseZ + 1.5);
    stadiumGroup.add(berm);

    // Perimeter campus trees around outer oval
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2;
      const tx = Math.cos(angle) * (dims.deadBall + 18);
      const tz = Math.sin(angle) * (dims.touchZ + 16);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(tx, 2.1, tz);
      const canopy = new THREE.Mesh(canopyGeo, leafMat);
      canopy.position.set(tx, 5.2, tz);
      stadiumGroup.add(trunk, canopy);
    }
  } else {
    const sideTiers = stadiumTier === 'club_low' ? 1 : stadiumTier === 'club_premier' ? 2 : 3;
    const endTiers = stadiumTier === 'club_low' ? 0 : stadiumTier === 'club_premier' ? 1 : 2;
    const tierGeoSide = new THREE.BoxGeometry(standSpanX, 2.4, 5.6);
    const roofGeoSide = new THREE.BoxGeometry(standSpanX + 2, 0.7, stadiumTier === 'club_low' ? 8 : 13);
    const tierGeoEnd = new THREE.BoxGeometry(5.6, 2.4, standSpanZ);
    disposables.push(tierGeoSide, roofGeoSide, tierGeoEnd);

    [-1, 1].forEach(side => {
      for (let t = 0; t < sideTiers; t++) {
        const tier = new THREE.Mesh(tierGeoSide, concreteMat);
        tier.position.set(0, 1.2 + t * 2.2, side * (sideStandBaseZ + t * 4.4));
        tier.receiveShadow = true;
        stadiumGroup.add(tier);
      }
      // Roof canopy: North only for club_low, both sides for premier & international
      if (stadiumTier !== 'club_low' || side === -1) {
        const roof = new THREE.Mesh(roofGeoSide, roofMat);
        roof.position.set(
          0,
          4.2 + sideTiers * 2.4,
          side * (sideStandBaseZ + Math.max(0, sideTiers - 1) * 4.2 + 2.2)
        );
        roof.rotation.x = side * -0.14;
        stadiumGroup.add(roof);
      }
    });

    if (endTiers > 0) {
      [-1, 1].forEach(end => {
        for (let t = 0; t < endTiers; t++) {
          const tier = new THREE.Mesh(tierGeoEnd, concreteMat);
          tier.position.set(end * (endStandBaseX + t * 4.5), 1.2 + t * 2.2, 0);
          stadiumGroup.add(tier);
        }
      });
    }
  }

  // Instanced Stadium Crowd (scaled cleanly by tier)
  const crowdGeo = new THREE.BoxGeometry(0.78, 0.98, 0.78);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05 });
  const crowdCount =
    stadiumTier === 'schoolboy'
      ? 110
      : stadiumTier === 'club_low'
      ? 180
      : stadiumTier === 'club_premier'
      ? 310
      : 440;
  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();
  const palette = [
    new THREE.Color(homeNation.color),
    new THREE.Color(awayNation.color),
    new THREE.Color('#f4f6f4'),
    new THREE.Color('#2c4b37'),
    new THREE.Color('#f6d66a')
  ];
  const maxSideTiers =
    stadiumTier === 'schoolboy' ? 1 : stadiumTier === 'club_low' ? 1 : stadiumTier === 'club_premier' ? 2 : 3;
  const maxEndTiers =
    stadiumTier === 'club_premier' ? 1 : stadiumTier === 'international' ? 2 : 0;

  for (let i = 0; i < crowdCount; i++) {
    const isSide = maxEndTiers === 0 || i < Math.floor(crowdCount * 0.74);
    if (isSide) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(Math.random() * maxSideTiers);
      const xRange = stadiumTier === 'schoolboy' && side === -1 ? 34 : standSpanX * 0.92;
      dummy.position.set(
        (Math.random() - 0.5) * xRange,
        stadiumTier === 'schoolboy' ? (side === -1 ? 2.4 : 1.5) : 2.7 + tier * 2.2,
        side * (sideStandBaseZ - 0.5 + tier * 4.4 + (Math.random() - 0.5) * 1.8)
      );
    } else {
      const end = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(Math.random() * maxEndTiers);
      dummy.position.set(
        end * (endStandBaseX - 0.5 + tier * 4.5 + (Math.random() - 0.5) * 1.8),
        2.7 + tier * 2.2,
        (Math.random() - 0.5) * (standSpanZ * 0.88)
      );
    }
    const sc = 0.85 + Math.random() * 0.35;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);
    cColor.copy(palette[i % palette.length]);
    crowdMesh.setColorAt(i, cColor);
  }
  crowdMesh.computeBoundingSphere();
  stadiumGroup.add(crowdMesh);
  disposables.push(crowdGeo, crowdMat);

  // Floodlight Towers (height & lamp density scale with StadiumTier)
  const mastHeight =
    stadiumTier === 'schoolboy'
      ? 14
      : stadiumTier === 'club_low'
      ? 18
      : stadiumTier === 'club_premier'
      ? 24
      : 30;
  const mastGeo = new THREE.CylinderGeometry(0.42, 0.72, mastHeight, 8);
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x324038, metalness: 0.65, roughness: 0.35 });
  const headFrameGeo = new THREE.BoxGeometry(stadiumTier === 'international' ? 5.6 : 4.2, 2.3, 0.52);
  const bulbGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 10);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
  const beamGeo = new THREE.ConeGeometry(16, 68, 16, 1, true);
  beamGeo.translate(0, -34, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xdff2ff,
    transparent: true,
    opacity: stadiumTier === 'schoolboy' ? 0.025 : 0.045,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const floodlightBeams: THREE.Mesh[] = [];
  disposables.push(mastGeo, mastMat, headFrameGeo, bulbGeo, bulbMat, beamGeo, beamMat);

  const mastX = dims.deadBall + 6;
  const mastZ = dims.touchZ + 11;
  [
    [-mastX, -mastZ],
    [mastX, -mastZ],
    [-mastX, mastZ],
    [mastX, mastZ]
  ].forEach(([tx, tz]) => {
    const mast = new THREE.Mesh(mastGeo, mastMat);
    mast.position.set(tx, mastHeight / 2, tz);
    stadiumGroup.add(mast);

    const headGroup = new THREE.Group();
    headGroup.position.set(tx, mastHeight + 0.2, tz);
    headGroup.lookAt(0, 0, 0);

    const frame = new THREE.Mesh(headFrameGeo, mastMat);
    headGroup.add(frame);

    const rows = stadiumTier === 'schoolboy' ? 1 : 2;
    const cols = stadiumTier === 'international' ? 3 : 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.rotation.x = Math.PI / 2;
        bulb.position.set((c - (cols - 1) / 2) * 1.45, (r - (rows - 1) / 2) * 1.0, 0.32);
        headGroup.add(bulb);
      }
    }

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 0, 0.4);
    headGroup.add(beam);
    floodlightBeams.push(beam);

    stadiumGroup.add(headGroup);
  });

  // 4D Realism Composite Rugby Ball
  const ballGroup = new THREE.Group();
  const ballMesh = new THREE.Group();

  const ballLenHalf = 0.44;
  const ballBelly = 0.255;
  const lathePts: THREE.Vector2[] = [];
  const profileSteps = 22;
  for (let i = 0; i <= profileSteps; i++) {
    const t = (i / profileSteps) * Math.PI;
    const r = Math.max(0.002, ballBelly * Math.pow(Math.sin(t), 0.78));
    const y = -Math.cos(t) * ballLenHalf;
    lathePts.push(new THREE.Vector2(r, y));
  }
  const ballCoreGeo = new THREE.LatheGeometry(lathePts, 28);
  ballCoreGeo.rotateZ(-Math.PI / 2);

  const { colorTex: ballColorTex, bumpTex: ballBumpTex } = createRugbyBallTextures(
    renderer.capabilities.getMaxAnisotropy()
  );
  const ballLeatherMat = new THREE.MeshPhysicalMaterial({
    map: ballColorTex,
    bumpMap: ballBumpTex,
    bumpScale: 0.018,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.35,
    clearcoatRoughness: 0.32,
    sheen: 0.2
  });
  const ballCore = new THREE.Mesh(ballCoreGeo, ballLeatherMat);
  ballCore.castShadow = true;

  const laceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.05 });
  const spineGeo = new THREE.BoxGeometry(0.24, 0.018, 0.024);
  const crossLaceGeo = new THREE.BoxGeometry(0.016, 0.018, 0.068);
  const spineMesh = new THREE.Mesh(spineGeo, laceMat);
  spineMesh.position.set(0, ballBelly + 0.004, 0);
  ballMesh.add(ballCore, spineMesh);

  for (let l = 0; l < 6; l++) {
    const cross = new THREE.Mesh(crossLaceGeo, laceMat);
    cross.position.set(-0.095 + l * 0.038, ballBelly + 0.006, 0);
    ballMesh.add(cross);
  }

  ballGroup.add(ballMesh);

  // Kicking Tee Mesh (visible during KICKOFF and CONVERSION)
  const teeGeo = new THREE.CylinderGeometry(0.18, 0.26, 0.19, 14);
  const teeMat = new THREE.MeshStandardMaterial({
    color: 0xf6d66a,
    roughness: 0.38,
    metalness: 0.15
  });
  const teeMesh = new THREE.Mesh(teeGeo, teeMat);
  teeMesh.position.set(0, 0.095, 0);
  teeMesh.visible = false;
  teeMesh.castShadow = true;
  stadiumGroup.add(teeMesh);
  disposables.push(teeGeo, teeMat);

  const ballTrail: THREE.Mesh[] = [];
  const trailGeo = new THREE.SphereGeometry(0.16, 10, 8);
  disposables.push(trailGeo);
  for (let i = 0; i < 14; i++) {
    const trailMat = new THREE.MeshBasicMaterial({
      color: i < 5 ? 0xf6d66a : 0x65e58b,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const trailDot = new THREE.Mesh(trailGeo, trailMat);
    trailDot.visible = false;
    stadiumGroup.add(trailDot);
    ballTrail.push(trailDot);
    disposables.push(trailMat);
  }

  const shadowGeo = new THREE.CircleGeometry(0.48, 14);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.35,
    depthWrite: false
  });
  const ballShadow = new THREE.Mesh(shadowGeo, shadowMat);
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.025;
  stadiumGroup.add(ballGroup, ballShadow);
  disposables.push(
    ballCoreGeo,
    ballColorTex,
    ballBumpTex,
    ballLeatherMat,
    laceMat,
    spineGeo,
    crossLaceGeo,
    shadowGeo,
    shadowMat
  );

  // Tactical 3D Field Structure Lines (Offside Line & Gain Line)
  const tacLineGeo = new THREE.PlaneGeometry(0.36, dims.touchZ * 2);
  const offsideMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.62,
    depthWrite: false
  });
  const offsideLineMesh = new THREE.Mesh(tacLineGeo, offsideMat);
  offsideLineMesh.rotation.x = -Math.PI / 2;
  offsideLineMesh.position.y = 0.032;
  offsideLineMesh.visible = false;

  const gainMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.36,
    depthWrite: false
  });
  const gainLineMesh = new THREE.Mesh(tacLineGeo, gainMat);
  gainLineMesh.rotation.x = -Math.PI / 2;
  gainLineMesh.position.y = 0.028;
  gainLineMesh.visible = false;

  stadiumGroup.add(offsideLineMesh, gainLineMesh);
  disposables.push(tacLineGeo, offsideMat, gainMat);

  scene.add(stadiumGroup);
  return {
    stadiumGroup,
    cornerFlags,
    ballGroup,
    ballMesh,
    ballShadow,
    ballTrail,
    teeMesh,
    offsideLineMesh,
    gainLineMesh,
    bulbMat,
    floodlightBeams,
    disposables
  };
}

export interface SharedPlayerGeometries {
  torsoGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
  shortsGeo: THREE.BufferGeometry;
  thighGeo: THREE.BufferGeometry;
  sockGeo: THREE.BufferGeometry;
  bootGeo: THREE.BufferGeometry;
  sleeveGeo: THREE.BufferGeometry;
  forearmGeo: THREE.BufferGeometry;
  neckGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  numberPlaneGeo: THREE.BufferGeometry;
  chestPlaneGeo: THREE.BufferGeometry;
  ringGeo: THREE.RingGeometry;
  shadowGeo: THREE.CircleGeometry;
  markerGeo: THREE.ConeGeometry;
}

export function createPlayerRig(
  nation: Nation,
  sharedGeos: SharedPlayerGeometries,
  disposables: { dispose: () => void }[],
  playerSeed = 0,
  sponsor?: SponsorInfo,
  playerNumber = 1,
  teamJerseyTex?: THREE.CanvasTexture
): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jerseyMat = new THREE.MeshStandardMaterial({
    color: teamJerseyTex ? new THREE.Color(0xffffff) : new THREE.Color(nation.color),
    map: teamJerseyTex || null,
    roughness: 0.66,
    metalness: 0.05
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(nation.trimColor),
    roughness: 0.42,
    metalness: 0.14
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(nation.shortsColor),
    roughness: 0.78
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.45,
    metalness: 0.15
  });
  const skinPalette = [0x8d5524, 0x6b3e1b, 0xa86c3e, 0x522e14, 0xc68642];
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinPalette[playerSeed % skinPalette.length],
    roughness: 0.62
  });
  const hairPalette = [0x141414, 0x1f1712, 0x2b1d14, 0x111111, 0x422616, 0xd4ad52];
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairPalette[(playerSeed * 3) % hairPalette.length],
    roughness: 0.78
  });

  // Real printed Back Jersey Number (1-15) & Front Chest Sponsor Logo
  const numTex = createJerseyNumberTexture(
    playerNumber,
    nation.color,
    nation.trimColor === nation.color ? '#ffffff' : nation.trimColor
  );
  const backNumMat = new THREE.MeshStandardMaterial({
    map: numTex,
    roughness: 0.65,
    metalness: 0.04
  });

  const chestTex = createChestSponsorTexture(
    nation.color,
    sponsor?.badgeColor || '#155c34',
    sponsor?.textColor || '#f6d66a',
    sponsor?.shortName || 'MALACHI'
  );
  const chestPrintMat = new THREE.MeshStandardMaterial({
    map: chestTex,
    roughness: 0.55,
    metalness: 0.06
  });

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffe16a,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xf6d66a });

  disposables.push(
    jerseyMat,
    trimMat,
    shortsMat,
    bootMat,
    skinMat,
    hairMat,
    numTex,
    backNumMat,
    chestTex,
    chestPrintMat,
    ringMat,
    shadowMat,
    markerMat
  );

  // Sculpted Shorts Waist + Tapered Athletic Torso + Collar Yoke
  const shortsWaist = new THREE.Mesh(sharedGeos.shortsGeo, shortsMat);
  shortsWaist.position.set(0, 0.84, 0);
  shortsWaist.scale.set(1.02, 1, 0.78);
  shortsWaist.castShadow = true;

  const torso = new THREE.Mesh(sharedGeos.torsoGeo, jerseyMat);
  torso.position.set(0, 1.32, 0);
  torso.scale.set(1.05, 1, 0.74);
  torso.castShadow = true;

  const trim = new THREE.Mesh(sharedGeos.trimGeo, trimMat);
  trim.position.set(0, 1.66, 0);
  trim.scale.set(1.06, 1, 0.76);

  // Chest Sponsor Graphic (+Z front) & Back Jersey Number (-Z back)
  const chestPrint = new THREE.Mesh(sharedGeos.chestPlaneGeo, chestPrintMat);
  chestPrint.position.set(0, 1.36, 0.295);
  chestPrint.rotation.x = -0.08;

  const backNumber = new THREE.Mesh(sharedGeos.numberPlaneGeo, backNumMat);
  backNumber.position.set(0, 1.35, -0.295);
  backNumber.rotation.y = Math.PI;
  backNumber.rotation.x = 0.08;

  // Articulated Hip-Pivoted Legs (Shorts Thigh + Knee-High Team Socks + Rugby Boots)
  const buildLeg = (sideX: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(sideX, 0.86, 0);

    const thigh = new THREE.Mesh(sharedGeos.thighGeo, shortsMat);
    thigh.position.set(0, -0.2, 0);
    thigh.castShadow = true;

    const sock = new THREE.Mesh(sharedGeos.sockGeo, trimMat);
    sock.position.set(0, -0.54, 0);
    sock.castShadow = true;

    const boot = new THREE.Mesh(sharedGeos.bootGeo, bootMat);
    boot.position.set(0, -0.8, 0.05);
    boot.castShadow = true;

    legGroup.add(thigh, sock, boot);
    return legGroup;
  };
  const leftLeg = buildLeg(-0.19);
  const rightLeg = buildLeg(0.19);

  // Articulated Shoulder-Pivoted Arms (Jersey Short Sleeve + Forearm/Hand)
  const buildArm = (sideX: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(sideX, 1.64, 0);

    const sleeve = new THREE.Mesh(sharedGeos.sleeveGeo, jerseyMat);
    sleeve.position.set(0, -0.11, 0);
    sleeve.castShadow = true;

    const forearm = new THREE.Mesh(sharedGeos.forearmGeo, skinMat);
    forearm.position.set(0, -0.39, 0);
    forearm.castShadow = true;

    armGroup.add(sleeve, forearm);
    return armGroup;
  };
  const leftArm = buildArm(-0.48);
  const rightArm = buildArm(0.48);

  // Neck & Smooth Athletic Head
  const neck = new THREE.Mesh(sharedGeos.neckGeo, skinMat);
  neck.position.set(0, 1.81, 0);

  const head = new THREE.Mesh(sharedGeos.headGeo, skinMat);
  head.position.set(0, 2.04, 0);
  head.castShadow = true;

  // Varied 3D Hairstyles (7 distinct athletic styles fitted to sculpted head) + Scrum Cap for #2/#4/#7 forwards
  const hasScrumCap = playerNumber === 2 || playerNumber === 4 || playerNumber === 7;
  if (hasScrumCap) {
    const capGeo = new THREE.SphereGeometry(0.275, 14, 10);
    const strapGeo = new THREE.CylinderGeometry(0.265, 0.265, 0.09, 12);
    disposables.push(capGeo, strapGeo);
    const capMat = playerNumber === 4 ? trimMat : shortsMat;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(0, 2.09, -0.015);
    cap.scale.set(1.03, 0.92, 1.05);
    cap.castShadow = true;
    const earBand = new THREE.Mesh(strapGeo, trimMat);
    earBand.position.set(0, 2.02, 0);
    body.add(cap, earBand);
  } else {
    const hairStyle = playerSeed % 7;
    if (hairStyle === 0) {
      const fadeGeo = new THREE.CylinderGeometry(0.24, 0.255, 0.14, 12);
      disposables.push(fadeGeo);
      const fade = new THREE.Mesh(fadeGeo, hairMat);
      fade.position.set(0, 2.22, -0.02);
      body.add(fade);
    } else if (hairStyle === 1) {
      const afroGeo = new THREE.SphereGeometry(0.33, 12, 10);
      disposables.push(afroGeo);
      const afro = new THREE.Mesh(afroGeo, hairMat);
      afro.position.set(0, 2.15, -0.04);
      afro.castShadow = true;
      body.add(afro);
    } else if (hairStyle === 2) {
      const topGeo = new THREE.SphereGeometry(0.25, 10, 8);
      const locGeo = new THREE.CylinderGeometry(0.045, 0.036, 0.34, 6);
      disposables.push(topGeo, locGeo);
      const top = new THREE.Mesh(topGeo, hairMat);
      top.position.set(0, 2.16, -0.03);
      top.scale.set(1, 0.65, 1);
      body.add(top);
      [-0.19, -0.07, 0.07, 0.19].forEach(lx => {
        const loc = new THREE.Mesh(locGeo, hairMat);
        loc.position.set(lx, 2.02, -0.22);
        loc.rotation.x = 0.28;
        body.add(loc);
      });
    } else if (hairStyle === 3) {
      const hawkGeo = new THREE.BoxGeometry(0.11, 0.21, 0.44);
      disposables.push(hawkGeo);
      const hawk = new THREE.Mesh(hawkGeo, hairMat);
      hawk.position.set(0, 2.25, -0.01);
      body.add(hawk);
    } else if (hairStyle === 4) {
      const rowGeo = new THREE.CapsuleGeometry(0.045, 0.34, 4, 6);
      disposables.push(rowGeo);
      [-0.13, 0, 0.13].forEach(rx => {
        const row = new THREE.Mesh(rowGeo, hairMat);
        row.rotation.x = Math.PI / 2;
        row.position.set(rx, 2.24, -0.02);
        body.add(row);
      });
    } else if (hairStyle === 5) {
      const hiGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.22, 10);
      disposables.push(hiGeo);
      const hi = new THREE.Mesh(hiGeo, hairMat);
      hi.position.set(0, 2.26, -0.02);
      body.add(hi);
    } else {
      const curlGeo = new THREE.SphereGeometry(0.29, 10, 8);
      const bandGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.07, 14);
      disposables.push(curlGeo, bandGeo);
      const curl = new THREE.Mesh(curlGeo, hairMat);
      curl.position.set(0, 2.19, -0.02);
      const band = new THREE.Mesh(bandGeo, trimMat);
      band.position.set(0, 2.12, 0);
      body.add(curl, band);
    }
  }

  // Distinct Forwards (#1-#8) vs Backs (#9-#15) Athletic Physique
  if (playerNumber <= 3) {
    // Front Row Props & Hooker: broad, dense, powerful low-center-of-gravity builds
    body.scale.set(playerNumber === 2 ? 1.15 : 1.21, 0.99, playerNumber === 2 ? 1.13 : 1.18);
  } else if (playerNumber <= 5) {
    // Second Row Locks: tall, heavy lineout towers
    body.scale.set(1.14, 1.09, 1.12);
  } else if (playerNumber <= 8) {
    // Loose Forwards (#6-#8): muscular, athletic ball-carriers
    body.scale.set(1.10, 1.04, 1.08);
  } else if (playerNumber <= 10) {
    // Halfbacks (#9-#10): compact, nimble playmakers
    body.scale.set(0.89, 0.95, 0.90);
  } else if (playerNumber === 12 || playerNumber === 13) {
    // Midfield Centres (#12-#13): balanced crash & step athletes
    body.scale.set(0.99, 1.0, 0.98);
  } else {
    // Outside Backs (#11, #14, #15): lean, streamlined sprinters
    body.scale.set(0.91, 1.0, 0.90);
  }

  body.add(
    shortsWaist,
    torso,
    trim,
    chestPrint,
    backNumber,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    neck,
    head
  );

  // Ground shadow + foot indicator ring + ball carrier marker
  const shadow = new THREE.Mesh(sharedGeos.shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;

  const ring = new THREE.Mesh(sharedGeos.ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;

  const carrierMarker = new THREE.Mesh(sharedGeos.markerGeo, markerMat);
  carrierMarker.rotation.x = Math.PI;
  carrierMarker.position.set(0, 2.8, 0);
  carrierMarker.visible = false;

  root.add(shadow, ring, carrierMarker);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    jerseyMat,
    ring,
    ringMat,
    shadow,
    carrierMarker
  };
}

export function createRefereeRig(
  sharedGeos: SharedPlayerGeometries,
  disposables: { dispose: () => void }[]
): RefereeRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const refJerseyMat = new THREE.MeshStandardMaterial({
    color: 0xeaff29,
    emissive: 0x333c00,
    emissiveIntensity: 0.22,
    roughness: 0.55,
    metalness: 0.08
  });
  const blackMat = new THREE.MeshStandardMaterial({
    color: 0x11181c,
    roughness: 0.78
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xa16a43,
    roughness: 0.62
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.3,
    depthWrite: false
  });
  disposables.push(refJerseyMat, blackMat, skinMat, shadowMat);

  const shortsWaist = new THREE.Mesh(sharedGeos.shortsGeo, blackMat);
  shortsWaist.position.set(0, 0.84, 0);
  shortsWaist.scale.set(0.96, 1, 0.74);

  const torso = new THREE.Mesh(sharedGeos.torsoGeo, refJerseyMat);
  torso.position.set(0, 1.32, 0);
  torso.scale.set(0.95, 1, 0.7);
  torso.castShadow = true;

  const trim = new THREE.Mesh(sharedGeos.trimGeo, blackMat);
  trim.position.set(0, 1.66, 0);
  trim.scale.set(0.96, 1, 0.72);

  const buildRefLeg = (sideX: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(sideX, 0.86, 0);
    const thigh = new THREE.Mesh(sharedGeos.thighGeo, blackMat);
    thigh.position.set(0, -0.2, 0);
    const sock = new THREE.Mesh(sharedGeos.sockGeo, blackMat);
    sock.position.set(0, -0.54, 0);
    const boot = new THREE.Mesh(sharedGeos.bootGeo, blackMat);
    boot.position.set(0, -0.8, 0.05);
    legGroup.add(thigh, sock, boot);
    return legGroup;
  };
  const leftLeg = buildRefLeg(-0.18);
  const rightLeg = buildRefLeg(0.18);

  const buildRefArm = (sideX: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(sideX, 1.64, 0);
    const sleeve = new THREE.Mesh(sharedGeos.sleeveGeo, refJerseyMat);
    sleeve.position.set(0, -0.11, 0);
    const forearm = new THREE.Mesh(sharedGeos.forearmGeo, skinMat);
    forearm.position.set(0, -0.39, 0);
    armGroup.add(sleeve, forearm);
    return armGroup;
  };
  const leftArm = buildRefArm(-0.44);
  const rightArm = buildRefArm(0.44);

  const neck = new THREE.Mesh(sharedGeos.neckGeo, skinMat);
  neck.position.set(0, 1.81, 0);

  const head = new THREE.Mesh(sharedGeos.headGeo, skinMat);
  head.position.set(0, 2.04, 0);
  head.castShadow = true;

  body.add(shortsWaist, torso, trim, leftLeg, rightLeg, leftArm, rightArm, neck, head);

  const shadow = new THREE.Mesh(sharedGeos.shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    shadow
  };
}


