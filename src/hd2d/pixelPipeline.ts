// =============================================================
// B方式の描画：小さく描いて、整数倍でくっきり拡大する
//  1) 景色を「ドット1個＝1点」の小さな画面（仮想解像度）に描く
//  2) 明かりだけを別に描き、ぼかして「光のにじみ」を作る（なめらか）
//  3) 実際の画面に、景色は整数倍・最近傍（くっきり）、にじみはなめらかに重ねる
// =============================================================
import * as THREE from 'three';

const FULLSCREEN_VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class PixelPipeline {
  /** 拡大率（ドット1個が画面の何点になるか。整数） */
  k = 1;
  /** 仮想解像度（ドット単位） */
  vw = 1; vh = 1;
  /** 実際の画面の大きさ（デバイスの点） */
  dw = 1; dh = 1;
  glowStrength = 0;
  readonly tint = new THREE.Vector3(1, 1, 1);
  vignette = 0.15;
  /** 色づくり（B＋光のみ。0 のときは何もしない） */
  readonly grade = { on: 0, sat: 1, contrast: 1, shadow: new THREE.Vector3(1, 1, 1), high: new THREE.Vector3(1, 1, 1) };

  private base: THREE.WebGLRenderTarget;
  private glowA: THREE.WebGLRenderTarget;
  private glowB: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private comp: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private clear = new THREE.Color();

  constructor(private renderer: THREE.WebGLRenderer) {
    const opt = { type: THREE.HalfFloatType, depthBuffer: true };
    this.base = new THREE.WebGLRenderTarget(1, 1, { ...opt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const gopt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.glowA = new THREE.WebGLRenderTarget(1, 1, gopt);
    this.glowB = new THREE.WebGLRenderTarget(1, 1, gopt);
    this.comp = new THREE.ShaderMaterial({
      uniforms: {
        tBase: { value: this.base.texture }, tGlow: { value: this.glowA.texture },
        vsize: { value: new THREE.Vector2(1, 1) }, off: { value: new THREE.Vector2() }, dsize: { value: new THREE.Vector2(1, 1) },
        k: { value: 1 }, glow: { value: 0 }, vig: { value: this.vignette }, tint: { value: this.tint },
        gOn: { value: 0 }, gSat: { value: 1 }, gCon: { value: 1 }, gShadow: { value: this.grade.shadow }, gHigh: { value: this.grade.high },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */`
        uniform sampler2D tBase, tGlow; uniform vec2 vsize, off, dsize; uniform float k, glow, vig; uniform vec3 tint;
        uniform float gOn, gSat, gCon; uniform vec3 gShadow, gHigh;
        void main(){
          vec2 p = gl_FragCoord.xy - off;
          vec2 cell = floor(p / k);                                  // どのドットか（整数）
          vec4 c = texture2D(tBase, (cell + 0.5) / vsize);           // ドットの中心だけを読む → くっきり
          if (gOn > 0.5) {                                           // 時間帯ごとの色づくり（日なたと日陰で色味を変える）
            float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
            c.rgb = mix(vec3(l), c.rgb, gSat);
            c.rgb = (c.rgb - 0.5) * gCon + 0.5;
            c.rgb *= mix(gShadow, gHigh, smoothstep(0.12, 0.8, l));
            c.rgb = max(c.rgb, 0.0);
          }
          c.rgb += texture2D(tGlow, p / (vsize * k)).rgb * glow;     // 光のにじみはなめらかに
          c.rgb *= tint;
          vec2 q = gl_FragCoord.xy / dsize - 0.5;
          c.rgb *= 1.0 - vig * dot(q, q) * 1.5;
          gl_FragColor = vec4(c.rgb, 1.0);
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */`
        uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
          c += (texture2D(tSrc, vUv + dir * 1.385).rgb + texture2D(tSrc, vUv - dir * 1.385).rgb) * 0.316;
          c += (texture2D(tSrc, vUv + dir * 3.231).rgb + texture2D(tSrc, vUv - dir * 3.231).rgb) * 0.070;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.comp);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /**
   * 画面の大きさから拡大率を決める。
   * 短い辺に「tilesShort マス」くらいが入るよう、ドット1個＝k 点（整数）にする。
   */
  setSize(devW: number, devH: number, tilesShort: number): void {
    this.dw = devW; this.dh = devH;
    this.k = Math.max(1, Math.round(Math.min(devW, devH) / (16 * tilesShort)));
    this.vw = Math.ceil(devW / this.k); this.vh = Math.ceil(devH / this.k);
    this.base.setSize(this.vw, this.vh);
    const gw = Math.max(1, Math.ceil(this.vw / 2)), gh = Math.max(1, Math.ceil(this.vh / 2));
    this.glowA.setSize(gw, gh); this.glowB.setSize(gw, gh);
    const u = this.comp.uniforms;
    u.vsize.value.set(this.vw, this.vh);
    u.dsize.value.set(devW, devH);
    u.k.value = this.k;
    // 余りは上下左右に均等に切り落とす（中央合わせ）
    u.off.value.set(Math.floor((devW - this.vw * this.k) / 2), Math.floor((devH - this.vh * this.k) / 2));
  }

  render(scene: THREE.Scene, camera: THREE.Camera, withGlow: boolean): void {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    r.getClearColor(this.clear); const prevAlpha = r.getClearAlpha();
    // 1) 景色（レイヤー0）
    camera.layers.set(0);
    r.setRenderTarget(this.base); r.clear(); r.render(scene, camera);
    // 2) 明かり（レイヤー1）だけを描いてぼかす
    const glowOn = withGlow && this.glowStrength > 0;
    if (glowOn) {
      const bg = scene.background, fog = scene.fog;
      scene.background = null; scene.fog = null;
      camera.layers.set(1);
      r.setClearColor(0x000000, 1);
      r.setRenderTarget(this.glowA); r.clear(); r.render(scene, camera);
      camera.layers.set(0);
      scene.background = bg; scene.fog = fog;
      this.quad.material = this.blur;
      const gw = this.glowA.width, gh = this.glowA.height;
      for (let i = 0; i < 2; i++) {
        this.blur.uniforms.tSrc.value = this.glowA.texture; this.blur.uniforms.dir.value.set(1 / gw, 0);
        r.setRenderTarget(this.glowB); r.render(this.quadScene, this.quadCam);
        this.blur.uniforms.tSrc.value = this.glowB.texture; this.blur.uniforms.dir.value.set(0, 1 / gh);
        r.setRenderTarget(this.glowA); r.render(this.quadScene, this.quadCam);
      }
      r.setClearColor(this.clear, prevAlpha);
    }
    // 3) 画面へ（整数倍・くっきり）
    this.quad.material = this.comp;
    this.comp.uniforms.glow.value = glowOn ? this.glowStrength : 0;
    this.comp.uniforms.vig.value = this.vignette;
    const u = this.comp.uniforms, g = this.grade;
    u.gOn.value = g.on; u.gSat.value = g.sat; u.gCon.value = g.contrast;
    r.setRenderTarget(prevTarget);
    r.render(this.quadScene, this.quadCam);
  }

  dispose(): void {
    this.base.dispose(); this.glowA.dispose(); this.glowB.dispose();
    this.comp.dispose(); this.blur.dispose(); this.quad.geometry.dispose();
  }
}
