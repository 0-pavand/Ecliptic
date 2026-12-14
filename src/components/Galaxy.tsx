import React, { useEffect, useRef } from 'react';
import { detectSoftwareWebGL } from '@/lib/webgl';
import { cn } from '@/lib/utils';
import './Galaxy.css';

export interface GalaxyProps {
  starColors?: string[];
  density?: number;
  glowIntensity?: number;
  flareIntensity?: number;
  twinkleIntensity?: number;
  starSpeed?: number;
  rotationSpeed?: number;
  layers?: number;
  opacity?: number;
  disableAnimation?: boolean;
  clickWarp?: boolean;
  mouseRepulsion?: boolean;
  repulsionStrength?: number;
  dpr?: number;
  focal?: [number, number];
  rotation?: [number, number];
  transparent?: boolean;
  className?: string;
}

const MAX_COLORS = 6;
const DEFAULT_STAR_COLORS = ['#F4EFE6', '#F59E0B', '#22D3EE'];

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform vec2 u_focal;
uniform vec2 u_rotation;
uniform float u_density;
uniform float u_glowIntensity;
uniform float u_flareIntensity;
uniform float u_twinkleIntensity;
uniform float u_starSpeed;
uniform float u_rotationSpeed;
uniform int u_layers;
uniform float u_opacity;
uniform vec2 u_mouse;
uniform float u_mouseActive;
uniform float u_mouseRepulsion;
uniform float u_repulsionStrength;
uniform float u_warp;
uniform float u_transparent;
uniform int u_colorCount;
uniform vec3 u_starColors[${MAX_COLORS}];

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

mat2 rot2d(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

vec3 pickStarColor(float r) {
  if (u_colorCount <= 1) {
    return u_starColors[0];
  }
  if (u_colorCount == 3) {
    // Authentic photometric distribution: bone-white majority, G-type solar amber, crisp cyan accents
    if (r < 0.64) return u_starColors[0];
    if (r < 0.86) return u_starColors[1];
    return u_starColors[2];
  }
  float scaled = r * float(u_colorCount);
  int idx = int(floor(scaled));
  if (idx >= u_colorCount) idx = u_colorCount - 1;
  return u_starColors[idx];
}

float starShape(vec2 uv, float flareScale, float glowScale) {
  float d = length(uv);
  // Crisp pinpoint star core + controlled optical glow halo
  float core = 0.011 / max(d, 0.002);
  float halo = (0.042 * glowScale) / max(d * d + 0.012, 0.004);

  // Fine, razor-sharp 4-point telescope diffraction spikes
  float rays = max(0.0, 1.0 - abs(uv.x * uv.y * 1850.0)) * smoothstep(0.52, 0.02, d);
  vec2 rotUv = rot2d(0.78539816) * uv;
  float diagRays = max(0.0, 1.0 - abs(rotUv.x * rotUv.y * 2400.0)) * 0.24 * smoothstep(0.36, 0.02, d);

  float m = core * 0.56 + halo * 0.22 + (rays + diagRays) * 0.52 * flareScale;
  m *= smoothstep(0.58, 0.04, d);
  return m;
}

vec3 starLayer(vec2 uv, float layerSeed, float time) {
  vec3 col = vec3(0.0);
  vec2 gv = fract(uv) - 0.5;
  vec2 id = floor(uv);

  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offs = vec2(float(x), float(y));
      vec2 cellId = id + offs;
      float n = hash21(cellId + layerSeed * 19.37);

      // Sparsity proportional to density while keeping deep-field clarity
      float presenceThreshold = clamp(0.56 - u_density * 0.36, 0.12, 0.72);
      if (n < presenceThreshold) continue;

      float nx = fract(n * 34.57);
      float ny = fract(n * 347.83);
      vec2 starPos = (offs + vec2(nx, ny) - 0.5) * 0.82;

      vec2 diff = gv - starPos;
      float sizeSeed = fract(n * 91.73);
      float size = mix(0.24, 0.74, pow(sizeSeed, 2.0));

      // Brighter stars show diffraction flares; dimmer stars stay pinpoint sharp
      float flare = smoothstep(0.48, 0.74, size) * u_flareIntensity;
      float star = starShape(diff / max(size, 0.18), flare, u_glowIntensity) * (size * 1.18);

      // Gentle stellar scintillation
      float twinklePhase = time * (1.25 + fract(n * 17.3) * 2.3) + n * 62.8318;
      float twinkle = mix(1.0, 0.52 + 0.48 * sin(twinklePhase), u_twinkleIntensity);

      vec3 starCol = pickStarColor(fract(n * 217.91));
      col += star * starCol * twinkle;
    }
  }

  return col;
}

