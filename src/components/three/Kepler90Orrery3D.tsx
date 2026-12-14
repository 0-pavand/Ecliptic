import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { KEPLER_90_PLANETS, Kepler90Planet } from '../../lib/physics';
import {
  CORONA_FRAGMENT_SHADER,
  CORONA_VERTEX_SHADER,
  STAR_FRAGMENT_SHADER,
  STAR_VERTEX_SHADER,
  createStarUniforms,
} from './StarShader';
import {
  SoftwareRenderPacer,
  detectSoftwareWebGL,
  useCanvasVisibility,
} from '../../lib/webgl';

interface Kepler90Orrery3DProps {
  selectedLetter: string;
  onSelectPlanet: (planet: Kepler90Planet) => void;
  playing: boolean;
  selectedPhaseRef?: React.MutableRefObject<number>;
  manualPhaseVersion?: number;
  onSelectedPhaseAdvance?: (phase: number) => void;
}

/**
 * Create a crisp WebGL CanvasTexture sprite label (zero React portal unmount bugs)
 */
function createPlanetBadgeTexture(
  label: string,
  highlighted: boolean,
  selected: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Crisp dark fill + hairline border
    ctx.fillStyle = selected
      ? 'rgba(7, 14, 22, 0.94)'
      : highlighted
        ? 'rgba(7, 12, 18, 0.90)'
        : 'rgba(7, 8, 12, 0.84)';
    ctx.strokeStyle = selected
      ? '#22D3EE'
      : highlighted
        ? 'rgba(34, 211, 238, 0.65)'
        : 'rgba(244, 239, 230, 0.25)';
    ctx.lineWidth = selected ? 3 : 2;
    ctx.fillRect(10, 8, 140, 48);
    ctx.strokeRect(10, 8, 140, 48);

    ctx.font = '600 26px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = selected || highlighted ? '#22D3EE' : '#F4EFE6';
    ctx.fillText(label, 80, 33);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function OrreryStarfield() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 200;

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    let seed = 481516;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 24 + rand() * 22;
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
      dummy.scale.setScalar(0.025 + rand() * 0.04);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <sphereGeometry args={[1, 6, 6]} />
      <meshBasicMaterial color="#F4EFE6" transparent opacity={0.6} />
    </instancedMesh>
  );
}

// Well-staggered initial orbital azimuths so all 8 planets are clearly visible on mount
const INITIAL_ANGLES = [0.45, 1.95, 3.05, 3.92, 5.15, 5.88, 1.02, 2.48];

