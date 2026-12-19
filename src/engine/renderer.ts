import type { Layer, Model, Vertex, View } from "./model.ts";
import type { Pose } from "./motion.ts";

const vertexSource = `#version 300 es
in vec2 position;
in vec4 uv;
in vec4 bounds;
in float opacity;
in float corner;
out vec3 barycentric;
uniform vec4 camera;
uniform vec2 texel;
out vec4 vUV;
flat out vec4 vBounds;
flat out float vAlpha;
void main() {
  gl_Position = vec4((position - camera.xy) * camera.zw, 0., 1.);
  vUV = uv * texel.xyxy;
  vBounds = bounds * texel.xyxy;
  vAlpha = opacity;
  barycentric = vec3(0.);
  barycentric[int(corner)] = 1.;
}`;

const fragmentSource = `#version 300 es
precision highp float;
uniform sampler2D art;
uniform bool wire;
in vec3 barycentric;
in vec4 vUV;
flat in vec4 vBounds;
flat in float vAlpha;
out vec4 color;
void main() {
  // The pupil and glints can leave their rectangles. The white and its mask must
  // use identical UV derivatives, or a closing lid selects two different mip levels.
  bool masked = vUV.z >= 0.;
  vec2 uv = masked ? clamp(vUV.xy, vBounds.xy, vBounds.zw) : vUV.xy;
  color = texture(art, uv) * vAlpha;
  if (masked) color *= texture(art, vUV.zw).a;
  if (wire) {
    vec3 d = smoothstep(vec3(0.), 1.45 * fwidth(barycentric), barycentric);
    float edge = 1. - min(d.x, min(d.y, d.z));
    color.rgb = mix(color.rgb, vec3(.03, .78, .96) * color.a, edge * .86);
  }
}`;

function program(gl: WebGL2RenderingContext) {
  const result = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader)!);
    gl.attachShader(result, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(result)!);
  gl.useProgram(result);
  return result;
}

const stride = 12;