void main() {
  float minDim = max(min(u_resolution.x, u_resolution.y), 1.0);
  vec2 uv = (gl_FragCoord.xy - u_resolution * u_focal) / minDim;

  // Gentle cursor repulsion in aspect-corrected space
  if (u_mouseRepulsion > 0.5 && u_mouseActive > 0.001) {
    vec2 mousePos = (u_mouse * u_resolution - u_resolution * u_focal) / minDim;
    vec2 delta = uv - mousePos;
    float dist = length(delta);
    float influence = exp(-dist * dist * 6.0) * u_mouseActive;
    vec2 dir = dist > 0.0001 ? (delta / dist) : vec2(0.0);
    uv += dir * influence * 0.048 * u_repulsionStrength;
  }

  // Optional click warp pulse
  if (u_warp > 0.001) {
    float r = length(uv);
    uv *= 1.0 - u_warp * 0.14 * exp(-r * 1.4);
  }

  // Base orientation + slow sidereal drift
  mat2 baseRot = mat2(u_rotation.x, -u_rotation.y, u_rotation.y, u_rotation.x);
  uv = baseRot * uv;
  uv = rot2d(u_time * u_rotationSpeed * 0.18) * uv;

  vec3 acc = vec3(0.0);
  int layerCount = clamp(u_layers, 1, 8);
  float fLayers = float(layerCount);
  float densityScale = mix(0.7, 1.35, clamp(u_density, 0.1, 2.0));

  for (int i = 0; i < 8; i++) {
    if (i >= layerCount) break;
    float fi = float(i);
    float depth = fract(fi / fLayers + u_time * u_starSpeed * 0.055);
    float scale = mix(14.5, 2.4, depth) * densityScale;
    float fade = smoothstep(0.0, 0.2, depth) * smoothstep(1.0, 0.78, depth);
    vec2 layerUv = uv * scale + vec2(fi * 7.31, fi * 13.17);
    acc += starLayer(layerUv, fi + 1.0, u_time) * fade;
  }

  // Soft filmic shoulder preventing harsh white blowout while preserving crisp brightness
  vec3 col = acc / (1.0 + acc * 0.35);
  float lum = max(col.r, max(col.g, col.b));
  float alpha = clamp(lum * 1.95, 0.0, 1.0) * u_opacity;

  if (u_transparent > 0.5) {
    // Non-premultiplied RGBA so u_opacity scales cleanly once
    fragColor = vec4(min(col * 1.35, vec3(1.0)), alpha);
  } else {
    fragColor = vec4(min(col * u_opacity * 1.35, vec3(1.0)), 1.0);
  }
}
`;

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return [r / 255, g / 255, b / 255];
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return [0.957, 0.937, 0.902];
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const Galaxy: React.FC<GalaxyProps> = ({
  starColors = DEFAULT_STAR_COLORS,
  density = 0.9,
  glowIntensity = 0.45,
  flareIntensity = 0.65,
  twinkleIntensity = 0.25,
  starSpeed = 0.22,
  rotationSpeed = 0.05,
  layers = 4,
  opacity = 0.55,
  disableAnimation = false,
  clickWarp = false,
  mouseRepulsion = true,
  repulsionStrength = 1.2,
  dpr = 1.5,
  focal = [0.5, 0.5],
  rotation = [1.0, 0.0],
  transparent = true,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef({
    starColors,
    density,
    glowIntensity,
    flareIntensity,
    twinkleIntensity,
    starSpeed,
    rotationSpeed,
    layers,
    opacity,
    disableAnimation,
    clickWarp,
    mouseRepulsion,
    repulsionStrength,
    dpr,
    focal,
    rotation,
    transparent,
  });

  propsRef.current = {
    starColors,
    density,
    glowIntensity,
    flareIntensity,
    twinkleIntensity,
    starSpeed,
    rotationSpeed,
    layers,
    opacity,
    disableAnimation,
    clickWarp,
    mouseRepulsion,
    repulsionStrength,
    dpr,
    focal,
    rotation,
    transparent,
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    });

    if (!gl) return;

    const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vertexShader || !fragmentShader) {
      if (vertexShader) gl.deleteShader(vertexShader);
      if (fragmentShader) gl.deleteShader(fragmentShader);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      return;
    }

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      return;
    }

    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      time: gl.getUniformLocation(program, 'u_time'),
      focal: gl.getUniformLocation(program, 'u_focal'),
      rotation: gl.getUniformLocation(program, 'u_rotation'),
      density: gl.getUniformLocation(program, 'u_density'),
      glowIntensity: gl.getUniformLocation(program, 'u_glowIntensity'),
      flareIntensity: gl.getUniformLocation(program, 'u_flareIntensity'),
      twinkleIntensity: gl.getUniformLocation(program, 'u_twinkleIntensity'),
      starSpeed: gl.getUniformLocation(program, 'u_starSpeed'),
      rotationSpeed: gl.getUniformLocation(program, 'u_rotationSpeed'),
      layers: gl.getUniformLocation(program, 'u_layers'),
      opacity: gl.getUniformLocation(program, 'u_opacity'),
      mouse: gl.getUniformLocation(program, 'u_mouse'),
      mouseActive: gl.getUniformLocation(program, 'u_mouseActive'),
      mouseRepulsion: gl.getUniformLocation(program, 'u_mouseRepulsion'),
      repulsionStrength: gl.getUniformLocation(program, 'u_repulsionStrength'),
      warp: gl.getUniformLocation(program, 'u_warp'),
      transparent: gl.getUniformLocation(program, 'u_transparent'),
      colorCount: gl.getUniformLocation(program, 'u_colorCount'),
      starColors: gl.getUniformLocation(program, 'u_starColors'),
    };

    const isSoftwareGl = detectSoftwareWebGL();
    const reducedMotionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let prefersReducedMotion = reducedMotionQuery?.matches ?? false;
    let isVisible = true;
    let isDocVisible = typeof document === 'undefined' ? true : !document.hidden;
    let destroyed = false;
    let rafId = 0;
    let timerId = 0;
    let elapsedTime = 0;
    let lastTimestamp = performance.now();

    const targetMouse = { x: 0.5, y: 0.5 };
    const smoothMouse = { x: 0.5, y: 0.5 };
    let targetMouseActive = 0;
    let smoothMouseActive = 0;
    let warpValue = 0;

    const colorBuffer = new Float32Array(MAX_COLORS * 3);

    const isStaticMode = () => prefersReducedMotion || propsRef.current.disableAnimation;

    const resize = () => {
      if (destroyed) return;
      const rect = container.getBoundingClientRect();
      const maxDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, propsRef.current.dpr);
      const width = Math.max(1, Math.floor((rect.width || window.innerWidth) * maxDpr));
      const height = Math.max(1, Math.floor((rect.height || window.innerHeight) * maxDpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };

    const renderFrame = (now: number, advanceTime: boolean) => {
      if (destroyed) return;
      const dt = Math.min(0.1, Math.max(0, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      if (advanceTime && !isStaticMode()) {
        elapsedTime += dt;
        const lerp = 1 - Math.exp(-dt * 5.5);
        smoothMouse.x += (targetMouse.x - smoothMouse.x) * lerp;
        smoothMouse.y += (targetMouse.y - smoothMouse.y) * lerp;
        smoothMouseActive += (targetMouseActive - smoothMouseActive) * lerp;
        warpValue *= Math.exp(-dt * 4.0);
      }

      const p = propsRef.current;
      const palette = p.starColors.length > 0 ? p.starColors : DEFAULT_STAR_COLORS;
      const count = Math.min(MAX_COLORS, palette.length);
      for (let i = 0; i < MAX_COLORS; i++) {
        const rgb = hexToRgb(palette[Math.min(i, count - 1)]);
        colorBuffer[i * 3] = rgb[0];
        colorBuffer[i * 3 + 1] = rgb[1];
        colorBuffer[i * 3 + 2] = rgb[2];
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, elapsedTime);
      gl.uniform2f(uniforms.focal, p.focal[0], p.focal[1]);
      gl.uniform2f(uniforms.rotation, p.rotation[0], p.rotation[1]);
      gl.uniform1f(uniforms.density, p.density);
      gl.uniform1f(uniforms.glowIntensity, p.glowIntensity);
      gl.uniform1f(uniforms.flareIntensity, p.flareIntensity);
      gl.uniform1f(uniforms.twinkleIntensity, p.twinkleIntensity);
      gl.uniform1f(uniforms.starSpeed, p.starSpeed);
      gl.uniform1f(uniforms.rotationSpeed, p.rotationSpeed);
      gl.uniform1i(uniforms.layers, Math.max(1, Math.min(8, Math.round(p.layers))));
      gl.uniform1f(uniforms.opacity, p.opacity);
      gl.uniform2f(uniforms.mouse, smoothMouse.x, smoothMouse.y);
      gl.uniform1f(uniforms.mouseActive, smoothMouseActive);
      gl.uniform1f(uniforms.mouseRepulsion, p.mouseRepulsion ? 1.0 : 0.0);
      gl.uniform1f(uniforms.repulsionStrength, p.repulsionStrength);
      gl.uniform1f(uniforms.warp, warpValue);
      gl.uniform1f(uniforms.transparent, p.transparent ? 1.0 : 0.0);
      gl.uniform1i(uniforms.colorCount, count);
      gl.uniform3fv(uniforms.starColors, colorBuffer);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (timerId) {
        window.clearTimeout(timerId);
        timerId = 0;
      }
    };

    const scheduleNext = () => {
      if (destroyed || !isVisible || !isDocVisible || isStaticMode()) return;

      if (isSoftwareGl) {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (destroyed || !isVisible || !isDocVisible || isStaticMode()) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 10);
          } else {
            if (sync) gl.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (destroyed || !isVisible || !isDocVisible || isStaticMode()) return;
              renderFrame(performance.now(), true);
              scheduleNext();
            }, 140);
          }
        };
        timerId = window.setTimeout(poll, 10);
      } else {
        rafId = window.requestAnimationFrame((now) => {
          rafId = 0;
          if (destroyed || !isVisible || !isDocVisible || isStaticMode()) return;
          renderFrame(now, true);
          scheduleNext();
        });
      }
    };

    const startOrRenderStatic = () => {
      stopLoop();
      if (destroyed || !isVisible || !isDocVisible) return;
      lastTimestamp = performance.now();
      renderFrame(lastTimestamp, !isStaticMode());
      if (!isStaticMode()) {
        scheduleNext();
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!propsRef.current.mouseRepulsion || isStaticMode()) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (event.clientX - rect.left) / rect.width;
      const ny = 1.0 - (event.clientY - rect.top) / rect.height;
      targetMouse.x = Math.min(1, Math.max(0, nx));
      targetMouse.y = Math.min(1, Math.max(0, ny));
      targetMouseActive = 1;
    };

    const handlePointerLeave = () => {
      targetMouseActive = 0;
    };

    const handleWindowClick = () => {
      if (propsRef.current.clickWarp && !isStaticMode()) {
        warpValue = 1.0;
      }
    };

    const handleVisibilityChange = () => {
      isDocVisible = !document.hidden;
      if (isDocVisible && isVisible) {
        startOrRenderStatic();
      } else {
        stopLoop();
      }
    };

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      prefersReducedMotion = event.matches;
      startOrRenderStatic();
    };

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              const nextVisible = entry.isIntersecting;
              if (nextVisible !== isVisible) {
                isVisible = nextVisible;
                if (isVisible) {
                  startOrRenderStatic();
                } else {
                  stopLoop();
                }
              }
            },
            { threshold: 0.01 }
          )
        : null;

    intersectionObserver?.observe(container);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resize();
            if (isStaticMode() && isVisible) {
              renderFrame(performance.now(), false);
            }
          })
        : null;

    resizeObserver?.observe(container);

    const handleWindowResize = () => {
      resize();
      if (isStaticMode() && isVisible) {
        renderFrame(performance.now(), false);
      }
    };

    window.addEventListener('resize', handleWindowResize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave, { passive: true });
    window.addEventListener('click', handleWindowClick, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    reducedMotionQuery?.addEventListener('change', handleReducedMotionChange);

    resize();
    startOrRenderStatic();

    return () => {
      destroyed = true;
      stopLoop();
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('click', handleWindowClick);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      reducedMotionQuery?.removeEventListener('change', handleReducedMotionChange);

      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [disableAnimation]);

  return (
    <div
      ref={containerRef}
      className={cn('galaxy-container w-full h-full', className)}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="galaxy-canvas w-full h-full" />
    </div>
  );
};