function PlanetOrbitNode({
  planet,
  isSelected,
  playing,
  onSelect,
  index,
  selectedPhaseRef,
  manualPhaseVersion,
  onSelectedPhaseAdvance,
}: {
  planet: Kepler90Planet;
  isSelected: boolean;
  playing: boolean;
  onSelect: () => void;
  index: number;
  selectedPhaseRef?: React.MutableRefObject<number>;
  manualPhaseVersion?: number;
  onSelectedPhaseAdvance?: (phase: number) => void;
}) {
  const nodeRef = useRef<THREE.Group>(null);
  const angleRef = useRef(INITIAL_ANGLES[index % INITIAL_ANGLES.length]);

  useEffect(() => {
    if (isSelected && selectedPhaseRef && manualPhaseVersion !== undefined && manualPhaseVersion > 0) {
      angleRef.current = Math.PI / 2 + selectedPhaseRef.current * Math.PI * 2;
    }
  }, [isSelected, selectedPhaseRef, manualPhaseVersion]);

  const angularVelocity = useMemo(() => {
    return 1.65 / Math.pow(planet.period_days, 0.58);
  }, [planet.period_days]);

  const visualRadius = useMemo(() => {
    return Math.max(0.11, Math.min(0.38, 0.09 + Math.pow(planet.radius_earth, 0.48) * 0.085));
  }, [planet.radius_earth]);

  const isHighlighted = Boolean(planet.highlight);

  const badgeTexture = useMemo(
    () => createPlanetBadgeTexture(`90${planet.letter}`, isHighlighted, isSelected),
    [planet.letter, isHighlighted, isSelected]
  );

  useEffect(() => {
    return () => badgeTexture.dispose();
  }, [badgeTexture]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.08);
    if (playing) {
      angleRef.current += dt * angularVelocity;
    }
    if (isSelected) {
      const normalized =
        ((((angleRef.current - Math.PI / 2) / (Math.PI * 2)) % 1) + 1.5) % 1 - 0.5;
      if (selectedPhaseRef) {
        selectedPhaseRef.current = normalized;
      }
      onSelectedPhaseAdvance?.(normalized);
    }
    if (nodeRef.current) {
      nodeRef.current.position.set(
        Math.cos(angleRef.current) * planet.orbit_radius_3d,
        0,
        Math.sin(angleRef.current) * planet.orbit_radius_3d
      );
    }
  });

  const ringColor = isSelected || isHighlighted ? '#22D3EE' : '#F4EFE6';
  const ringOpacity = isSelected ? 0.85 : isHighlighted ? 0.6 : 0.16;

  return (
    <group>
      {/* Orbital path hairline */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry
          args={[
            planet.orbit_radius_3d,
            isSelected || isHighlighted ? 0.015 : 0.007,
            8,
            128,
          ]}
        />
        <meshBasicMaterial color={ringColor} transparent opacity={ringOpacity} />
      </mesh>

      {/* Orbiting planet assembly */}
      <group
        ref={nodeRef}
        position={[
          Math.cos(angleRef.current) * planet.orbit_radius_3d,
          0,
          Math.sin(angleRef.current) * planet.orbit_radius_3d,
        ]}
      >
        {/* Invisible larger hit proxy for effortless clicking */}
        <mesh
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          onPointerOver={() => {
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <sphereGeometry args={[Math.max(0.42, visualRadius * 2.1), 12, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Planet body */}
        <mesh>
          <sphereGeometry args={[visualRadius, 24, 24]} />
          <meshStandardMaterial
            color={planet.color}
            roughness={planet.radius_earth > 6 ? 0.55 : 0.78}
            metalness={0.12}
            emissive={isHighlighted || isSelected ? '#22D3EE' : '#000000'}
            emissiveIntensity={isSelected ? 0.45 : isHighlighted ? 0.28 : 0}
          />
        </mesh>

        {/* Selection / Kepler-90i precision target reticle */}
        {(isSelected || isHighlighted) && (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[visualRadius * 1.65, visualRadius * 1.92, 32]} />
            <meshBasicMaterial
              color="#22D3EE"
              transparent
              opacity={isSelected ? 0.92 : 0.58}
              side={THREE.DoubleSide}
            />
          </mesh>
        )}

        {/* Crisp WebGL Sprite Designation Tag */}
        <sprite position={[0, visualRadius + 0.52, 0]} scale={[1.15, 0.46, 1]}>
          <spriteMaterial map={badgeTexture} transparent depthTest={false} />
        </sprite>
      </group>
    </group>
  );
}

function Kepler90SceneContent({
  selectedLetter,
  onSelectPlanet,
  playing,
  isSoftwareGl,
  selectedPhaseRef,
  manualPhaseVersion,
  onSelectedPhaseAdvance,
}: Kepler90Orrery3DProps & { isSoftwareGl: boolean }) {
  const starUniforms = useMemo(() => createStarUniforms('solar'), []);
  const coronaUniforms = useMemo(
    () => ({
      uGlowColor: { value: new THREE.Color('#F59E0B') },
      uIntensity: { value: 0.46 },
    }),
    []
  );

  useFrame((state) => {
    starUniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <>
      <color attach="background" args={['#030406']} />
      <ambientLight intensity={0.28} color="#94A3B8" />
      <pointLight position={[0, 0, 0]} intensity={3.2} color="#FDE68A" distance={30} decay={1.2} />
      <directionalLight position={[8, 12, 6]} intensity={0.45} color="#BAE6FD" />

      <OrreryStarfield />

      {/* Central F/G-type Host Star: Kepler-90 (KIC 11442793) */}
      <group>
        <mesh>
          <sphereGeometry args={[1.08, 40, 40]} />
          <shaderMaterial
            vertexShader={STAR_VERTEX_SHADER}
            fragmentShader={STAR_FRAGMENT_SHADER}
            uniforms={starUniforms}
          />
        </mesh>
        <mesh>
          <sphereGeometry args={[1.4, 32, 32]} />
          <shaderMaterial
            vertexShader={CORONA_VERTEX_SHADER}
            fragmentShader={CORONA_FRAGMENT_SHADER}
            uniforms={coronaUniforms}
            transparent
            depthWrite={false}
            side={THREE.BackSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>

      {/* Reference 1.0 AU Solar System scale ring */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[8.84, 8.87, 128]} />
        <meshBasicMaterial color="#F59E0B" transparent opacity={0.14} side={THREE.DoubleSide} />
      </mesh>

      {/* All 8 Kepler-90 Planets (b, c, i, d, e, f, g, h) */}
      {KEPLER_90_PLANETS.map((planet, idx) => (
        <PlanetOrbitNode
          key={planet.letter}
          planet={planet}
          index={idx}
          isSelected={selectedLetter === planet.letter}
          playing={playing}
          onSelect={() => onSelectPlanet(planet)}
          selectedPhaseRef={selectedPhaseRef}
          manualPhaseVersion={manualPhaseVersion}
          onSelectedPhaseAdvance={onSelectedPhaseAdvance}
        />
      ))}

      <OrbitControls
        enablePan={false}
        enableDamping={!isSoftwareGl}
        dampingFactor={0.08}
        minDistance={8}
        maxDistance={28}
        maxPolarAngle={Math.PI * 0.48}
        minPolarAngle={0.22}
      />
    </>
  );
}

export const Kepler90Orrery3D: React.FC<Kepler90Orrery3DProps> = ({
  selectedLetter,
  onSelectPlanet,
  playing,
  selectedPhaseRef,
  manualPhaseVersion,
  onSelectedPhaseAdvance,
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
      data-testid="kepler90-orrery-3d"
      className="relative w-full h-full bg-[#030406] overflow-hidden"
    >
      <Canvas
        dpr={isSoftwareGl ? 1 : [1, 1.5]}
        frameloop={frameloop}
        camera={{ position: [0, 11.4, 15.2], fov: 40, near: 0.1, far: 120 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <SoftwareRenderPacer active={isVisible} isSoftwareGl={isSoftwareGl} />
        <Kepler90SceneContent
          selectedLetter={selectedLetter}
          onSelectPlanet={onSelectPlanet}
          playing={playing}
          isSoftwareGl={isSoftwareGl}
          selectedPhaseRef={selectedPhaseRef}
          manualPhaseVersion={manualPhaseVersion}
          onSelectedPhaseAdvance={onSelectedPhaseAdvance}
        />
      </Canvas>
    </div>
  );
};
