/**
 * WebGL Software-Renderer Guard, IntersectionObserver Viewport Pause,
 * and R3F Software Frame Pacer (afterDraw).
 *
 * Ensures GPU users enjoy native 60fps capped at DPR [1, 1.5], off-screen
 * canvases pause completely (frameloop="never"), and software WebGL
 * (SwiftShader/llvmpipe) renders smoothly without starving the main thread.
 */

import { useEffect, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';

let cachedSoftwareGl: boolean | null = null;

export function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

/** Pause off-screen Three.js canvases via IntersectionObserver */
export function useCanvasVisibility(rootMargin = '120px') {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin, threshold: 0.02 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin]);

  return { containerRef, isVisible };
}

/**
 * Inside an R3F <Canvas>, when running on Software WebGL (SwiftShader),
 * we set frameloop="demand" and drive smooth non-blocking frames via
 * WebGL2 fenceSync + 90ms breathing room so UI clicks & screenshots never stall.
 * On hardware GPUs this component is a no-op because frameloop="always".
 */
export function SoftwareRenderPacer({
  active,
  isSoftwareGl,
}: {
  active: boolean;
  isSoftwareGl: boolean;
}) {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    if (!isSoftwareGl || !active) return;

    let cancelled = false;
    let timerId = 0;

    const scheduleNext = () => {
      if (cancelled) return;
      const context = gl.getContext();
      if (typeof WebGL2RenderingContext !== 'undefined' && context instanceof WebGL2RenderingContext) {
        const sync = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
        context.flush();
        const poll = () => {
          if (cancelled) {
            if (sync) context.deleteSync(sync);
            return;
          }
          const state = sync ? context.getSyncParameter(sync, context.SYNC_STATUS) : context.SIGNALED;
          if (state === context.UNSIGNALED) {
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) context.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!cancelled) {
                invalidate();
                scheduleNext();
              }
            }, 90);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(() => {
          if (!cancelled) {
            invalidate();
            scheduleNext();
          }
        }, 120);
      }
    };

    // Trigger initial frame immediately
    invalidate();
    scheduleNext();

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [active, isSoftwareGl, gl, invalidate]);

  return null;
}
