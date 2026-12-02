// =============================================================
// ROUGH FISHING ― HD-2D 試作（段階1）
//  ・既存のワールドマップ（world/map.js）とドット絵（render/pixel.js）をそのまま使い、
//    立体の地形＋板状のドット絵キャラクターで描く
//  ・太陽の光と影、ジオラマ風のぼかし（チルトシフト）、光のにじみ（ブルーム）、かすみ
//  ・昼／夕方／夜、画質の自動調整、FPS表示
//  ・ゲームの状態（G）は読むだけで書き換えない（試作のため）
// =============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
// 既存モジュール（JS）
import { MAPS, NPCS, DOORS, BLOCK, START_POS, regionName } from '../world/map.js';
import { PX } from '../render/pixel.js';
import { G } from '../core/state.js';
import { Sound } from '../audio/audio.js';
import { PixelPipeline } from './pixelPipeline.ts';

// 既存のドット絵（JS）に型を付けて使う
type Canvases = Record<string, HTMLCanvasElement>;
const TILES = (): Canvases => PX.T as unknown as Canvases;
const PEOPLE = (): Record<string, Canvases> => PX.people as unknown as Record<string, Canvases>;

type Dir = 'up' | 'down' | 'left' | 'right';
const DIRS: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const STEP_MS = 190;
// ---------- 視点 ----------
// off: プレイヤーから見たカメラの位置  tilt: 板状のキャラ・木をカメラ側へ傾ける角度
// band/amount: ジオラマ風ぼかし（ピントの合う幅／ぼけの強さ）
interface View { name: string; off: [number, number, number]; fovP: number; fovL: number; tilt: number; band: number; amount: number }
const VIEWS: View[] = [
  { name: '見下ろし', off: [0, 16, 8.5], fovP: 34, fovL: 27, tilt: -0.62, band: 0.3, amount: 4.5 },
  { name: '標準', off: [0, 13, 11], fovP: 36, fovL: 29, tilt: -0.5, band: 0.22, amount: 6.5 },
  { name: '低め', off: [0, 10.5, 13.5], fovP: 38, fovL: 30, tilt: -0.38, band: 0.16, amount: 9 },
];
const VIEW_KEY = 'roughFishing.hd2d.view';

// ---------- B方式（小さく描いて整数倍に拡大） ----------
// 遠近法を使わないカメラで、斜め45°から見下ろす。縦の縮尺を √2 倍にして、
// 地面・壁・まっすぐ立てた板（キャラ・木）が、すべて「1マス＝16ドット」の正方形のドットになるようにする。
type Mode = 'classic' | 'pixel';
const MODE_KEY = 'roughFishing.hd2d.mode';
const B_PITCH = Math.PI / 4;
const B_DIST = 60;
const B_STEP_MS = 1000 / 60 * 8;     // 1マス＝16ドットを 2ドット/フレーム × 8フレームで等速移動
interface TimeB { sunI: number; hemiSky: string; hemiGround: string; hemiI: number; lamp: number; glow: number; sprite: string; tint: [number, number, number] }
const TIMES_B: TimeB[] = [
  { sunI: 2.3, hemiSky: '#eef5ff', hemiGround: '#9aa47a', hemiI: 1.45, lamp: 0, glow: 0, sprite: '#ffffff', tint: [1, 1, 1] },
  { sunI: 2.0, hemiSky: '#ffd9b8', hemiGround: '#5a4a48', hemiI: 1.25, lamp: 2.4, glow: 0.6, sprite: '#f6d4b6', tint: [1.04, 0.98, 0.94] },
  { sunI: 0.7, hemiSky: '#6c84c4', hemiGround: '#20203a', hemiI: 1.15, lamp: 4.5, glow: 1.0, sprite: '#8c9ccc', tint: [0.95, 0.97, 1.06] },
];
const WATER_Y = -0.3;

// ---------- 画質 ----------
interface Quality { name: string; dpr: number; shadow: number; post: boolean; bloom: boolean }
const QUALITIES: Quality[] = [
  { name: '高', dpr: 2, shadow: 2048, post: true, bloom: true },
  { name: '中', dpr: 1.5, shadow: 1024, post: true, bloom: false },
  { name: '低', dpr: 1, shadow: 0, post: false, bloom: false },
];

// ---------- 時間帯 ----------
interface TimeOfDay {
  name: string; sky: string; fog: string; fogNear: number; fogFar: number;
  sun: string; sunI: number; sunPos: [number, number, number];
  hemiSky: string; hemiGround: string; hemiI: number;
  lamp: number; bloom: number; bloomTh: number; tint: [number, number, number];
}
const TIMES: TimeOfDay[] = [
  { name: '昼', sky: '#8ecdf0', fog: '#c6e4f2', fogNear: 20, fogFar: 52, sun: '#fff1d8', sunI: 2.7, sunPos: [-7, 14, 8],
    hemiSky: '#cfe9ff', hemiGround: '#5f7f3c', hemiI: 1.05, lamp: 0, bloom: 0.28, bloomTh: 0.88, tint: [1.02, 1.0, 0.97] },
  { name: '夕方', sky: '#f2a27a', fog: '#f0b48c', fogNear: 16, fogFar: 46, sun: '#ffab66', sunI: 2.2, sunPos: [-13, 5.5, 5],
    hemiSky: '#ffd0a8', hemiGround: '#4a3a3a', hemiI: 0.75, lamp: 1.6, bloom: 0.45, bloomTh: 0.75, tint: [1.08, 0.97, 0.9] },
  { name: '夜', sky: '#0b1730', fog: '#0f1f3c', fogNear: 12, fogFar: 40, sun: '#9ab6ff', sunI: 0.55, sunPos: [6, 14, -3],
    hemiSky: '#5a78bc', hemiGround: '#1c1c34', hemiI: 0.85, lamp: 3.0, bloom: 0.6, bloomTh: 0.62, tint: [0.9, 0.95, 1.12] },
];

