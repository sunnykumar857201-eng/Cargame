import * as THREE from 'three';

function configureColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 4-lane highway asphalt texture with realistic aggregate grain,
 * subtle tire wear tracks, solid shoulder lines, and dashed lane dividers.
 */
export function createHighwayTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base dark asphalt
  ctx.fillStyle = '#1f242d';
  ctx.fillRect(0, 0, w, h);

  // Subtle asphalt aggregate noise
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const v = 26 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle dark tire-wear tracks in the 4 lane centers
  const laneCenters = [w * 0.145, w * 0.382, w * 0.618, w * 0.855];
  for (const cx of laneCenters) {
    const grad = ctx.createLinearGradient(cx - 58, 0, cx + 58, 0);
    grad.addColorStop(0, 'rgba(12, 15, 20, 0)');
    grad.addColorStop(0.28, 'rgba(10, 12, 16, 0.28)');
    grad.addColorStop(0.5, 'rgba(18, 22, 28, 0.05)');
    grad.addColorStop(0.72, 'rgba(10, 12, 16, 0.28)');
    grad.addColorStop(1, 'rgba(12, 15, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 58, 0, 116, h);
  }

  // Outer shoulder solid yellow/white edge lines
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(24, 0, 14, h);
  ctx.fillRect(w - 38, 0, 14, h);

  // Center double-amber divider (separating inner lanes or high-speed highway median)
  ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
  ctx.fillRect(w * 0.5 - 11, 0, 7, h);
  ctx.fillRect(w * 0.5 + 4, 0, 7, h);

  // Dashed white lane dividers between lanes 1-2 and 3-4
  ctx.fillStyle = '#f1f5f9';
  const dashCount = 4;
  const segmentH = h / dashCount;
  const dashLen = segmentH * 0.52;
  const divXs = [w * 0.264, w * 0.736];
  for (const dx of divXs) {
    for (let i = 0; i < dashCount; i++) {
      ctx.fillRect(dx - 6, i * segmentH + segmentH * 0.12, 12, dashLen);
    }
  }

  return configureColorTexture(canvas, anisotropy, 1, 14);
}

/**
 * Red & white racing curb rumble strip texture.
 */
export function createCurbTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const stripes = 8;
  const sh = canvas.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#f8fafc';
    ctx.fillRect(0, i * sh, 128, sh);
  }
  // Subtle grime edge
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 0, 18, 512);
  ctx.fillRect(110, 0, 18, 512);

  return configureColorTexture(canvas, anisotropy, 1, 24);
}

/**
 * Lush roadside terrain texture with subtle mowing bands and turf grain.
 */
export function createGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1d4d2f';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle turf bands
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(0, y, 512, 64);
  }

  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const g = 65 + Math.floor(Math.random() * 35);
    ctx.fillStyle = `rgb(24, ${g}, 42)`;
    ctx.fillRect(x, y, 3, 3);
  }

  return configureColorTexture(canvas, anisotropy, 10, 32);
}

/**
 * Procedural architectural window grid texture for city buildings.
 */
export function createBuildingFacadeTexture(
  palette: 'glass' | 'amber' | 'slate',
  anisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const palettes = {
    glass: {
      wall: '#162235',
      frame: '#0f172a',
      litA: '#38bdf8',
      litB: '#bae6fd',
      unlit: '#1e293b',
    },
    amber: {
      wall: '#1f1d2b',
      frame: '#13111c',
      litA: '#fbbf24',
      litB: '#fde68a',
      unlit: '#2b2838',
    },
    slate: {
      wall: '#232933',
      frame: '#14181f',
      litA: '#e2e8f0',
      litB: '#7dd3fc',
      unlit: '#2f3744',
    },
  }[palette];

  ctx.fillStyle = palettes.wall;
  ctx.fillRect(0, 0, 256, 512);

  const cols = 6;
  const rows = 16;
  const padX = 8;
  const padY = 8;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX * 0.5;
      const y = r * cellH + padY * 0.5;
      const ww = cellW - padX;
      const wh = cellH - padY;

      ctx.fillStyle = palettes.frame;
      ctx.fillRect(x - 1, y - 1, ww + 2, wh + 2);

      const roll = Math.random();
      if (roll < 0.42) {
        ctx.fillStyle = palettes.unlit;
      } else if (roll < 0.78) {
        ctx.fillStyle = palettes.litA;
      } else {
        ctx.fillStyle = palettes.litB;
      }
      ctx.fillRect(x, y, ww, wh);
    }
  }

  return configureColorTexture(canvas, anisotropy, 1, 1);
}

/**
 * Soft radial contact shadow texture placed beneath vehicles.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 122);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Vibrant sunset-to-twilight procedural sky gradient texture for the sky dome.
 */
export function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#0b1533'); // Deep zenith cobalt
  grad.addColorStop(0.32, '#1e3a8a'); // Royal sky blue
  grad.addColorStop(0.55, '#6d28d9'); // Dusk violet band
  grad.addColorStop(0.72, '#ea580c'); // Sunset tangerine
  grad.addColorStop(0.84, '#fbbf24'); // Horizon golden glow
  grad.addColorStop(1.0, '#fde68a'); // Horizon rim

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft sun bloom
  const sunGrad = ctx.createRadialGradient(256, 405, 8, 256, 405, 130);
  sunGrad.addColorStop(0, 'rgba(255, 251, 235, 0.95)');
  sunGrad.addColorStop(0.25, 'rgba(253, 224, 71, 0.55)');
  sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 240, 512, 272);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
