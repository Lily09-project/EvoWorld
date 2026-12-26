// Draws thousands of small pictures in one call. Only used for crowds, so a missing or lost graphics card
// simply means the page keeps drawing them one by one.
const vertex = `#version 300 es
in vec2 corner;
in vec4 place;
in vec2 cell;
uniform vec2 view;
uniform vec3 sheet;
out vec2 at;
out float fade;
void main() {
  vec2 p = (place.xy + (corner * 2.0 - 1.0) * place.z) / view * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  at = (cell + corner * sheet.z) / sheet.xy;
  fade = place.w;
}`;
const fragment = `#version 300 es
precision mediump float;
in vec2 at;
in float fade;
uniform sampler2D picture;
out vec4 color;
void main() {
  color = texture(picture, at) * fade;
}`;
const stride = 6;
export class Sprites {
  private canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private rows = new Float32Array(stride * 1024);
  private count = 0;
  private view: WebGLUniformLocation | null;
  /** Set when the sheet has a new picture. */
  dirty = true;
  lost = false;
  constructor(
    private sheet: HTMLCanvasElement,
    private cell: number,
  ) {
    const gl = this.canvas.getContext("webgl2", {
      antialias: false,
      depth: false,
      failIfMajorPerformanceCaveat: true,
    });
    if (!gl) throw Error("WebGL 2 is not available");
    this.gl = gl;
    this.canvas.addEventListener("webglcontextlost", () => (this.lost = true));
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program) ?? "WebGL program failed");
    gl.useProgram(program);
    this.view = gl.getUniformLocation(program, "view");
    gl.uniform3f(
      gl.getUniformLocation(program, "sheet"),
      sheet.width,
      sheet.height,
      cell,
    );
    const attribute = (
      name: string,
      size: number,
      step: number,
      from: number,
    ) => {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, step * 4, from * 4);
      return at;
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    attribute("corner", 2, 2, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.vertexAttribDivisor(attribute("place", 4, stride, 0), 1);
    gl.vertexAttribDivisor(attribute("cell", 2, stride, 4), 1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** Position and radius are in pixels of the target canvas. */
  add(
    x: number,
    y: number,
    radius: number,
    alpha: number,
    sheetX: number,
    sheetY: number,
  ) {
    const at = this.count++ * stride;
    if (at === this.rows.length) {
      const wider = new Float32Array(this.rows.length * 2);
      wider.set(this.rows);
      this.rows = wider;
    }
    this.rows.set([x, y, radius, alpha, sheetX, sheetY], at);
  }
  /** Returns a transparent picture of everything added since the last call. */
  flush(width: number, height: number) {
    const { gl, canvas } = this;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.uniform2f(this.view, width, height);
    if (this.dirty) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        this.sheet,
      );
      this.dirty = false;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.rows.subarray(0, this.count * stride),
      gl.STREAM_DRAW,
    );
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    this.count = 0;
    return canvas;
  }
}