function grid(layer: Layer, start: number, triangles: number[]) {
  const { columns, rows, region, mask } = layer;
  const box = mask ?? region;
  const count = (columns + 1) * (rows + 1);
  const rest = new Float32Array(count * 2);
  for (let row = 0, i = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++, i++) {
      rest[i * 2] = box.x + (box.width * col) / columns;
      rest[i * 2 + 1] = box.y + (box.height * row) / rows;
      const a = start + i,
        b = a + columns + 1;
      if (col < columns && row < rows) {
        triangles.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  return { layer, rest, start: start * stride };
}

/** No RAF, input bindings or global model state. The host owns the canvas and clock. */
export async function createRenderer(canvas: HTMLCanvasElement, model: Model) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
  });
  if (!gl) throw new Error("WebGL 2 を有効にしてください。");
  const image = new Image();
  image.src = model.texture;
  await image.decode();
  const shader = program(gl);
  const camera = gl.getUniformLocation(shader, "camera");
  const wire = gl.getUniformLocation(shader, "wire");
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform2f(gl.getUniformLocation(shader, "texel"), 1 / image.width, 1 / image.height);
  gl.enable(gl.BLEND);

  const triangles: number[] = [];
  let count = 0;
  // Keep contiguous layers in a single draw, including all the bangs' shadows.
  const batches: { atop: boolean; start: number; count: number }[] = [];
  const grids = model.layers.map((layer) => {
    const atop = layer.blend === "atop";
    let batch = batches.at(-1);
    if (!batch || batch.atop !== atop) {
      batch = { atop, start: triangles.length, count: 0 };
      batches.push(batch);
    }
    const mesh = grid(layer, count, triangles);
    count += mesh.rest.length / 2;
    batch.count = triangles.length - batch.start;
    return mesh;
  });
  const indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(triangles), gl.STATIC_DRAW);
  const buffer = gl.createBuffer();
  const data = new Float32Array(count * stride);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  let offset = 0;
  for (const [name, n] of [
    ["position", 2],
    ["uv", 4],
    ["bounds", 4],
    ["opacity", 1],
    ["corner", 1],
  ] as const) {
    const loc = gl.getAttribLocation(shader, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, offset * 4);
    offset += n;
  }
  for (const {
    layer: { region: r, mask, columns },
    rest,
    start,
  } of grids) {
    for (let i = 0, j = start; i < rest.length; i += 2, j += stride) {
      data[j + 2] = r.u + rest[i] - r.x;
      data[j + 3] = r.v + rest[i + 1] - r.y;
      data[j + 4] = mask ? mask.u + rest[i] - mask.x : -1;
      data[j + 5] = mask ? mask.v + rest[i + 1] - mask.y : -1;
      data[j + 6] = r.u + 0.5;
      data[j + 7] = r.v + 0.5;
      data[j + 8] = r.u + r.width - 0.5;
      data[j + 9] = r.v + r.height - 0.5;
      // Three-colour each grid along its diagonals. Each indexed triangle
      // then has all three basis vectors, with no line pass or split vertices.
      const col = (i / 2) % (columns + 1);
      const row = Math.floor(i / 2 / (columns + 1));
      data[j + 11] = (col + 2 * row) % 3;
    }
  }
  const hidden = new Set<string>();
  const p: Vertex = { x: 0, y: 0, sampleX: 0, sampleY: 0 };
  return {
    image,
    hidden,
    draw(pose: Pose, view: View | null, mesh = false, solo?: string) {
      model.evaluate(pose);
      for (const { layer, rest, start } of grids) {
        const visible = solo
          ? layer.id === solo
          : !hidden.has(layer.id) && !(layer.parent && hidden.has(layer.parent));
        const { region: r } = layer;
        if (!visible || (!solo && !layer.opacity)) {
          // Collapse hidden triangles so they cost no fill and have no wire overlay.
          for (let j = start; j < start + (rest.length / 2) * stride; j += stride)
            data[j] = data[j + 1] = 0;
          continue;
        }
        for (let i = 0, j = start; i < rest.length; i += 2, j += stride) {
          const x = rest[i],
            y = rest[i + 1];
          const mask = layer.mask;
          if (solo) {
            // Inspect the complete source, including retracted lids and the hidden part of an iris.
            p.x = p.sampleX = mask ? r.x + ((x - mask.x) * r.width) / mask.width : x;
            p.y = p.sampleY = mask ? r.y + ((y - mask.y) * r.height) / mask.height : y;
          } else layer.deform(x, y, p);
          data[j] = p.x;
          data[j + 1] = p.y;
          if (mask) {
            data[j + 2] = r.u + p.sampleX - r.x;
            data[j + 3] = r.v + p.sampleY - r.y;
            data[j + 4] = solo ? -1 : mask.u + x - mask.x;
          }
          data[j + 10] = solo ? 1 : layer.opacity;
        }
      }
      // An export keeps the native scale unless the current jump or gust
      // would crop a deformed layer. The interactive camera never auto-pumps.
      if (!view) {
        const x = model.width / 2,
          y = model.height / 2;
        let scale = 1;
        for (let j = 0; j < data.length; j += stride) {
          if (data[j] === 0 && data[j + 1] === 0) continue;
          scale = Math.min(scale, x / Math.abs(data[j] - x), y / Math.abs(data[j + 1] - y));
        }
        view = { x, y, scale };
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(
        camera,
        view.x,
        view.y,
        (2 * view.scale) / canvas.width,
        (-2 * view.scale) / canvas.height,
      );
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.uniform1i(wire, mesh ? 1 : 0);
      for (const batch of batches) {
        // Premultiplied source-atop clips a shadow to the already drawn
        // receivers, including their soft edges. Solo shows the complete art.
        gl.blendFunc(batch.atop && !solo ? gl.DST_ALPHA : gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawElements(
          gl.TRIANGLES,
          batch.count,
          gl.UNSIGNED_INT,
          batch.start * Uint32Array.BYTES_PER_ELEMENT,
        );
      }
    },
    dispose() {
      gl.deleteProgram(shader);
      gl.deleteBuffer(indices);
      gl.deleteBuffer(buffer);
      gl.deleteTexture(texture);
    },
  };
}
