import * as THREE from 'three';

const quadVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const common = /* glsl */ `
  uniform vec2 resolution;
  uniform float speed;
  uniform float time;
  uniform float flash;
  varying vec2 vUv;
  float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float speedLines(vec2 uv) {
    vec2 p = uv - vec2(0.5, 0.58);
    p.x *= resolution.x / resolution.y;
    float ang = atan(p.y, p.x);
    float r = length(p);
    float slot = floor(ang * 38.0);
    float on = step(0.86, hash11(slot * 7.13 + floor(time * 14.0)));
    float jitter = hash11(slot + floor(time * 14.0) * 3.1) * 0.25;
    float mask = smoothstep(0.38 + jitter, 0.78 + jitter, r);
    float thin = 1.0 - smoothstep(0.0, 0.5, abs(fract(ang * 38.0) - 0.5) * 2.0 - 0.2);
    return on * mask * thin * speed;
  }
`;

/** Screen-space halftone dots in the shadows, speed lines, hit flash and a soft vignette. */
const compositeFragment = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float dotSize;
  uniform vec3 inkTint;
  ${common}
  void main() {
    vec4 c = texture2D(tDiffuse, vUv);
    // The target stores sRGB but sampling returns linear; judge darkness perceptually.
    float lum = dot(pow(c.rgb, vec3(0.4545)), vec3(0.299, 0.587, 0.114));
    vec2 p = gl_FragCoord.xy / dotSize;
    vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p;
    float d = length(fract(q) - 0.5);
    float radius = clamp((0.62 - lum) * 0.85, 0.0, 0.48);
    float aa = 0.6 / dotSize;
    float dots = 1.0 - smoothstep(radius - aa, radius + aa, d);
    vec3 col = mix(c.rgb, c.rgb * inkTint, dots * 0.55);
    // Paper-white highlight dots in bright areas for the printed look.
    float hr = clamp((lum - 0.78) * 0.9, 0.0, 0.3);
    float hl = 1.0 - smoothstep(hr - aa, hr + aa, length(fract(q + 0.5) - 0.5));
    col = mix(col, vec3(1.0, 0.97, 0.9), hl * 0.25);
    col = mix(col, vec3(1.0, 0.97, 0.88), speedLines(vUv) * 0.6);
    vec2 v = vUv - 0.5;
    col *= 1.0 - dot(v, v) * 0.55;
    col = mix(col, vec3(1.0, 0.95, 0.85), flash);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Low quality: no render target, just an alpha overlay for speed lines and flash. */
const overlayFragment = /* glsl */ `
  ${common}
  void main() {
    float a = max(speedLines(vUv) * 0.55, flash);
    gl_FragColor = vec4(1.0, 0.96, 0.88, a);
  }
`;

export class PostFX {
  private target: THREE.WebGLRenderTarget | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private composite: THREE.ShaderMaterial;
  private overlay: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private uniforms = {
    tDiffuse: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    dotSize: { value: 5 },
    speed: { value: 0 },
    time: { value: 0 },
    flash: { value: 0 },
    inkTint: { value: new THREE.Color(0.42, 0.32, 0.55) },
  };
  enabled = true;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.composite = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: quadVertex,
      fragmentShader: compositeFragment,
      depthTest: false,
      depthWrite: false,
    });
    this.overlay = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: quadVertex,
      fragmentShader: overlayFragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.composite);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Tint of the halftone shadow dots (themes set this). */
  setInk(color: number): void {
    this.uniforms.inkTint.value.set(color);
  }

  setSize(w: number, h: number, dpr: number): void {
    const pw = Math.floor(w * dpr);
    const ph = Math.floor(h * dpr);
    this.uniforms.resolution.value.set(pw, ph);
    this.uniforms.dotSize.value = Math.max(3, 4.2 * dpr);
    if (!this.enabled) {
      this.target?.dispose();
      this.target = null;
      return;
    }
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(pw, ph, { samples: 4, type: THREE.UnsignedByteType });
      this.target.texture.colorSpace = THREE.SRGBColorSpace;
    } else {
      this.target.setSize(pw, ph);
    }
  }

  render(scene: THREE.Scene, camera: THREE.Camera, speed01: number, time: number, flash: number): void {
    const u = this.uniforms;
    u.speed.value = speed01;
    u.time.value = time;
    u.flash.value = flash;
    const r = this.renderer;
    if (this.enabled && this.target) {
      r.setRenderTarget(this.target);
      r.render(scene, camera);
      r.setRenderTarget(null);
      u.tDiffuse.value = this.target.texture;
      this.quad.material = this.composite;
      r.render(this.scene, this.camera);
    } else {
      r.render(scene, camera);
      if (speed01 > 0.01 || flash > 0.01) {
        const auto = r.autoClear;
        r.autoClear = false;
        this.quad.material = this.overlay;
        r.render(this.scene, this.camera);
        r.autoClear = auto;
      }
    }
  }
}
