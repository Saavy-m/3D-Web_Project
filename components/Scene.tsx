'use client'

/**
 * Scene.tsx — Healthcare / AI themed R3F canvas
 *
 * Three named GLB models, each in its own <Suspense> slot.
 * They are NEVER unmounted — visibility is driven by opacityRef lerps
 * each frame so there is zero remount flash between sections.
 *
 * Page has 5 × 100vh sections → 400vh scrollable → 0.25 per section:
 *   Section 0 Hero        scroll 0.00–0.25  →  hero_dna (center, large BG)
 *   Section 1 Genomics    scroll 0.25–0.50  →  dna (right side, text left)
 *   Section 2 Diagnostics scroll 0.50–0.75  →  skull (left side, text right)
 *   Section 3 PatientCare scroll 0.75–1.00  →  skull continues
 *   Section 4 CTA         scroll ~1.00      →  skull continues
 *
 * Cross-fade windows span ±0.06 around each section boundary:
 *   hero_dna fades out: 0.19–0.31
 *   dna      fades in:  0.19–0.31  fades out: 0.44–0.56
 *   skull    fades in:  0.44–0.56
 */

import React, { useRef, useEffect, Suspense } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Stars } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import * as THREE from 'three'
import { GLBSlot } from './Model'

type MouseVec = { x: number; y: number }

// ── CameraRig — mouse parallax ────────────────────────────────

function CameraRig({ mouse }: { mouse: React.MutableRefObject<MouseVec> }) {
  useFrame((state) => {
    state.camera.position.x = THREE.MathUtils.lerp(
      state.camera.position.x, mouse.current.x * 0.4, 0.03,
    )
    state.camera.position.y = THREE.MathUtils.lerp(
      state.camera.position.y, mouse.current.y * 0.25 + 0.15, 0.03,
    )
    state.camera.lookAt(0, 0, 0)
  })
  return null
}

// ── GlowOrb — ambient depth halo ─────────────────────────────

function GlowOrb({ scrollRef }: { scrollRef: React.MutableRefObject<number> }) {
  const meshRef  = useRef<THREE.Mesh>(null)
  const matRef   = useRef<THREE.MeshBasicMaterial>(null)

  useFrame((state) => {
    if (!meshRef.current || !matRef.current) return
    meshRef.current.scale.setScalar(
      1 + Math.sin(state.clock.elapsedTime * 0.38) * 0.055,
    )
    // Teal at top → indigo at bottom as user scrolls
    const t = scrollRef.current
    matRef.current.color.setRGB(
      THREE.MathUtils.lerp(0.05, 0.1,  t),
      THREE.MathUtils.lerp(0.55, 0.28, t),
      THREE.MathUtils.lerp(0.55, 0.82, t),
    )
  })

  return (
    <mesh ref={meshRef} position={[0, 0, -2.5]}>
      <sphereGeometry args={[2.6, 32, 32]} />
      <meshBasicMaterial
        ref={matRef}
        color="#0d8a8a"
        transparent
        opacity={0.09}
        side={THREE.BackSide}
      />
    </mesh>
  )
}

// ── SceneContent — lives inside <Canvas> ─────────────────────

function SceneContent({
  mouse,
  scrollRef,
}: {
  mouse: React.MutableRefObject<MouseVec>
  scrollRef: React.MutableRefObject<number>
}) {
  // Opacity refs — 0–1, lerped each frame
  const opacityDna = useRef(0)

  // Scroll-velocity driven extra spin for dna
  const dnaScrollSpinRef = useRef(0)

  // Track previous scroll to compute per-frame delta
  const prevScroll = useRef(0)

  useFrame(() => {
    const s = scrollRef.current
    const delta = s - prevScroll.current
    prevScroll.current = s

    // dna in: 0.22 → 0.30   out: 0.38 → 0.50
    opacityDna.current =
      THREE.MathUtils.smoothstep(s, 0.22, 0.30) *
      (1 - THREE.MathUtils.smoothstep(s, 0.38, 0.50))

    // Scroll-velocity spin: burst on each scroll tick, decays to 0
    dnaScrollSpinRef.current = THREE.MathUtils.lerp(dnaScrollSpinRef.current, delta * 18, 0.25)
  })

  return (
    <>
      <color attach="background" args={['#030712']} />
      <fog attach="fog" args={['#030712', 22, 55]} />

      {/* ── Lighting — healthcare teal/cyan palette ───────────── */}
      <ambientLight intensity={0.3} />
      {/* Main key */}
      <directionalLight position={[5, 8, 5]}   intensity={1.5} color="#e0f2fe" />
      {/* Cool fill */}
      <directionalLight position={[-5, -3, -5]} intensity={0.5} color="#22d3ee" />
      {/* Rim */}
      <pointLight position={[-4, 4, -2]}  intensity={2.5} color="#67e8f9" />
      {/* Back glow */}
      <pointLight position={[0, 1.5, -4]} intensity={3.5} color="#0e7490" distance={11} decay={2} />
      {/* Right-side fill for skull */}
      <pointLight position={[5, 1, 2]}    intensity={2.0} color="#a5f3fc" />

      <Environment preset="studio" background={false} />

      <Stars radius={90} depth={55} count={2500} factor={3} saturation={0.1} fade speed={0.2} />

      <CameraRig mouse={mouse} />

      {/* ── Section 1 (Genomics): dna — CENTER, spins faster while scrolling ── */}
      <Suspense fallback={null}>
        <GLBSlot
          path="/models/dna.gltf"
          mouse={mouse}
          opacityRef={opacityDna}
          position={[0, 0, 0]}
          scale={1.5}
          spinSpeed={0.22}
          scrollSpinRef={dnaScrollSpinRef}
          tiltStrength={0}
          floatAmplitude={0.14}
          floatSpeed={0.55}
          normalizeScene
        />
      </Suspense>

      <EffectComposer>
        <Bloom
          intensity={0.8}
          luminanceThreshold={0.25}
          luminanceSmoothing={0.85}
          mipmapBlur
        />
      </EffectComposer>
    </>
  )
}

// ── Scene (exported) ──────────────────────────────────────────

export function Scene({ scrollRef }: { scrollRef: React.MutableRefObject<number> }) {
  const mouseRef = useRef<MouseVec>({ x: 0, y: 0 })

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouseRef.current = {
        x:  (e.clientX / window.innerWidth)  * 2 - 1,
        y: -((e.clientY / window.innerHeight) * 2 - 1),
      }
    }
    window.addEventListener('mousemove', onMove, { passive: true })
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  return (
    <Canvas
      camera={{ position: [0, 0.2, 6], fov: 50, near: 0.1, far: 200 }}
      dpr={[1, 1.5]}
      gl={{
        antialias: true,
        alpha: false,
        // 'default' lets the OS manage GPU selection; 'high-performance'
        // requests discrete GPU which macOS/mobile can reclaim, causing
        // context loss after a few seconds of rendering.
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.3
        // Restore rendering after a GPU context loss event
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault()
        })
        gl.domElement.addEventListener('webglcontextrestored', () => {
          gl.setSize(gl.domElement.clientWidth, gl.domElement.clientHeight)
        })
      }}
      style={{ background: '#030712' }}
    >
      <SceneContent mouse={mouseRef} scrollRef={scrollRef} />
    </Canvas>
  )
}

