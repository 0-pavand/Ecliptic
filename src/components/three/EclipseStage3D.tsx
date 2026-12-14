import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  CORONA_FRAGMENT_SHADER,
  CORONA_VERTEX_SHADER,
  PLANET_FRAGMENT_SHADER,
  PLANET_VERTEX_SHADER,
  STAR_FRAGMENT_SHADER,
  STAR_VERTEX_SHADER,
  createStarUniforms,
} from './StarShader';
import {
  SoftwareRenderPacer,
  detectSoftwareWebGL,
  useCanvasVisibility,
} from '../../lib/webgl';
import { TargetArchetype } from '../../lib/physics';

export interface EclipseStage3DProps {
  /** Shared mutable orbital phase in [-0.5, +0.5]; 0 = primary transit center */
  phaseRef: React.MutableRefObject<number>;
  /** Whether orbit advances automatically */
  playing: boolean;
  /** Orbit speed in phase cycles per second */
  speed?: number;
  /** Scene archetype: planet, eclipsing binary, or instrumental noise */
  archetype: TargetArchetype;
  /** Impact parameter b in [0, 1.05] controlling vertical transit chord offset */
  impactParameter: number;
  /** Primary depth in ppm (modulates visual planet-to-star radius ratio) */
  depthPpm: number;
  /** Secondary eclipse relative depth [0..0.7] */
  secondaryEclipse: number;
  /** Landing hero disables OrbitControls zoom so page scroll is never hijacked */
  enableZoom?: boolean;
  /** Optional callback fired on phase change (throttled or ref-driven) */
  onPhaseAdvance?: (phase: number) => void;
  /** Optional className for container sizing */
  className?: string;
  /** Test identifier */
  testId?: string;
}

/** Instanced subtle deep-space background starfield (zero GC in loop) */
function BackgroundStarfield() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 180;

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let seed = 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 18 + rand() * 14;
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
      const scale = 0.018 + rand() * 0.032;
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Subtle warm bone / cool blue-white stellar tints
      const tint = rand();
      if (tint > 0.72) color.set('#FDE68A');
      else if (tint > 0.4) color.set('#F4EFE6');
      else color.set('#BAE6FD');
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <sphereGeometry args={[1, 6, 6]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </instancedMesh>
  );
}

