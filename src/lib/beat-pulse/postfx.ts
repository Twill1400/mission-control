// One WebGL pass over the finished 2D frame: glow (bloom), RGB split,
// glitch, zoom (motion) blur and film grain. Falls back to a plain copy.
// An optional overlay (the lyrics) is laid on top afterwards, untouched by any effect.

export type PostParams = {
  glow: number; // 0–1.5
  rgb: number; // 0–1.5
  glitch: number; // 0–1.5
  blur: number; // 0–1.5
  grain: number; // 0–1
  time: number; // seconds
};

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
precision mediump float;
uniform sampler2D u_tex;
uniform sampler2D u_over;
uniform vec2 u_res;
uniform float u_time, u_glow, u_rgb, u_glitch, u_blur, u_grain, u_hasOver;
varying vec2 v_uv;

float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 split(vec2 uv, vec2 off) {
  return vec3(texture2D(u_tex, uv + off).r, texture2D(u_tex, uv).g, texture2D(u_tex, uv - off).b);
}

void main() {
  vec2 uv = v_uv;
  float tick = floor(u_time * 18.0);
  vec2 extra = vec2(0.0);

  // Glitch: shove random horizontal slices sideways and split their colour.
  if (u_glitch > 0.001) {
    float slice = floor(uv.y * 28.0);
    if (rand(vec2(slice, tick)) < u_glitch * 0.45) {
      float shift = (rand(vec2(slice + 7.0, tick)) - 0.5) * 0.18 * u_glitch;
      uv.x += shift;
      extra = vec2(0.012 * u_glitch, 0.0);
    }
  }

  vec2 dir = uv - 0.5;
  vec2 off = dir * 0.035 * u_rgb + extra;

  // Zoom blur: average samples pulled toward the centre.
  vec3 col;
  if (u_blur > 0.001) {
    col = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float t = float(i) / 11.0;
      col += split(uv - dir * t * 0.08 * u_blur, off);
    }
    col /= 12.0;
  } else {
    col = split(uv, off);
  }

  // Glow: bright parts bleed outward.
  if (u_glow > 0.001) {
    vec3 bloom = vec3(0.0);
    vec2 px = 1.0 / u_res;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 0.3927;
      float r = (i < 8) ? 10.0 : 24.0;
      vec2 o = vec2(cos(a), sin(a)) * r * px * (u_res.y / 540.0);
      vec3 s = texture2D(u_tex, uv + o).rgb;
      bloom += max(s - 0.55, 0.0);
    }
    col += bloom / 16.0 * 2.2 * u_glow;
  }

  // Film grain.
  if (u_grain > 0.001) {
    col += (rand(uv * u_res + fract(u_time) * 97.0) - 0.5) * 0.14 * u_grain;
  }

  // Overlay, sampled at the untouched position: no effect reaches it.
  if (u_hasOver > 0.5) {
    vec4 over = texture2D(u_over, v_uv);
    col = mix(col, over.rgb, over.a);
  }

  gl_FragColor = vec4(col, 1.0);
}`;

export class PostFX {
  private gl: WebGLRenderingContext | null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private prog: WebGLProgram | null = null;
  private tex: WebGLTexture | null = null;
  private overTex: WebGLTexture | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};

  constructor(private out: HTMLCanvasElement) {
    this.gl = out.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!this.gl || !this.init(this.gl)) {
      this.gl = null;
      this.ctx2d = out.getContext("2d");
    }
  }

  get supported() {
    return !!this.gl;
  }

  /** Gives the graphics memory back straight away; browsers only allow a few of these at once. */
  dispose() {
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private init(gl: WebGLRenderingContext) {
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error("beat-pulse shader:", gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const texture = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.overTex = texture();
    // Start with one clear pixel so the overlay slot is always valid.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.tex = texture();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const n of ["u_tex", "u_over", "u_res", "u_time", "u_glow", "u_rgb", "u_glitch", "u_blur", "u_grain", "u_hasOver"]) {
      this.loc[n] = gl.getUniformLocation(prog, n);
    }
    this.prog = prog;
    return true;
  }

  render(src: HTMLCanvasElement, p: PostParams, overlay: HTMLCanvasElement | null = null) {
    const W = this.out.width;
    const H = this.out.height;
    const gl = this.gl;
    if (!gl || !this.prog) {
      this.ctx2d?.drawImage(src, 0, 0, W, H);
      if (overlay) this.ctx2d?.drawImage(overlay, 0, 0, W, H);
      return;
    }
    gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.overTex);
    if (overlay) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, overlay);
    gl.uniform1i(this.loc.u_over, 1);
    gl.uniform1f(this.loc.u_hasOver, overlay ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.uniform1i(this.loc.u_tex, 0);
    gl.uniform2f(this.loc.u_res, W, H);
    gl.uniform1f(this.loc.u_time, p.time);
    gl.uniform1f(this.loc.u_glow, p.glow);
    gl.uniform1f(this.loc.u_rgb, p.rgb);
    gl.uniform1f(this.loc.u_glitch, p.glitch);
    gl.uniform1f(this.loc.u_blur, p.blur);
    gl.uniform1f(this.loc.u_grain, p.grain);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