// ---------- ジオラマ風ぼかし＋色味＋周辺減光 ----------
const TiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    res: { value: new THREE.Vector2(1, 1) },
    focus: { value: 0.48 }, band: { value: 0.16 }, amount: { value: 9.0 },
    tint: { value: new THREE.Vector3(1, 1, 1) }, vignette: { value: 0.35 },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 res; uniform float focus, band, amount, vignette; uniform vec3 tint;
    varying vec2 vUv;
    const vec2 P[12] = vec2[12](vec2(-0.326,-0.406),vec2(-0.840,-0.074),vec2(-0.696,0.457),vec2(-0.203,0.621),vec2(0.962,-0.195),vec2(0.473,-0.480),
                               vec2(0.519,0.767),vec2(0.185,-0.893),vec2(0.507,0.064),vec2(0.896,0.412),vec2(-0.322,-0.933),vec2(-0.792,-0.598));
    void main(){
      float d = max(0.0, abs(vUv.y - focus) - band);
      float r = clamp(d * amount, 0.0, 1.0) * 6.0;
      vec4 c = texture2D(tDiffuse, vUv);
      if (r > 0.05) {
        vec4 acc = c;
        for (int i = 0; i < 12; i++) acc += texture2D(tDiffuse, vUv + P[i] * r / res);
        c = acc / 13.0;
      }
      c.rgb *= tint;
      vec2 q = vUv - 0.5;
      c.rgb *= 1.0 - vignette * dot(q, q) * 1.6;
      gl_FragColor = c;
    }`,
};

// ---------- テクスチャ ----------
const texCache = new Map<HTMLCanvasElement, THREE.CanvasTexture>();
function tex(c: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  let t = texCache.get(c);
  if (!t) {
    t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    texCache.set(c, t);
  }
  return t;
}
function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!); return c;
}
const rnd = PX.rng(99);
// 地面の側面（土の断面。上端に草の縁）
const sideGrass = canvas(16, 16, x => {
  x.fillStyle = '#7a5634'; x.fillRect(0, 0, 16, 16);
  for (let i = 0; i < 40; i++) { x.fillStyle = rnd() < .5 ? '#5e4024' : '#94704a'; x.fillRect((rnd() * 16) | 0, (rnd() * 16) | 0, 1, 1); }
  x.fillStyle = '#4a321a'; x.fillRect(0, 9, 16, 1);
  x.fillStyle = '#5aae3e'; x.fillRect(0, 0, 16, 3);
  x.fillStyle = '#3c862a'; for (let i = 0; i < 16; i += 2) x.fillRect(i, 3, 1, 1 + (i % 4 === 0 ? 1 : 0));
});
const sideSand = canvas(16, 16, x => {
  x.fillStyle = '#c8ad74'; x.fillRect(0, 0, 16, 16);
  for (let i = 0; i < 40; i++) { x.fillStyle = rnd() < .5 ? '#a88e58' : '#e0c890'; x.fillRect((rnd() * 16) | 0, (rnd() * 16) | 0, 1, 1); }
  x.fillStyle = '#e8d096'; x.fillRect(0, 0, 16, 2);
});
const sideDirt = canvas(16, 16, x => {
  x.fillStyle = '#8a6440'; x.fillRect(0, 0, 16, 16);
  for (let i = 0; i < 40; i++) { x.fillStyle = rnd() < .5 ? '#6a4a2c' : '#a07a52'; x.fillRect((rnd() * 16) | 0, (rnd() * 16) | 0, 1, 1); }
});
// 山（四角すい）：上が雪
const mountainTex = canvas(16, 32, x => {
  for (let y = 0; y < 32; y++) for (let i = 0; i < 16; i++) {
    let c = y < 8 ? '#f4f6f8' : y < 10 ? (((i + y) & 1) ? '#f4f6f8' : '#9b7550') : '#9b7550';
    if (y >= 10 && rnd() < .18) c = rnd() < .5 ? '#7a5a3a' : '#b48a60';
    if (y < 8 && rnd() < .1) c = '#c6d0da';
    x.fillStyle = c; x.fillRect(i, y, 1, 1);
  }
});
// 明かりの光
const glowTex = canvas(32, 32, x => {
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,240,190,1)'); g.addColorStop(.35, 'rgba(255,200,110,.7)'); g.addColorStop(1, 'rgba(255,160,60,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
});
const blobTex = canvas(32, 32, x => {
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(0,0,0,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
});
// B方式：ドットの楕円影（12×6ドット）
const blobPix = canvas(12, 6, x => {
  for (let y = 0; y < 6; y++) for (let i = 0; i < 12; i++) {
    const dx = (i + 0.5 - 6) / 6, dy = (y + 0.5 - 3) / 3;
    if (dx * dx + dy * dy <= 1) { x.fillStyle = 'rgba(0,0,0,0.42)'; x.fillRect(i, y, 1, 1); }
  }
});
function signTex(text: string): HTMLCanvasElement {
  return canvas(64, 16, x => {
    x.fillStyle = '#2a1608'; x.fillRect(0, 0, 64, 16);
    x.fillStyle = '#7a4a22'; x.fillRect(1, 1, 62, 14);
    x.fillStyle = '#a8703a'; x.fillRect(1, 1, 62, 1);
    x.fillStyle = '#fff0c8'; x.font = '11px "DotGothic16", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 32, 8.5);
  });
}

// 板（キャラ・木）：下端中央が原点。影を落とすための専用マテリアル付き
function billboardMaterial(map: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
  return { m, d };
}

// 屋根（三角柱）。幅 w（x方向）、奥行き d（z方向）、高さ h
function roofUVs(w: number, d: number, h: number, pixel: boolean): number[] {
  const vTop = pixel ? h * Math.cos(B_PITCH) / Math.sin(B_PITCH) + d / 2 : Math.hypot(d / 2, h);
  return [0, 0, w, 0, w, vTop, 0, 0, w, vTop, 0, vTop,  0, 0, w, 0, w, vTop, 0, 0, w, vTop, 0, vTop,  0, 0, d, 0, d / 2, h,  0, 0, d, 0, d / 2, h];
}
function roofGeometry(w: number, d: number, h: number): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2;
  const slope = Math.hypot(hd, h);
  const pos: number[] = [], uv: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[], ua: number[], ub: number[], uc: number[], ue: number[]) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...e); uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ue);
  };
  // 手前の斜面・奥の斜面
  quad([-hw, 0, hd], [hw, 0, hd], [hw, h, 0], [-hw, h, 0], [0, 0], [w, 0], [w, slope], [0, slope]);
  quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, 0], [hw, h, 0], [0, 0], [w, 0], [w, slope], [0, slope]);
  // 妻（三角）
  pos.push(-hw, 0, -hd, -hw, 0, hd, -hw, h, 0); uv.push(0, 0, d, 0, d / 2, h);
  pos.push(hw, 0, hd, hw, 0, -hd, hw, h, 0); uv.push(0, 0, d, 0, d / 2, h);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.addGroup(0, 12, 0); g.addGroup(12, 6, 1);
  g.computeVertexNormals();
  return g;
}

interface Person { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial; basic: THREE.MeshBasicMaterial; blob: THREE.Mesh; look: string }

// =============================================================
export function openHD2D(onExit: () => void): void {
  new HD2D(onExit);
}

class HD2D {
  private root: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.5, 140);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private tilt: ShaderPass | null = null;
  private sun = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private lamps: THREE.PointLight[] = [];
  private lampGlows: THREE.Sprite[] = [];
  private waterTex: THREE.Texture[] = [];
  private grid: string[][];
  private q = 0;
  private autoQ = true;
  private t = 0;
  private raf = 0;
  private alive = true;
  // プレイヤー
  private P = { x: 0, y: 0, dir: 'up' as Dir, moving: false, fx: 0, fy: 0, t0: 0, frame: 0 };
  private player!: Person;
  private npcs: { n: any; mesh: THREE.Mesh }[] = [];
  private held: Dir | null = null;
  private busy = false;
  private dialogNext: (() => void) | null = null;
  private camTarget = new THREE.Vector3();
  private lastRegion = '';
  // 視点と、視点に合わせて傾ける板（木・岩・人）
  private v = 0;
  private boards: { mesh: THREE.InstancedMesh; bScale: number; at: [number, number, number][] }[] = [];
  private blobs: THREE.Mesh[] = [];
  // B方式
  private mode: Mode = 'pixel';
  private pix!: PixelPipeline;
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 200);
  private people: Person[] = [];
  private treeMesh!: THREE.InstancedMesh; private rockMesh!: THREE.InstancedMesh; private treeBlobs!: THREE.InstancedMesh;
  private boardMats = new Map<THREE.InstancedMesh, { c: THREE.Material; b: THREE.MeshBasicMaterial }>();
  private mMesh!: THREE.InstancedMesh; private mMatC!: THREE.Material; private mMatB!: THREE.Material;
  private doors: THREE.Mesh[] = []; private signs: THREE.Mesh[] = [];
  private labels: { el: HTMLElement; at: THREE.Vector3 }[] = [];
  private roofs: { geo: THREE.BufferGeometry; w: number; d: number; h: number }[] = [];
  private waterMats: THREE.MeshStandardMaterial[] = [];
  private blobMatC = new THREE.MeshBasicMaterial({ map: tex(blobTex), transparent: true, depthWrite: false });
  private blobMatB = new THREE.MeshBasicMaterial({ map: tex(blobPix), transparent: true, depthWrite: false });
  // FPS
  private frames = 0; private fpsT = performance.now(); private lowCount = 0;
  private cleanups: (() => void)[] = [];

  constructor(private onExit: () => void) {
    this.grid = MAPS.world.grid;
    const pos = (G as any).pos as { map: string; x: number; y: number; dir?: string } | null;
    const start = pos && pos.map === 'world' ? pos : START_POS;
    this.P.x = start.x; this.P.y = start.y; this.P.dir = (start.dir || 'up') as Dir;
    this.root = this.buildDom();
    const cv = this.root.querySelector('canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    try { const sv = Number(localStorage.getItem(VIEW_KEY)); if (sv >= 0 && sv < VIEWS.length) this.v = sv; } catch { /* noop */ }
    this.pix = new PixelPipeline(this.renderer);
    this.buildWorld();
    this.applyQuality();
    let m: Mode = 'pixel';
    try { if (localStorage.getItem(MODE_KEY) === 'classic') m = 'classic'; } catch { /* noop */ }
    this.applyMode(m);
    this.bindInput();
    this.resize();
    Sound.music('field');
    this.camTarget.set(this.P.x, 0, this.P.y);
    this.loop(performance.now());
  }

  // ---------- 画面 ----------
  private buildDom(): HTMLElement {
    const s = document.createElement('section');
    s.id = 'hd'; s.className = 'screen hd';
    s.innerHTML = `
      <div class="hd-view"><canvas></canvas>
        <div class="hd-top">
          <span class="hd-area"></span>
          <span class="hd-fps">-- fps</span>
        </div>
        <div class="hd-tools">
          <button data-t="mode" class="hd-mode">描画：B方式</button>
          <button data-t="view">視点：見下ろし</button>
          <button data-t="time">時間：昼</button>
          <button data-t="q">画質：高（自動）</button>
          <button data-t="exit">2D版に戻る</button>
        </div>
        <div class="hd-labels"></div>
        <div class="m-msg hd-msg"></div>
      </div>
      <div class="m-ctrl">
        <div class="m-pad">
          <button data-d="up" class="u" aria-label="上">▲</button>
          <button data-d="left" class="l" aria-label="左">◀</button>
          <button data-d="right" class="r" aria-label="右">▶</button>
          <button data-d="down" class="d" aria-label="下">▼</button>
        </div>
        <div class="m-btns"><span class="hd-badge">HD-2D 試作</span><button class="m-a hd-a">A<small>調べる</small></button></div>
      </div>`;
    document.getElementById('app')!.appendChild(s);
    document.querySelectorAll('.screen').forEach(e => e.classList.toggle('active', e === s));
    return s;
  }

  // ---------- 世界を組み立てる ----------
  private buildWorld(): void {
    const g = this.grid, H = g.length, W = g[0].length, T = TILES();
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, -0.5, 0);
    const sideMat = {
      grass: new THREE.MeshStandardMaterial({ map: tex(sideGrass), roughness: 1 }),
      sand: new THREE.MeshStandardMaterial({ map: tex(sideSand), roughness: 1 }),
      dirt: new THREE.MeshStandardMaterial({ map: tex(sideDirt), roughness: 1 }),
    };
    const topMats = new Map<string, THREE.MeshStandardMaterial>();
    const topMat = (k: string) => { let m = topMats.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ map: tex(T[k]), roughness: 1 }); topMats.set(k, m); } return m; };
    const hash = (x: number, y: number) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 997;
    const groups = new Map<string, { top: string; side: 'grass' | 'sand' | 'dirt'; at: [number, number][] }>();
    const add = (top: string, side: 'grass' | 'sand' | 'dirt', x: number, y: number) => {
      const key = top + '|' + side; let e = groups.get(key);
      if (!e) { e = { top, side, at: [] }; groups.set(key, e); }
      e.at.push([x, y]);
    };
    const trees: [number, number][] = [], mounts: [number, number][] = [], rocks: [number, number][] = [];
    const shallow: [number, number][] = [], deep: [number, number][] = [], bridges: [number, number][] = [], piers: [number, number][] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = g[y][x], h = hash(x, y);
      switch (c) {
        case '.': add('grass' + (h % 4), 'grass', x, y); break;
        case ',': add('flower' + (h % 4), 'grass', x, y); break;
        case 'T': add('grass' + (h % 4), 'grass', x, y); trees.push([x, y]); break;
        case 'M': add('grass' + (h % 4), 'grass', x, y); mounts.push([x, y]); break;
        case 's': add('sand' + (h % 3), 'sand', x, y); break;
        case 'r': add('sand' + (h % 3), 'sand', x, y); rocks.push([x, y]); break;
        case '=': case 'D': case 'H': case 'R': add('path' + (h % 3), 'dirt', x, y); break;
        case '~': shallow.push([x, y]); break;
        case 'w': deep.push([x, y]); break;
        case 'b': shallow.push([x, y]); bridges.push([x, y]); break;
        case 'k': (g[y][x - 1] === 'w' || g[y][x + 1] === 'w' ? deep : shallow).push([x, y]); piers.push([x, y]); break;
      }
    }
    const m4 = new THREE.Matrix4();
    for (const e of groups.values()) {
      const s = sideMat[e.side], top = topMat(e.top);
      const mesh = new THREE.InstancedMesh(box, [s, s, top, s, s, s], e.at.length);
      e.at.forEach(([x, y], i) => mesh.setMatrixAt(i, m4.makeTranslation(x, 0, y)));
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    // 水（浅瀬・深み）と水底
    const plane = new THREE.PlaneGeometry(1, 1); plane.rotateX(-Math.PI / 2);
    const waterMesh = (list: [number, number][], key: string, color: string) => {
      const t = tex(T[key + '0'], true).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      this.waterTex.push(t);
      const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: 0.86, roughness: 0.18, metalness: 0.05, color });
      this.waterMats.push(m);
      const mesh = new THREE.InstancedMesh(plane, m, list.length);
      list.forEach(([x, y], i) => mesh.setMatrixAt(i, m4.makeTranslation(x, WATER_Y, y)));
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };
    waterMesh(shallow, 'water', '#ffffff'); waterMesh(deep, 'deep', '#ffffff');
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(W + 40, H + 40), new THREE.MeshStandardMaterial({ color: '#16365a', roughness: 1 }));
    bed.rotation.x = -Math.PI / 2; bed.position.set(W / 2, -1.0, H / 2); this.scene.add(bed);
    // 橋・桟橋
    const plank = new THREE.MeshStandardMaterial({ map: tex(T.bridge), roughness: 0.9 });
    for (const [x, y] of bridges) { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.92), plank); b.position.set(x, -0.04, y); b.castShadow = b.receiveShadow = true; this.scene.add(b); }
    const pierMat = new THREE.MeshStandardMaterial({ map: tex(T.pier), roughness: 0.9 });
    const postMat = new THREE.MeshStandardMaterial({ color: '#4a2e16', roughness: 1 });
    for (const [x, y] of piers) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 1.0), pierMat); b.position.set(x, -0.04, y); b.castShadow = b.receiveShadow = true; this.scene.add(b);
      for (const dx of [-0.38, 0.38]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1), postMat); p.position.set(x + dx, -0.5, y); this.scene.add(p); }
    }
    // 木（板）
    const treeQuad = new THREE.PlaneGeometry(1.5, 1.5); treeQuad.translate(0, 0.75, 0);
    const tb = billboardMaterial(tex(T.tree));
    const treeMesh = new THREE.InstancedMesh(treeQuad, tb.m, trees.length);
    treeMesh.customDepthMaterial = tb.d; treeMesh.castShadow = true; treeMesh.receiveShadow = true;
    this.boards.push({ mesh: treeMesh, bScale: 1 / 1.5, at: trees.map(([x, y]) => { const s = 0.92 + (hash(x, y) % 5) * 0.04; return [x, y + 0.15, s] as [number, number, number]; }) });
    this.scene.add(treeMesh);
    this.treeMesh = treeMesh;
    this.boardMats.set(treeMesh, { c: tb.m, b: new THREE.MeshBasicMaterial({ map: tb.m.map, alphaTest: 0.5, side: THREE.DoubleSide }) });
    // B方式：木の足元のドット影
    const blobGeo = new THREE.PlaneGeometry(0.75, 0.375); blobGeo.rotateX(-Math.PI / 2);
    this.treeBlobs = new THREE.InstancedMesh(blobGeo, this.blobMatB, trees.length);
    trees.forEach(([x, y], i) => this.treeBlobs.setMatrixAt(i, m4.makeTranslation(x, 0.012, y + 0.1)));
    this.scene.add(this.treeBlobs);
    // 岩（板）
    const rb = billboardMaterial(tex(T.rock));
    const rockQuad = new THREE.PlaneGeometry(1, 1); rockQuad.translate(0, 0.42, 0);
    const rockMesh = new THREE.InstancedMesh(rockQuad, rb.m, rocks.length);
    rockMesh.customDepthMaterial = rb.d; rockMesh.castShadow = true;
    this.boards.push({ mesh: rockMesh, bScale: 1, at: rocks.map(([x, y]) => [x, y, 1] as [number, number, number]) });
    this.scene.add(rockMesh);
    this.rockMesh = rockMesh;
    this.boardMats.set(rockMesh, { c: rb.m, b: new THREE.MeshBasicMaterial({ map: rb.m.map, alphaTest: 0.5, side: THREE.DoubleSide }) });
    // 山（四角すい）
    const cone = new THREE.ConeGeometry(0.74, 1.7, 4, 1); cone.rotateY(Math.PI / 4); cone.translate(0, 0.85, 0);
    const mMat = new THREE.MeshStandardMaterial({ map: tex(mountainTex), roughness: 1, flatShading: true });
    const mMesh = new THREE.InstancedMesh(cone, mMat, mounts.length);
    mounts.forEach(([x, y], i) => { const s = 0.95 + (hash(x, y) % 4) * 0.08; mMesh.setMatrixAt(i, m4.compose(new THREE.Vector3(x, 0, y), new THREE.Quaternion(), new THREE.Vector3(1, s, 1))); });
    mMesh.castShadow = true; mMesh.receiveShadow = true;
    this.scene.add(mMesh);
    // B方式：四角すいの1面に模様1枚分（16ドット）が来るよう、横に4回くり返す
    const mt = tex(mountainTex).clone(); mt.wrapS = THREE.RepeatWrapping; mt.repeat.set(4, 1); mt.needsUpdate = true;
    this.mMesh = mMesh; this.mMatC = mMat; this.mMatB = new THREE.MeshStandardMaterial({ map: mt, roughness: 1, flatShading: true });
    // 家
    const wallWin = tex(T.wallWin, true), wallPlain = tex(T.wall, true), roofT = tex(T.roofMid, true);
    for (const d of DOORS.filter((d: any) => d.map === 'world')) {
      const x0 = d.x - 2, y0 = d.y - 2;
      const front = new THREE.MeshStandardMaterial({ map: wallWin.clone(), roughness: 1 }); front.map!.repeat.set(5, 1.5); front.map!.needsUpdate = true;
      const side = new THREE.MeshStandardMaterial({ map: wallPlain.clone(), roughness: 1 }); side.map!.repeat.set(3, 1.5); side.map!.needsUpdate = true;
      const walls = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.5, 2.8), [side, side, side, side, front, side]);
      walls.position.set(x0 + 2, 0.75, y0 + 1); walls.castShadow = walls.receiveShadow = true; this.scene.add(walls);
      const rg = roofGeometry(5.4, 3.4, 1.25); this.roofs.push({ geo: rg, w: 5.4, d: 3.4, h: 1.25 });
      const roof = new THREE.Mesh(rg, [new THREE.MeshStandardMaterial({ map: roofT, roughness: .8 }), side]);
      roof.position.set(x0 + 2, 1.5, y0 + 1); roof.castShadow = roof.receiveShadow = true; this.scene.add(roof);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.05), new THREE.MeshStandardMaterial({ map: tex(T.door), roughness: 1 }));
      door.position.set(d.x, 0.52, y0 + 2.41); this.scene.add(door); this.doors.push(door);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.38), new THREE.MeshStandardMaterial({ map: tex(signTex(d.name)), roughness: 1 }));
      sign.position.set(d.x, 1.22, y0 + 2.42); this.scene.add(sign); this.signs.push(sign);
      // B方式：看板の文字は画面の上にくっきり表示する
      const lab = document.createElement('span'); lab.className = 'hd-label'; lab.textContent = d.name;
      this.root.querySelector('.hd-labels')!.appendChild(lab);
      this.labels.push({ el: lab, at: new THREE.Vector3(d.x, 1.62, y0 + 2.42) });
      // 明かり（夕方・夜にともる）
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1), postMat);
      post.position.set(d.x + 1.1, 0.55, y0 + 2.75); post.castShadow = true; this.scene.add(post);
      const lamp = new THREE.PointLight('#ffc070', 0, 7, 1.6); lamp.position.set(d.x + 1.1, 1.2, y0 + 2.9); this.scene.add(lamp); this.lamps.push(lamp);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(glowTex), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.position.copy(lamp.position); glow.scale.set(0.42, 0.42, 1); glow.layers.enable(1); this.scene.add(glow); this.lampGlows.push(glow);
    }
    // 人
    const npcList = NPCS.filter((n: any) => n.map === 'world');
    for (const n of npcList) { const c = this.makePerson(n.look); this.npcs.push({ n, mesh: c.mesh }); this.scene.add(c.mesh); this.people.push(c); }
    this.player = this.makePerson('hero'); this.scene.add(this.player.mesh); this.people.push(this.player);
    // 光
    this.sun.castShadow = true;
    this.sun.shadow.camera.left = -16; this.sun.shadow.camera.right = 16; this.sun.shadow.camera.top = 16; this.sun.shadow.camera.bottom = -16;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 60; this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target, this.hemi);
  }

  private makePerson(look: string) {
    const quad = new THREE.PlaneGeometry(1.1, 1.1); quad.translate(0, 0.55, 0);
    const img = PEOPLE()[look] || PEOPLE().boy;
    const { m, d } = billboardMaterial(tex(img.down0));
    const mesh = new THREE.Mesh(quad, m);
    mesh.customDepthMaterial = d; mesh.castShadow = true;
    const basic = new THREE.MeshBasicMaterial({ map: m.map, alphaTest: 0.5, side: THREE.DoubleSide });
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), this.blobMatC);
    blob.rotation.x = -Math.PI / 2; blob.position.set(0, 0.02, 0.05); this.blobs.push(blob); mesh.add(blob);
    return { mesh, mat: m, depth: d, basic, blob, look };
  }
  private setFrame(p: Person, dir: Dir, f: number) {
    const img = (PEOPLE()[p.look] || PEOPLE().boy)[dir + f];
    const t = tex(img);
    if (p.mat.map !== t) { p.mat.map = t; p.depth.map = t; p.basic.map = t; p.mat.needsUpdate = true; p.depth.needsUpdate = true; p.basic.needsUpdate = true; }
  }

  // ---------- 画質・時間帯 ----------
  private applyQuality(): void {
    if (this.mode === 'pixel') return;
    const Q = QUALITIES[this.q];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
    this.renderer.shadowMap.enabled = Q.shadow > 0;
    if (Q.shadow > 0) { const sh = this.sun.shadow as any; sh.mapSize.set(Q.shadow, Q.shadow); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    this.scene.traverse(o => { const m = (o as THREE.Mesh).material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { x.needsUpdate = true; }); });
    this.composer?.dispose(); this.composer = null; this.bloom = null; this.tilt = null;
    if (Q.post) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      if (Q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.6, 0.85); this.composer.addPass(this.bloom); }
      this.tilt = new ShaderPass(TiltShiftShader); this.composer.addPass(this.tilt);
      this.composer.addPass(new OutputPass());
    }
    this.resize();
    this.setTime(this.t);
    if (this.tilt) { this.tilt.uniforms.band.value = VIEWS[this.v].band; this.tilt.uniforms.amount.value = VIEWS[this.v].amount; }
    const b = this.root.querySelector('[data-t=q]')!;
    b.textContent = `画質：${Q.name}${this.autoQ ? '（自動）' : ''}`;
  }
  // ---------- 描画方式（従来／B方式）の切り替え ----------
  private applyMode(m: Mode): void {
    this.mode = m; const B = m === 'pixel';
    try { localStorage.setItem(MODE_KEY, m); } catch { /* noop */ }
    const r = this.renderer;
    r.toneMapping = B ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    r.shadowMap.type = B ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;   // B方式：影の1点＝1ドット、補間なしでくっきり
    // キャラ：B方式は向きで明暗が変わらない描き方・板の影なし・1マス＝16ドット・ドットの楕円影
    for (const p of this.people) {
      p.mesh.material = B ? p.basic : p.mat; p.mesh.castShadow = !B; p.mesh.scale.setScalar(B ? 1 / 1.1 : 1);
      p.blob.material = B ? this.blobMatB : this.blobMatC;
      p.blob.scale.set(B ? 0.75 / 0.8 * 1.1 : 1, B ? 0.375 / 0.5 * 1.1 : 1, 1);
    }
    for (const [mesh, mats] of this.boardMats) { mesh.material = B ? mats.b : mats.c; mesh.castShadow = !B; }
    this.treeBlobs.visible = B;
    this.mMesh.material = B ? this.mMatB : this.mMatC;
    for (const d of this.doors) { d.scale.set(B ? 1 / 0.8 : 1, B ? 1 / 1.05 : 1, 1); d.position.y = B ? 0.5 : 0.52; }
    for (const s of this.signs) s.visible = !B;
    (this.root.querySelector('.hd-labels') as HTMLElement).style.display = B ? '' : 'none';
    for (const rf of this.roofs) rf.geo.setAttribute('uv', new THREE.Float32BufferAttribute(roofUVs(rf.w, rf.d, rf.h, B), 2));
    for (const w of this.waterMats) { w.roughness = B ? 0.65 : 0.18; w.opacity = B ? 0.9 : 0.86; }
    // 影：B方式は硬い影。1ドット＝影の1点（32マス四方 × 16ドット＝512）
    const sh = this.sun.shadow as any;
    if (sh.map) { sh.map.dispose(); sh.map = null; }
    if (B) {
      this.composer?.dispose(); this.composer = null; this.bloom = null; this.tilt = null;
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
      r.shadowMap.enabled = true; sh.mapSize.set(512, 512);
      sh.bias = -0.0004; sh.normalBias = 0.0;
    } else {
      sh.bias = -0.0008; sh.normalBias = 0.02;
      this.applyQuality();
    }
    this.scene.traverse(o => { const mm = (o as THREE.Mesh).material; if (mm) (Array.isArray(mm) ? mm : [mm]).forEach(x => { x.needsUpdate = true; }); });
    for (const b of [this.blobMatB, this.blobMatC]) b.needsUpdate = true;
    // B方式では「視点」「画質」は固定なので隠す（ボタンを1段に収める）
    const qb = this.root.querySelector('[data-t=q]') as HTMLButtonElement;
    qb.hidden = B; qb.textContent = `画質：${QUALITIES[this.q].name}${this.autoQ ? '（自動）' : ''}`;
    (this.root.querySelector('[data-t=view]') as HTMLButtonElement).hidden = B;
    this.root.querySelector('[data-t=mode]')!.textContent = B ? '描画：B方式' : '描画：従来';
    this.root.classList.toggle('mode-b', B);
    this.setView(this.v);
    this.setTime(this.t);
    this.resize();
  }

  private setView(i: number): void {
    this.v = i; const V = VIEWS[i];
    try { localStorage.setItem(VIEW_KEY, String(i)); } catch { /* noop */ }
    const B = this.mode === 'pixel', tilt = B ? 0 : V.tilt;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0)), m4 = new THREE.Matrix4();
    for (const b of this.boards) {
      b.at.forEach(([x, z, s], k) => { const sc = B ? b.bScale : s; b.mesh.setMatrixAt(k, m4.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(sc, sc, sc))); });
      b.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const o of [this.player.mesh, ...this.npcs.map(n => n.mesh)]) o.rotation.x = tilt;
    for (const bl of this.blobs) bl.rotation.x = -Math.PI / 2 - tilt;
    if (this.tilt) { this.tilt.uniforms.band.value = V.band; this.tilt.uniforms.amount.value = V.amount; }
    this.resize();
    this.root.querySelector('[data-t=view]')!.textContent = B ? '視点：45°固定' : `視点：${V.name}`;
  }
  private setTime(i: number): void {
    this.t = i; const T = TIMES[i];
    this.scene.background = new THREE.Color(T.sky);
    this.scene.fog = new THREE.Fog(T.fog, T.fogNear, T.fogFar);
    this.sun.color.set(T.sun); this.sun.intensity = T.sunI;
    this.hemi.color.set(T.hemiSky); this.hemi.groundColor.set(T.hemiGround); this.hemi.intensity = T.hemiI;
    this.lamps.forEach(l => { l.intensity = T.lamp; });
    this.lampGlows.forEach(s => { s.visible = T.lamp > 0; });
    if (this.bloom) { this.bloom.strength = T.bloom; this.bloom.threshold = T.bloomTh; }
    if (this.tilt) this.tilt.uniforms.tint.value.set(...T.tint);
    if (this.mode === 'pixel') {
      // 色調補正なし。ドット絵の色がそのまま出るよう光の強さを調整し、かすみも使わない
      const b = TIMES_B[i];
      this.scene.fog = null;
      this.sun.intensity = b.sunI;
      this.hemi.color.set(b.hemiSky); this.hemi.groundColor.set(b.hemiGround); this.hemi.intensity = b.hemiI;
      this.lamps.forEach(l => { l.intensity = b.lamp; });
      this.pix.glowStrength = b.glow; this.pix.tint.set(...b.tint);
      const c = new THREE.Color(b.sprite);
      for (const p of this.people) p.basic.color.copy(c);
      for (const v of this.boardMats.values()) v.b.color.copy(c);
    }
    this.root.querySelector('[data-t=time]')!.textContent = `時間：${T.name}`;
  }

  private resize = () => {
    const v = this.root.querySelector('.hd-view') as HTMLElement;
    const w = v.clientWidth, h = v.clientHeight;
    this.renderer.setSize(w, h, false);
    if (this.mode === 'pixel') {
      // 実際の画面の点の数で描く（ブラウザに引き伸ばさせない）
      const pr = this.renderer.getPixelRatio();
      const dw = Math.round(w * pr), dh = Math.round(h * pr);
      this.pix.setSize(dw, dh, w < h ? 11 : 7.5);
      // 横：1マス＝16ドット。縦：地面1マス（カメラ上では sin45° の長さ）＝16ドット
      const hw = this.pix.vw / 32, hh = this.pix.vh / 32 * Math.sin(B_PITCH);
      Object.assign(this.ortho, { left: -hw, right: hw, top: hh, bottom: -hh });
      this.ortho.updateProjectionMatrix();
      return;
    }
    this.camera.aspect = w / h;
    // 縦長の画面では少し引いて広く見せる
    const V = VIEWS[this.v];
    this.camera.fov = w < h ? V.fovP : V.fovL;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(w, h);
      const pr = this.renderer.getPixelRatio();
      if (this.tilt) this.tilt.uniforms.res.value.set(w * pr, h * pr);
    }
  };

  // ---------- 入力 ----------
  private bindInput(): void {
    const on = (el: EventTarget, ev: string, fn: any, opt?: any) => { el.addEventListener(ev, fn, opt); this.cleanups.push(() => el.removeEventListener(ev, fn, opt)); };
    this.root.querySelectorAll<HTMLElement>('.m-pad [data-d]').forEach(b => {
      const d = b.dataset.d as Dir;
      on(b, 'pointerdown', (e: Event) => { e.preventDefault(); Sound.unlock(); this.held = d; b.classList.add('on'); this.advance(); });
      const off = (e: Event) => { e.preventDefault(); if (this.held === d) this.held = null; b.classList.remove('on'); };
      on(b, 'pointerup', off); on(b, 'pointerleave', off); on(b, 'pointercancel', off);
    });
    const a = this.root.querySelector('.hd-a')!;
    on(a, 'pointerdown', (e: Event) => { e.preventDefault(); Sound.unlock(); a.classList.add('on'); this.pressA(); });
    on(a, 'pointerup', () => a.classList.remove('on'));
    on(this.root.querySelector('.hd-msg')!, 'pointerdown', (e: Event) => { e.preventDefault(); this.advance(); });
    on(this.root.querySelector('.hd-tools')!, 'click', (e: Event) => {
      const t = (e.target as HTMLElement).closest('[data-t]') as HTMLElement | null; if (!t) return;
      Sound.sfx('select');
      if (t.dataset.t === 'mode') this.applyMode(this.mode === 'pixel' ? 'classic' : 'pixel');
      if (t.dataset.t === 'view') this.setView((this.v + 1) % VIEWS.length);
      if (t.dataset.t === 'time') this.setTime((this.t + 1) % TIMES.length);
      if (t.dataset.t === 'q') { if (this.autoQ) { this.autoQ = false; this.q = 0; } else this.q = (this.q + 1) % QUALITIES.length; this.applyQuality(); }
      if (t.dataset.t === 'exit') this.exit();
    });
    const KEYS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (KEYS[e.key]) { this.held = KEYS[e.key]; e.preventDefault(); this.advance(); }
      if ((e.key === 'Enter' || e.key === ' ' || e.key === 'z') && !e.repeat) { e.preventDefault(); this.pressA(); }
    });
    on(window, 'keyup', (e: KeyboardEvent) => { if (KEYS[e.key] === this.held) this.held = null; });
    on(window, 'resize', this.resize);
  }
  private advance() { if (this.dialogNext) this.dialogNext(); }

  // ---------- マップ上のルール（2D版と同じ） ----------
  private npcPos(n: any): [number, number] { return n.gate && G.lv >= n.gate ? n.open : [n.x, n.y]; }
  private npcAt(x: number, y: number) { return this.npcs.find(o => { const [a, b] = this.npcPos(o.n); return a === x && b === y; }); }
  private walkable(x: number, y: number) { const c = (this.grid[y] || [])[x] || 'T'; return !BLOCK.has(c) && !this.npcAt(x, y); }

  private tryMove(dir: Dir, now: number) {
    this.P.dir = dir;
    const [dx, dy] = DIRS[dir], nx = this.P.x + dx, ny = this.P.y + dy;
    if (!this.walkable(nx, ny)) return;
    Object.assign(this.P, { fx: this.P.x, fy: this.P.y, x: nx, y: ny, moving: true, t0: now });
    this.P.frame ^= 1;
  }
  private async arrived() {
    const name = regionName('world', this.P.x, this.P.y);
    if (name !== this.lastRegion) {
      this.lastRegion = name;
      const el = this.root.querySelector('.hd-area')!; el.textContent = name;
      el.classList.remove('pop'); void (el as HTMLElement).offsetWidth; el.classList.add('pop');
    }
    if (DOORS.some((d: any) => d.map === 'world' && d.x === this.P.x && d.y === this.P.y)) {
      this.held = null; this.busy = true;
      await this.say(['（試作版では、建物の中にはまだ入れません）']);
      this.busy = false;
    }
  }
  private async pressA() {
    if (this.busy || this.P.moving) { this.advance(); return; }
    const [dx, dy] = DIRS[this.P.dir], tx = this.P.x + dx, ty = this.P.y + dy;
    const o = this.npcAt(tx, ty);
    this.busy = true;
    if (o) {
      const n = o.n, lines: string[] = n.gate ? (G.lv >= n.gate ? n.opened() : n.closed()) : n.talk();
      await this.say(lines.map(l => `<span class="who">${n.name}</span>${l}`));
    } else {
      const c = (this.grid[ty] || [])[tx];
      if (c === '~' || c === 'w') await this.say(['水面がきらきら光っている。', '（試作版では、ここで釣りはできません。段階3で戦闘をHD-2D化します）']);
    }
    this.busy = false;
  }
  private say(lines: string[]): Promise<void> {
    const box = this.root.querySelector('.hd-msg') as HTMLElement;
    return new Promise(async res => {
      for (const l of lines) {
        box.innerHTML = `<p>${l}</p><i class="more">▼</i>`; box.classList.add('on');
        await new Promise<void>(r => { this.dialogNext = () => { this.dialogNext = null; Sound.sfx('select'); r(); }; });
      }
      box.classList.remove('on'); res();
    });
  }

  // ---------- 毎フレーム ----------
  private loop = (now: number) => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    const P = this.P, B = this.mode === 'pixel', stepMs = B ? B_STEP_MS : STEP_MS;
    if (P.moving && now - P.t0 >= stepMs) { P.moving = false; this.arrived(); }
    if (!P.moving && this.held && !this.busy) this.tryMove(this.held, now);
    let px = P.x, py = P.y;
    if (P.moving) {
      // B方式：進み具合を「2ドット単位」にそろえ、毎フレーム同じ距離だけ動かす（カクつき防止）
      const k = B ? Math.min(1, Math.round((now - P.t0) / (1000 / 60)) * 2 / 16) : Math.min(1, (now - P.t0) / STEP_MS);
      px = P.fx + (P.x - P.fx) * k; py = P.fy + (P.y - P.fy) * k;
    }
    const step = P.moving ? (Math.floor((now - P.t0) / (stepMs / 2)) + P.frame) % 2 : 0;
    this.player.mesh.position.set(px, 0, py + 0.1);
    this.player.mesh.position.y = P.moving && !B ? Math.abs(Math.sin((now - P.t0) / STEP_MS * Math.PI)) * 0.05 : 0;
    this.setFrame(this.player, P.dir, step);
    for (const o of this.npcs) { const [x, y] = this.npcPos(o.n); o.mesh.position.set(x, 0, y + 0.1); }
    if (B) { this.renderPixel(now, px, py); this.measure(now); return; }
    // カメラ（なめらかに追う）
    this.camTarget.lerp(new THREE.Vector3(px, 0, py), 0.12);
    this.camera.position.copy(this.camTarget).add(new THREE.Vector3(...VIEWS[this.v].off));
    this.camera.lookAt(this.camTarget.x, 0.4, this.camTarget.z);
    // 太陽はプレイヤーの周りだけ影を描く（軽くするため）
    const T = TIMES[this.t];
    this.sun.position.set(this.camTarget.x + T.sunPos[0], T.sunPos[1], this.camTarget.z + T.sunPos[2]);
    this.sun.target.position.copy(this.camTarget);
    // 水の流れ・明かりのゆらぎ
    this.waterTex.forEach((t, i) => { t.offset.set((now / 9000) * (i ? 0.6 : 1), Math.sin(now / 2400) * 0.04); });
    this.lamps.forEach((l, i) => { l.intensity = T.lamp * (0.92 + Math.sin(now / 130 + i * 2) * 0.05 + Math.sin(now / 47 + i) * 0.03); });
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    this.measure(now);
  };

  // ---------- B方式の1フレーム ----------
  private renderPixel(now: number, px: number, py: number) {
    // カメラはプレイヤーにぴったり付く（位置はドットの格子にそろえる）
    const snap = (v: number) => Math.round(v * 16) / 16;
    const tx = snap(px), tz = snap(py);
    this.camTarget.set(tx, 0, tz);
    this.ortho.position.set(tx, Math.sin(B_PITCH) * B_DIST, tz + Math.cos(B_PITCH) * B_DIST);
    this.ortho.lookAt(tx, 0, tz);
    this.ortho.updateMatrixWorld();
    // 太陽：影の格子もドットにそろえ、歩いても影がチラつかないようにする
    const T = TIMES[this.t];
    const off = new THREE.Vector3(...T.sunPos), f = off.clone().normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), f).normalize();
    const up = new THREE.Vector3().crossVectors(f, right).normalize();
    const texel = 32 / 512, c = new THREE.Vector3(tx, 0, tz);
    const a = c.dot(right), b = c.dot(up);
    c.addScaledVector(right, Math.round(a / texel) * texel - a).addScaledVector(up, Math.round(b / texel) * texel - b);
    this.sun.position.copy(c).add(off); this.sun.target.position.copy(c);
    // 水：模様を「1ドットずつ」切り替えて流す（にじまない）
    this.waterTex.forEach((t, i) => { t.offset.set(Math.floor(now / (i ? 360 : 220)) / 16, 0); });
    const TB = TIMES_B[this.t];
    this.lamps.forEach((l, i) => { l.intensity = TB.lamp * (0.94 + Math.sin(now / 130 + i * 2) * 0.04 + Math.sin(now / 47 + i) * 0.02); });
    // 夜・夕方は、明かりの近くのキャラを少し明るくする
    if (TB.lamp > 0) {
      const base = new THREE.Color(TB.sprite), warm = new THREE.Color('#ffc070');
      for (const p of this.people) {
        let k = 0; for (const l of this.lamps) k += Math.max(0, 1 - p.mesh.position.distanceTo(l.position) / 3.5);
        p.basic.color.copy(base).lerp(warm, Math.min(0.8, k * 0.8 * (TB.lamp / 4.5)));
      }
    }
    this.pix.render(this.scene, this.ortho, TB.glow > 0);
    // 看板の文字の位置
    const v = this.root.querySelector('.hd-view') as HTMLElement, w = v.clientWidth, h = v.clientHeight;
    for (const L of this.labels) {
      const p = L.at.clone().project(this.ortho);
      const x = (p.x * 0.5 + 0.5) * w, y = (-p.y * 0.5 + 0.5) * h;
      L.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      L.el.style.visibility = x < -40 || x > w + 40 || y < -20 || y > h + 20 ? 'hidden' : '';
    }
  }

  // FPS を測り、重ければ自動で画質を下げる
  private measure(now: number) {
    this.frames++;
    if (now - this.fpsT < 1000) return;
    const fps = this.frames * 1000 / (now - this.fpsT);
    this.frames = 0; this.fpsT = now;
    const el = this.root.querySelector('.hd-fps') as HTMLElement;
    el.textContent = this.mode === 'pixel' ? `${Math.round(fps)} fps・1ドット=${this.pix.k}点` : `${Math.round(fps)} fps`;
    el.classList.toggle('bad', fps < 40);
    if (this.mode === 'classic' && this.autoQ && fps < 40 && this.q < QUALITIES.length - 1) {
      if (++this.lowCount >= 2) { this.lowCount = 0; this.q++; this.applyQuality(); }
    } else this.lowCount = 0;
  }

  private exit() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.cleanups.forEach(f => f());
    this.composer?.dispose();
    this.pix.dispose();
    this.scene.traverse(o => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      mats.forEach(x => x.dispose());
    });
    texCache.forEach(t => t.dispose()); texCache.clear();
    this.renderer.dispose();
    this.root.remove();
    this.onExit();
  }
}