/** Precision optical instrument orbital reticle ring with phase markers */
function OrbitalReticle({
  radius,
  yOffset,
  accentColor,
}: {
  radius: number;
  yOffset: number;
  accentColor: string;
}) {
  const tickGeometry = useMemo(() => {
    const pts: number[] = [];
    const tickCount = 36;
    for (let i = 0; i < tickCount; i++) {
      const angle = (i / tickCount) * Math.PI * 2;
      const isMajor = i % 9 === 0;
      const inner = radius - (isMajor ? 0.14 : 0.055);
      const outer = radius + (isMajor ? 0.14 : 0.055);
      pts.push(
        Math.sin(angle) * inner,
        0,
        Math.cos(angle) * inner,
        Math.sin(angle) * outer,
        0,
        Math.cos(angle) * outer
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, [radius]);

  useEffect(() => {
    return () => tickGeometry.dispose();
  }, [tickGeometry]);

  return (
    <group position={[0, yOffset, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, 0.006, 8, 128]} />
        <meshBasicMaterial color={accentColor} transparent opacity={0.28} />
      </mesh>
      <lineSegments geometry={tickGeometry}>
        <lineBasicMaterial color="#F4EFE6" transparent opacity={0.2} />
      </lineSegments>
    </group>
  );
}

function EclipseSceneContent({
  phaseRef,
  playing,
  speed = 0.085,
  archetype,
  impactParameter,
  depthPpm,
  secondaryEclipse,
  enableZoom = false,
  isSoftwareGl,
  onPhaseAdvance,
}: Omit<EclipseStage3DProps, 'className' | 'testId'> & { isSoftwareGl: boolean }) {
  const primaryStarRef = useRef<THREE.Group>(null);
  const orbiterRef = useRef<THREE.Group>(null);
  const reticleJitterRef = useRef<THREE.Group>(null);

  const primaryUniforms = useMemo(() => createStarUniforms('solar'), []);
  const companionUniforms = useMemo(() => createStarUniforms('companion'), []);

  const primaryCoronaUniforms = useMemo(
    () => ({
      uGlowColor: { value: new THREE.Color('#F59E0B') },
      uIntensity: { value: 0.42 },
    }),
    []
  );

  const companionCoronaUniforms = useMemo(
    () => ({
      uGlowColor: { value: new THREE.Color('#F43F5E') },
      uIntensity: { value: 0.45 },
    }),
    []
  );

  const planetUniforms = useMemo(
    () => ({
      uStarPos: { value: new THREE.Vector3(0, 0, 0) },
      uSurfaceColor: { value: new THREE.Color('#38BDF8') },
      uAtmoColor: { value: new THREE.Color('#22D3EE') },
    }),
    []
  );

  const starRadius = 1.48;
  const orbitRadius = archetype === 'binary' ? 3.25 : 3.45;

  // Planet visual radius scales gracefully with transit depth (ppm), clamped for crisp legibility
  const planetRadius = useMemo(() => {
    if (archetype === 'binary') {
      return 0.56 + Math.min(0.28, secondaryEclipse * 0.45);
    }
    const ratio = Math.sqrt(Math.max(150, depthPpm) / 1000000);
    return Math.max(0.145, Math.min(0.42, ratio * 2.45 + 0.11));
  }, [archetype, depthPpm, secondaryEclipse]);

  const yOffset = useMemo(() => {
    if (archetype === 'noise') return 0;
    const scale = archetype === 'binary' ? 0.68 : 0.84;
    return Math.max(0, Math.min(1.02, impactParameter)) * starRadius * scale;
  }, [archetype, impactParameter]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.08);
    const elapsed = state.clock.elapsedTime;

    primaryUniforms.uTime.value = elapsed;
    companionUniforms.uTime.value = elapsed * 1.15;

    if (playing) {
      let nextPhase = phaseRef.current + dt * speed;
      if (nextPhase > 0.5) nextPhase -= 1.0;
      if (nextPhase < -0.5) nextPhase += 1.0;
      phaseRef.current = nextPhase;
      onPhaseAdvance?.(nextPhase);
    }

    const phase = phaseRef.current;
    // Phase 0 => directly in front of star (+Z), phase +-0.5 => behind star (-Z)
    const theta = phase * Math.PI * 2;

    if (archetype === 'binary') {
      // Mutual barycentric orbit: primary shifts slightly opposite to companion
      const primaryOffset = 0.38;
      if (primaryStarRef.current) {
        primaryStarRef.current.position.set(
          -Math.sin(theta) * primaryOffset,
          -yOffset * 0.14,
          -Math.cos(theta) * primaryOffset
        );
      }
      if (orbiterRef.current) {
        orbiterRef.current.position.set(
          Math.sin(theta) * orbitRadius,
          yOffset * 0.86,
          Math.cos(theta) * orbitRadius
        );
      }
    } else {
      if (primaryStarRef.current) {
        if (archetype === 'noise') {
          // Subtle spacecraft pointing jitter near phase 0 to visualize NTP artifact
          const glitchAmp = Math.exp(-Math.pow(phase / 0.06, 2)) * 0.14;
          primaryStarRef.current.position.set(
            Math.sin(elapsed * 22) * glitchAmp,
            Math.cos(elapsed * 17) * glitchAmp * 0.7,
            0
          );
        } else {
          primaryStarRef.current.position.set(0, 0, 0);
        }
      }
      if (orbiterRef.current) {
        orbiterRef.current.position.set(
          Math.sin(theta) * orbitRadius,
          yOffset,
          Math.cos(theta) * orbitRadius
        );
      }
    }

    if (primaryStarRef.current) {
      planetUniforms.uStarPos.value.copy(primaryStarRef.current.position);
    }

    if (reticleJitterRef.current && archetype === 'noise') {
      reticleJitterRef.current.rotation.z = Math.sin(elapsed * 2.2) * 0.08;
    }
  });

  const ringAccent =
    archetype === 'binary' ? '#F43F5E' : archetype === 'noise' ? '#F59E0B' : '#22D3EE';

  return (
    <>
      <color attach="background" args={['#030406']} />
      <ambientLight intensity={0.25} color="#CBD5E1" />
      <pointLight position={[0, 0, 0]} intensity={2.4} color="#FDE68A" distance={16} />

      <BackgroundStarfield />

      {/* Host G-Type Star with Custom Limb-Darkened Plasma Shader + Corona Shell */}
      <group ref={primaryStarRef}>
        <mesh>
          <sphereGeometry args={[starRadius, 48, 48]} />
          <shaderMaterial
            vertexShader={STAR_VERTEX_SHADER}
            fragmentShader={STAR_FRAGMENT_SHADER}
            uniforms={primaryUniforms}
          />
        </mesh>
        <mesh>
          <sphereGeometry args={[starRadius * 1.26, 36, 36]} />
          <shaderMaterial
            vertexShader={CORONA_VERTEX_SHADER}
            fragmentShader={CORONA_FRAGMENT_SHADER}
            uniforms={primaryCoronaUniforms}
            transparent
            depthWrite={false}
            side={THREE.BackSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>

      {/* Precision Orbital Track & Coordinate Reticle */}
      {archetype !== 'noise' ? (
        <OrbitalReticle radius={orbitRadius} yOffset={yOffset} accentColor={ringAccent} />
      ) : (
        <group ref={reticleJitterRef}>
          <mesh>
            <ringGeometry args={[starRadius * 1.38, starRadius * 1.405, 64]} />
            <meshBasicMaterial color="#F59E0B" transparent opacity={0.45} side={THREE.DoubleSide} />
          </mesh>
          <mesh>
            <ringGeometry args={[starRadius * 1.65, starRadius * 1.665, 64]} />
            <meshBasicMaterial color="#F43F5E" transparent opacity={0.3} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}

      {/* Transiting Exoplanet OR Secondary Binary Star */}
      {archetype !== 'noise' && (
        <group ref={orbiterRef}>
          {archetype === 'binary' ? (
            <>
              <mesh>
                <sphereGeometry args={[planetRadius, 36, 36]} />
                <shaderMaterial
                  vertexShader={STAR_VERTEX_SHADER}
                  fragmentShader={STAR_FRAGMENT_SHADER}
                  uniforms={companionUniforms}
                />
              </mesh>
              <mesh>
                <sphereGeometry args={[planetRadius * 1.34, 28, 28]} />
                <shaderMaterial
                  vertexShader={CORONA_VERTEX_SHADER}
                  fragmentShader={CORONA_FRAGMENT_SHADER}
                  uniforms={companionCoronaUniforms}
                  transparent
                  depthWrite={false}
                  side={THREE.BackSide}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            </>
          ) : (
            <group>
              <mesh>
                <sphereGeometry args={[planetRadius, 32, 32]} />
                <shaderMaterial
                  vertexShader={PLANET_VERTEX_SHADER}
                  fragmentShader={PLANET_FRAGMENT_SHADER}
                  uniforms={planetUniforms}
                />
              </mesh>
              {/* Subtle equatorial orbital node ring on the planet */}
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <ringGeometry args={[planetRadius * 1.32, planetRadius * 1.39, 32]} />
                <meshBasicMaterial
                  color="#22D3EE"
                  transparent
                  opacity={0.32}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          )}
        </group>
      )}

      <OrbitControls
        enablePan={false}
        enableZoom={enableZoom}
        enableDamping={!isSoftwareGl}
        dampingFactor={0.07}
        minDistance={4.2}
        maxDistance={10.5}
        minPolarAngle={Math.PI * 0.25}
        maxPolarAngle={Math.PI * 0.72}
      />
    </>
  );
}

export const EclipseStage3D: React.FC<EclipseStage3DProps> = ({
  phaseRef,
  playing,
  speed = 0.085,
  archetype,
  impactParameter,
  depthPpm,
  secondaryEclipse,
  enableZoom = false,
  onPhaseAdvance,
  className = '',
  testId = 'eclipse-stage-3d',
}) => {
  const { containerRef, isVisible } = useCanvasVisibility();
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

  const frameloop: 'always' | 'demand' | 'never' = !isVisible
    ? 'never'
    : isSoftwareGl
      ? 'demand'
      : 'always';

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-archetype={archetype}
      className={`relative w-full h-full overflow-hidden bg-[#030406] ${className}`}
    >
      <Canvas
        dpr={isSoftwareGl ? 1 : [1, 1.5]}
        frameloop={frameloop}
        camera={{ position: [0.3, 0.52, 7.15], fov: 36, near: 0.1, far: 80 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <SoftwareRenderPacer active={isVisible} isSoftwareGl={isSoftwareGl} />
        <EclipseSceneContent
          phaseRef={phaseRef}
          playing={playing}
          speed={speed}
          archetype={archetype}
          impactParameter={impactParameter}
          depthPpm={depthPpm}
          secondaryEclipse={secondaryEclipse}
          enableZoom={enableZoom}
          isSoftwareGl={isSoftwareGl}
          onPhaseAdvance={onPhaseAdvance}
        />
      </Canvas>
    </div>
  );
};
