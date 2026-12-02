// =============================================================
// 優先1：光と空気の演出（B＋光 モードで使う）
//  ・雲の影（全マテリアルに「雲の影」を掛けられるよう、シェーダーに後付けする。普段は無効＝見た目は変わらない）
//  ・接地の暗がり（壁際・木の根元などを暗くする重ね絵。マップから自動で作る）
//  ・光の粒（昼のほこり・夜の蛍）
//  ・時間帯ごとの色づくり（合成シェーダー用の値）
// 既存のマップ・ドット絵は読むだけで、書き換えない。
// =============================================================
import * as THREE from 'three';

// ---------- 雲の影 ----------
export const CLOUD = {
  on: { value: 0 },                 // 0 = 無効（従来・B方式・B＋は 0）
  time: { value: 0 },
  density: { value: 0.35 },         // 影の濃さ
  map: { value: null as THREE.Texture | null },
};
/** 継ぎ目なくくり返せる雲の模様（64×64、なめらか） */
export function makeCloudTexture(): THREE.Texture {
  const N = 64, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d')!, img = x.createImageData(N, N);
  // 値ノイズを3段重ねる（周期 N で継ぎ目なし）
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const layer = (cells: number) => { const g: number[] = []; for (let i = 0; i < cells * cells; i++) g.push(rnd()); return g; };
  const octs = [[4, 0.55], [8, 0.3], [16, 0.15]].map(([cells, w]) => ({ cells, w, g: layer(cells) }));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let i = 0; i < N; i++) {
    let v = 0;
    for (const o of octs) {
      const fx = i / N * o.cells, fy = y / N * o.cells, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = smooth(fx - x0), ty = smooth(fy - y0), C = o.cells;
      const at = (a: number, b: number) => o.g[((b % C + C) % C) * C + ((a % C + C) % C)];
      const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx, bot = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
      v += (top * (1 - ty) + bot * ty) * o.w;
    }
    const k = (y * N + i) * 4; const b = Math.round(v * 255);
    img.data[k] = img.data[k + 1] = img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}
const CLOUD_GLSL = /* glsl */`
  uniform float rfCloudOn, rfCloudTime, rfCloudDensity; uniform sampler2D rfCloudMap; varying vec3 rfWPos;
  float rfCloud() {
    if (rfCloudOn < 0.5) return 1.0;
    vec2 uv = rfWPos.xz / 26.0 + vec2(rfCloudTime * 0.006, rfCloudTime * 0.0025);
    float n = texture2D(rfCloudMap, uv).r;
    return 1.0 - rfCloudDensity * smoothstep(0.48, 0.68, n);
  }`;
