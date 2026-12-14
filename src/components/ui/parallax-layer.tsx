import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface ParallaxLayerProps {
  /**
   * Maximum vertical pixel shift across viewport traversal.
   * Negative values drift upward slightly faster/lagging against scroll;
   * positive values trail downward slower than scroll.
   */
  speed?: number;
  /** Optional subtle scale interpolation [startScale, peakScale] as element approaches viewport center */
  scaleRange?: [number, number];
  /** Optional opacity range [edgeOpacity, centerOpacity] */
  opacityRange?: [number, number];
  /** Keep pointer-events-none for purely decorative layers */
  decorative?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

interface Subscriber {
  el: HTMLElement;
  isVisible: boolean;
  speed: number;
  scaleRange?: [number, number];
  opacityRange?: [number, number];
  lastTransform: string;
  lastOpacity: string;
}

// Single shared scroll/rAF scheduler across all mounted ParallaxLayer instances
// Avoids idle 60fps loops and prevents layout thrashing via read-then-write batching.
const subscribers = new Set<Subscriber>();
let listenersAttached = false;
let rafScheduled = false;
let reducedMotion = false;
let reducedMotionQuery: MediaQueryList | null = null;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function runParallaxBatch() {
  rafScheduled = false;
  if (typeof window === 'undefined' || subscribers.size === 0) return;

  const viewportH = window.innerHeight || 1;
  const viewportCenter = viewportH * 0.5;

  // Read phase: gather metrics for visible elements only
  const updates: Array<{
    sub: Subscriber;
    transform: string;
    opacity: string | null;
  }> = [];

  for (const sub of subscribers) {
    if (reducedMotion) {
      if (sub.lastTransform !== '' || sub.lastOpacity !== '') {
        updates.push({ sub, transform: '', opacity: '' });
      }
      continue;
    }

    if (!sub.isVisible) continue;

    const rect = sub.el.getBoundingClientRect();
    const elCenter = rect.top + rect.height * 0.5;
    // Normalized progress: -1 (below viewport) -> 0 (centered) -> +1 (above viewport)
    const span = Math.max(viewportH * 0.7 + rect.height * 0.5, 1);
    const progress = clamp((viewportCenter - elCenter) / span, -1, 1);

    const translateY = progress * sub.speed;
    let transform = `translate3d(0, ${translateY.toFixed(2)}px, 0)`;

    if (sub.scaleRange) {
      const [minScale, maxScale] = sub.scaleRange;
      const closeness = 1 - Math.min(1, Math.abs(progress));
      const scale = minScale + (maxScale - minScale) * closeness;
      transform += ` scale(${scale.toFixed(4)})`;
    }

    let opacity: string | null = null;
    if (sub.opacityRange) {
      const [edgeOp, centerOp] = sub.opacityRange;
      const closeness = 1 - Math.min(1, Math.abs(progress));
      opacity = (edgeOp + (centerOp - edgeOp) * closeness).toFixed(3);
    }

    updates.push({ sub, transform, opacity });
  }

  // Write phase: apply GPU-composited transforms cleanly
  for (let i = 0; i < updates.length; i++) {
    const { sub, transform, opacity } = updates[i];
    if (sub.lastTransform !== transform) {
      sub.el.style.transform = transform;
      sub.lastTransform = transform;
    }
    if (opacity !== null && sub.lastOpacity !== opacity) {
      sub.el.style.opacity = opacity;
      sub.lastOpacity = opacity;
    }
  }
}

function scheduleBatch() {
  if (rafScheduled || typeof window === 'undefined') return;
  rafScheduled = true;
  window.requestAnimationFrame(runParallaxBatch);
}

function handleReducedMotionChange(event: MediaQueryListEvent) {
  reducedMotion = event.matches;
  scheduleBatch();
}

function attachGlobalListeners() {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  if (typeof window.matchMedia === 'function') {
    reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = reducedMotionQuery.matches;
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
  }

  window.addEventListener('scroll', scheduleBatch, { passive: true });
  window.addEventListener('resize', scheduleBatch, { passive: true });
}

function detachGlobalListenersIfEmpty() {
  if (!listenersAttached || subscribers.size > 0 || typeof window === 'undefined') return;
  listenersAttached = false;
  window.removeEventListener('scroll', scheduleBatch);
  window.removeEventListener('resize', scheduleBatch);
  reducedMotionQuery?.removeEventListener('change', handleReducedMotionChange);
  reducedMotionQuery = null;
}

export const ParallaxLayer: React.FC<ParallaxLayerProps> = ({
  speed = 24,
  scaleRange,
  opacityRange,
  decorative = false,
  className,
  style,
  children,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<Subscriber | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const sub: Subscriber = {
      el,
      isVisible: true,
      speed,
      scaleRange,
      opacityRange,
      lastTransform: '',
      lastOpacity: '',
    };
    subRef.current = sub;
    subscribers.add(sub);
    attachGlobalListeners();

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              sub.isVisible = entry.isIntersecting;
              if (sub.isVisible) {
                scheduleBatch();
              }
            },
            { rootMargin: '180px 0px', threshold: 0 }
          )
        : null;

    observer?.observe(el);
    scheduleBatch();

    return () => {
      observer?.disconnect();
      subscribers.delete(sub);
      subRef.current = null;
      el.style.transform = '';
      if (opacityRange) {
        el.style.opacity = '';
      }
      detachGlobalListenersIfEmpty();
    };
  }, [speed, scaleRange?.[0], scaleRange?.[1], opacityRange?.[0], opacityRange?.[1]]);

  return (
    <div
      ref={ref}
      aria-hidden={decorative ? true : undefined}
      className={cn(
        'will-change-transform',
        decorative && 'pointer-events-none',
        className
      )}
      style={style}
    >
      {children}
    </div>
  );
};