/** マテリアルに「雲の影」を後付けする（無効時は見た目が変わらない） */
export function patchCloud(m: THREE.Material): void {
  const kind = (m as THREE.MeshStandardMaterial).isMeshStandardMaterial ? 'std' : (m as THREE.MeshBasicMaterial).isMeshBasicMaterial ? 'basic' : '';
  if (!kind || (m.userData as any).rfCloud) return;
  (m.userData as any).rfCloud = true;
  m.onBeforeCompile = sh => {
    sh.uniforms.rfCloudOn = CLOUD.on; sh.uniforms.rfCloudTime = CLOUD.time;
    sh.uniforms.rfCloudDensity = CLOUD.density; sh.uniforms.rfCloudMap = CLOUD.map;
    sh.vertexShader = 'varying vec3 rfWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 rfW = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        rfW = instanceMatrix * rfW;
      #endif
      rfWPos = (modelMatrix * rfW).xyz;`);
    sh.fragmentShader = CLOUD_GLSL + '\n' + (kind === 'std'
      ? sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= rfCloud();')
      : sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= rfCloud();'));
  };
  m.customProgramCacheKey = () => 'rfcloud-' + kind;
  m.needsUpdate = true;
}

// ---------- 接地の暗がり ----------
// 物（建物・木・山）の近くの地面を暗くする重ね絵を、マップ全体ぶん（1マス＝16ドット）作る
export interface Occluder { kind: 'rect' | 'circle'; x0: number; z0: number; x1?: number; z1?: number; r?: number; spread: number; dark: number }
export function makeAOTexture(grid: string[][], occ: Occluder[], isWater: (c: string) => boolean): THREE.Texture {
  const H = grid.length, W = grid[0].length, S = 16;
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
  const x = c.getContext('2d')!, img = x.createImageData(c.width, c.height);
  // 物ごとに、影響する範囲だけを塗る
  const alpha = new Float32Array(c.width * c.height);
  for (const o of occ) {
    const minX = Math.floor(((o.kind === 'rect' ? o.x0 : o.x0 - o.r!) - o.spread + 0.5) * S), maxX = Math.ceil(((o.kind === 'rect' ? o.x1! : o.x0 + o.r!) + o.spread + 0.5) * S);
    const minZ = Math.floor(((o.kind === 'rect' ? o.z0 : o.z0 - o.r!) - o.spread + 0.5) * S), maxZ = Math.ceil(((o.kind === 'rect' ? o.z1! : o.z0 + o.r!) + o.spread + 0.5) * S);
    for (let pz = Math.max(0, minZ); pz < Math.min(c.height, maxZ); pz++) for (let px = Math.max(0, minX); px < Math.min(c.width, maxX); px++) {
      const wx = (px + 0.5) / S - 0.5, wz = (pz + 0.5) / S - 0.5;
      let d: number;
      if (o.kind === 'rect') { const dx = Math.max(o.x0 - wx, 0, wx - o.x1!), dz = Math.max(o.z0 - wz, 0, wz - o.z1!); d = Math.hypot(dx, dz); }
      else d = Math.max(0, Math.hypot(wx - o.x0, wz - o.z0) - o.r!);
      const a = o.dark * Math.max(0, 1 - d / o.spread) ** 1.6;
      const k = pz * c.width + px; if (a > alpha[k]) alpha[k] = a;
    }
  }
  for (let pz = 0; pz < c.height; pz++) for (let px = 0; px < c.width; px++) {
    const k = pz * c.width + px, tile = grid[Math.floor(pz / S)][Math.floor(px / S)];
    let a = isWater(tile) ? 0 : alpha[k];
    a = Math.round(a * 10) / 10;                     // 段階的に（ドット絵らしく）
    img.data[k * 4 + 3] = Math.round(a * 255);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}

// ---------- 光の粒（昼のほこり・夜の蛍） ----------
export class Motes {
  readonly points: THREE.Points;
  private base: Float32Array; private phase: Float32Array;
  constructor(count: number, color: string, size: number, private area: [number, number, number], glowLayer: boolean) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(count * 3);
    this.base = new Float32Array(count * 3); this.phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.base[i * 3] = (Math.random() - 0.5) * area[0]; this.base[i * 3 + 1] = Math.random() * area[1]; this.base[i * 3 + 2] = (Math.random() - 0.5) * area[2];
      this.phase[i] = Math.random() * 100;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color, size, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    if (glowLayer) this.points.layers.enable(1);
  }
  /** 粒の大きさを「ドット単位」で指定（描画の細かさの倍率を打ち消す） */
  setDotSize(dots: number, pixelRatio: number) { (this.points.material as THREE.PointsMaterial).size = dots / pixelRatio; }
  update(t: number, cx: number, cz: number, blink: boolean) {
    const a = this.points.geometry.attributes.position as THREE.BufferAttribute, p = a.array as Float32Array;
    const [ax, , az] = this.area, n = this.phase.length;
    for (let i = 0; i < n; i++) {
      const ph = this.phase[i];
      // カメラのまわりをくり返す（どこへ歩いても漂っている）
      const bx = ((this.base[i * 3] + t * 0.15 + Math.sin(t * 0.3 + ph) * 0.6 - cx) % ax + ax * 1.5) % ax - ax / 2;
      const bz = ((this.base[i * 3 + 2] + Math.cos(t * 0.21 + ph) * 0.5 - cz) % az + az * 1.5) % az - az / 2;
      p[i * 3] = cx + bx; p[i * 3 + 1] = this.base[i * 3 + 1] + Math.sin(t * 0.7 + ph) * 0.25; p[i * 3 + 2] = cz + bz;
    }
    a.needsUpdate = true;
    const m = this.points.material as THREE.PointsMaterial;
    m.opacity = blink ? 0.3 + 0.7 * Math.max(0, Math.sin(t * 2.3)) : 0.55;
  }
}

// ---------- 時間帯ごとの色づくり ----------
export interface Grade { sat: number; contrast: number; shadow: [number, number, number]; high: [number, number, number] }
export interface TimeFX {
  sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number;
  lamp: number; glow: number; sprite: string; tint: [number, number, number];
  fog: string; window: number; cloud: number; motes: 'dust' | 'fire' | 'none'; grade: Grade;
}
export const TIMES_FX: TimeFX[] = [
  { // 昼：暖かい日差し × 青みのある日陰
    sun: '#ffe6c2', sunI: 2.6, hemiSky: '#bcd4fc', hemiGround: '#7d8c5a', hemiI: 1.1, lamp: 0, glow: 0, sprite: '#fff8ee', tint: [1, 1, 1],
    fog: '#cfe2ee', window: 0, cloud: 0.3, motes: 'dust',
    grade: { sat: 1.03, contrast: 1.05, shadow: [0.93, 0.96, 1.06], high: [1.03, 1.01, 0.97] } },
  { // 夕方：橙の光 × 紫がかった影
    sun: '#ffa868', sunI: 2.1, hemiSky: '#a2aedc', hemiGround: '#5a4646', hemiI: 0.92, lamp: 2.2, glow: 0.7, sprite: '#f4d0b4', tint: [1.01, 0.99, 0.97],
    fog: '#e9b896', window: 0.6, cloud: 0.2, motes: 'dust',
    grade: { sat: 1.0, contrast: 1.05, shadow: [0.9, 0.92, 1.06], high: [1.05, 0.99, 0.92] } },
  { // 夜：青い月明かり × 窓と街灯の暖色
    sun: '#8fb2ff', sunI: 0.6, hemiSky: '#4a62a8', hemiGround: '#141428', hemiI: 0.62, lamp: 4.2, glow: 1.0, sprite: '#8090c4', tint: [0.96, 0.98, 1.04],
    fog: '#14233f', window: 0.8, cloud: 0.1, motes: 'fire',
    grade: { sat: 0.82, contrast: 1.04, shadow: [0.88, 0.94, 1.14], high: [1.04, 1.0, 0.95] } },
];
