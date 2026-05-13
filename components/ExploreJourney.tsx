'use client'

/**
 * ExploreJourney.tsx
 *
 * Scroll-hijacked, full-screen DNA → Human storytelling experience.
 * The page never actually scrolls — wheel / touch / keyboard events
 * accumulate a virtual progress (0–1) that drives both the 3D phase
 * transitions and the narrative text overlays.
 *
 * Phase map:
 *   dna        progress 0.00 – 0.44   chapters 0-1
 *   transform  progress 0.44 – 0.56   burst only, no text
 *   humanoid   progress 0.56 – 1.00   chapters 2-3
 *
 * Chapter → section text:
 *   0  (0.00-0.22)  "The Code of Life"
 *   1  (0.22-0.44)  "From Molecule to Form"
 *   2  (0.56-0.75)  "Intelligent Regeneration"
 *   3  (0.75-1.00)  "Redefined / Begin Your Journey" + CTA
 */

import { useRef, useState, useEffect, Suspense, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Stars, Center, useGLTF } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import { motion, AnimatePresence, useMotionValue, useSpring } from 'framer-motion'
import * as THREE from 'three'
import { GLBSlot, HumanoidSlot } from './Model'

// ── Types ─────────────────────────────────────────────────────

type Phase = 'dna' | 'transform' | 'humanoid'

// ── Section content ───────────────────────────────────────────

const SECTIONS: Array<{
  eyebrow: string
  heading: string
  body: string
  cta: string | null
}> = [
  {
    eyebrow: 'The Blueprint',
      heading: 'Genetic Origins',
    body:    'Every strand carries the blueprint of who we are.',
    cta:     null,
  },
  {
    eyebrow: 'Molecular Assembly',
      heading: 'Evolution in Motion',
    body:    'Watch as the building blocks of life take shape.',
    cta:     null,
  },
  {
    eyebrow: 'Transformation',
    heading: 'Intelligent\nRegeneration',
    body:    'The future of human restoration begins here.',
    cta:     null,
  },
  {
    eyebrow: 'Assembled from your genome',
    heading: 'Begin Your\nJourney',
    body:    'The platform is ready. Your genomic story awaits.',
    cta:     'Skip to Top',
  },
]

// ── Total virtual scroll distance (px) ───────────────────────

const TOTAL_SCROLL = 3200

// ── Particle mesh bridge ─────────────────────────────────────
// Nodes start in a helix-like cloud and converge toward a humanoid silhouette.
// Links between nodes keep both stages feeling like one continuous structure.

const MESH_NODES = Array.from({ length: 84 }, (_, i) => {
  const t = (i / 84) * Math.PI * 2
  const band = i % 3

  // Start pose: loose vertical helix volume
  const helixRadius = band === 0 ? 86 : band === 1 ? 58 : 34
  const sx = Math.cos(t * 2.2 + band * 0.9) * helixRadius
  const sy = -230 + (i / 83) * 460 + Math.sin(t * 5.2) * 10

  // End pose: stylized humanoid silhouette (head/torso/legs weighting)
  const u = i / 83
  let width = 40
  if (u < 0.18) width = 30 // head
  else if (u < 0.38) width = 90 // shoulders/upper arms
  else if (u < 0.72) width = 44 // torso
  else width = 70 // hips/legs split

  let tx = Math.sin(t * 1.7) * width * 0.62
  const ty = -185 + u * 390

  // Shoulder flare for clearer humanoid read
  if (u > 0.26 && u < 0.42) {
    const shoulder = 1 - Math.abs(u - 0.34) / 0.08
    tx += Math.sign(Math.sin(t)) * 54 * Math.max(0, shoulder)
  }

  // Leg split in lower section
  if (u > 0.74) {
    const legSide = i % 2 === 0 ? -1 : 1
    tx += legSide * (u - 0.74) * 120
  }

  return {
    id: i,
    sx,
    sy,
    tx,
    ty,
    size: 3 + (i % 4),
    delay: (i % 14) * 0.018,
    dur: 0.8 + (i % 5) * 0.06,
  }
})

const MESH_LINKS = Array.from({ length: 84 }, (_, i) => [
  { id: `n-${i}`, from: i, to: (i + 1) % 84, delay: (i % 12) * 0.015 },
  { id: `d-${i}`, from: i, to: (i + 7) % 84, delay: (i % 10) * 0.017 },
]).flat()

// ── Particle blocks transition ─────────────────────────────────
// Large blocks form from DNA helix and converge to humanoid silhouette

const BLOCK_PARTICLES = Array.from({ length: 64 }, (_, i) => {
  const t = i / 64
  const angle = t * Math.PI * 4
  const strand = i % 2 === 0 ? 1 : -1
  const radius = 32 + Math.random() * 14
  const colors = ['#2dd4bf', '#22d3ee', '#818cf8', '#67e8f9', '#06b6d4']
  
  // Create a denser 3D grid of larger blocks (4 × 4 × 4)
  const gridX = Math.floor(i / 16) - 1.5
  const gridY = Math.floor((i % 16) / 4) - 1.5
  const gridZ = (i % 4) - 1.5
  
  return {
    id: i,
    // Initial: scattered in helix formation
    startX: Math.cos(angle) * radius * strand,
    startY: Math.sin(angle * 0.5) * 36 - 5,
    startZ: 0,
    // Mid: form into blocks
    blockX: gridX * 7,
    blockY: gridY * 7 + 2,
    blockZ: gridZ * 7,
    // Colors transition from teal/cyan to white
    color: colors[Math.floor(i / 8) % colors.length],
    size: 6 + (i % 4) * 2,
    // Staggered delays that finish before humanoid appears
    delay: i * 0.018,
  }
})

// ── DNA R3F canvas ────────────────────────────────────────────

function DNACanvas({
  turboRef,
  morphFadeRef,
}: {
  turboRef: React.MutableRefObject<number>
  morphFadeRef: React.MutableRefObject<number>
}) {
  const opacityRef = useRef<number>(1)
  const mouseRef   = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouseRef.current = {
        x:  (e.clientX / window.innerWidth  - 0.5) * 2,
        y: -(e.clientY / window.innerHeight - 0.5) * 2,
      }
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  return (
    <Canvas
      camera={{ position: [0, 0, 5], fov: 50, near: 0.1, far: 200 }}
      dpr={[1, 1.5]}
      gl={{
        antialias:                    true,
        alpha:                        false,
        powerPreference:              'default',
        failIfMajorPerformanceCaveat: false,
      }}
    >
      <color attach="background" args={['#030712']} />
      <ambientLight intensity={0.2} />
      <directionalLight position={[5, 8, 5]}   intensity={1.05} color="#e0f2fe" />
      <pointLight     position={[-4, 4, -2]}    intensity={1.6} color="#67e8f9" />
      <pointLight     position={[0, 1.5, -4]}   intensity={2.1} color="#0e7490" distance={11} decay={2} />
      <Environment preset="studio" background={false} />
      <Stars radius={90} depth={55} count={2000} factor={3} saturation={0.1} fade speed={0.2} />

      <Suspense fallback={null}>
        <Center disableY>
          <DNAMorphSlot
            path="/models/dna.gltf"
            mouse={mouseRef}
            opacityRef={opacityRef}
            morphFadeRef={morphFadeRef}
            position={[0, 0, 0]}
            scale={1.5}
            spinSpeed={0.45}
            tiltStrength={0}
            floatAmplitude={0.1}
            floatSpeed={0.55}
            normalizeScene
            scrollSpinRef={turboRef}
          />
        </Center>
      </Suspense>

      <EffectComposer>
        <Bloom intensity={0.75} luminanceThreshold={0.34} luminanceSmoothing={0.9} mipmapBlur />
      </EffectComposer>
    </Canvas>
  )
}

// ── Humanoid R3F canvas ───────────────────────────────────────

function HumanoidCanvas({
  morphFadeRef,
}: {
  morphFadeRef: React.MutableRefObject<number>
}) {
  return (
    <Canvas
      camera={{ position: [0, 0.4, 5.5], fov: 42, near: 0.1, far: 200 }}
      dpr={[1, 1.5]}
      gl={{
        antialias:                    true,
        alpha:                        false,
        powerPreference:              'default',
        failIfMajorPerformanceCaveat: false,
      }}
    >
      <color attach="background" args={['#030712']} />
      {/* Warm golden rim + fill lighting so the emissive gold reads rich */}
      <ambientLight intensity={0.25} color="#fef3c7" />
      <directionalLight position={[4, 8, 5]}    intensity={1.2} color="#ffe082" />
      <pointLight      position={[0, 3, 2]}     intensity={2.2} color="#f59e0b" distance={15} decay={2} />
      <pointLight      position={[-3, 0, -2]}   intensity={0.9} color="#d97706" distance={10} decay={2} />
      <pointLight      position={[0, -2, 1.5]}  intensity={0.7} color="#fbbf24" distance={9}  decay={2} />
      <Stars radius={80} depth={50} count={1400} factor={2} saturation={0} fade speed={0.12} />

      <Suspense fallback={null}>
        <Center>
          <HumanoidMorphSlot
            path="/models/scene.gltf"
            scale={1.55}
            position={[-0.32, -0.3, 0]}
            wakeSpinSpeed={0.64}
            morphFadeRef={morphFadeRef}
          />
        </Center>
      </Suspense>

      <EffectComposer>
        <Bloom intensity={1.4} luminanceThreshold={0.22} luminanceSmoothing={0.88} mipmapBlur />
      </EffectComposer>
    </Canvas>
  )
}

// ── DNA morph slot — GLBSlot with phase-locked fade for vertex dissolve ────

/**
 * DNAMorphSlot wraps GLBSlot and applies morphFadeRef opacity multiplier
 * during the transform phase, so the DNA dissolves in sync with the mesh bridge.
 * The fade feels like vertex-by-vertex scanline dissolve via material opacity.
 */
interface DNAMorphSlotProps extends React.ComponentProps<typeof GLBSlot> {
  morphFadeRef: React.MutableRefObject<number>
}

function DNAMorphSlot(props: DNAMorphSlotProps) {
  const { morphFadeRef, ...glbProps } = props
  const materialsRef = useRef<THREE.MeshStandardMaterial[]>([])

  // Capture materials from the GLBSlot's scene traverse
  const { scene: rawScene } = useGLTF(glbProps.path)
  const materials = useMemo(() => {
    const mats: THREE.MeshStandardMaterial[] = []
    rawScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      if (Array.isArray(mesh.material)) {
        mats.push(...(mesh.material as THREE.MeshStandardMaterial[]))
      } else {
        mats.push(mesh.material as THREE.MeshStandardMaterial)
      }
    })
    materialsRef.current = mats
    return mats
  }, [rawScene])

  // Apply morphFadeRef multiplier each frame for smooth dissolve
  useFrame(() => {
    for (const mat of materialsRef.current) {
      if (mat.opacity !== undefined) {
        // Multiply by morphFadeRef for the phase-locked fade
        mat.opacity = THREE.MathUtils.lerp(
          mat.opacity,
          (glbProps.opacityRef?.current ?? 1) * morphFadeRef.current,
          0.16,
        )
      }
    }
  })

  // Render the standard GLBSlot without morph handling (we override in useFrame above)
  return <GLBSlot {...glbProps} />
}

// ── Humanoid morph slot — HumanoidSlot with phase-locked INVERSE fade ──────

/**
 * HumanoidMorphSlot wraps HumanoidSlot and applies (1 - morphFadeRef) opacity,
 * so the humanoid fades IN while the DNA fades OUT during transform.
 * Creates seamless vertex-by-vertex emergence via material opacity.
 */
interface HumanoidMorphSlotProps extends React.ComponentProps<typeof HumanoidSlot> {
  morphFadeRef: React.MutableRefObject<number>
}

function HumanoidMorphSlot(props: HumanoidMorphSlotProps) {
  const { morphFadeRef, ...humanoidProps } = props
  const materialsRef = useRef<THREE.MeshStandardMaterial[]>([])

  // Capture materials from the humanoid scene
  const { scene: rawScene } = useGLTF(humanoidProps.path)
  const materials = useMemo(() => {
    const mats: THREE.MeshStandardMaterial[] = []
    rawScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      if (Array.isArray(mesh.material)) {
        mats.push(...(mesh.material as THREE.MeshStandardMaterial[]))
      } else {
        mats.push(mesh.material as THREE.MeshStandardMaterial)
      }
    })
    materialsRef.current = mats
    return mats
  }, [rawScene])

  // Apply INVERTED morphFadeRef each frame for smooth fade-in
  useFrame(() => {
    for (const mat of materialsRef.current) {
      if (mat.opacity !== undefined) {
        // Inverted: (1 - morphFadeRef) so humanoid appears as DNA disappears
        const targetOpacity = 1 - morphFadeRef.current
        mat.opacity = THREE.MathUtils.lerp(mat.opacity, targetOpacity, 0.16)
      }
    }
  })

  // Render the standard HumanoidSlot without morph handling (we override above)
  return <HumanoidSlot {...humanoidProps} />
}

// ── Particle block bridge — DNA to humanoid via converging blocks ────────────

function ParticleBlockBridge({ displayProgress }: { displayProgress: number }) {
  const isVisible = displayProgress >= 0.40 && displayProgress <= 0.68
  
  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="particle-blocks"
          className="absolute inset-0 flex items-center justify-center pointer-events-none z-[14]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
        >
          {/* Large particle blocks form from DNA helix and converge */}
          {BLOCK_PARTICLES.map((p) => (
            <motion.div
              key={p.id}
              className="absolute rounded-lg"
              style={{
                width: p.size,
                height: p.size,
                backgroundColor: p.color,
                filter: 'blur(0.8px)',
                boxShadow: `0 0 12px 3px ${p.color}aa`,
              }}
              variants={{
                hidden: {
                  x: `${p.startX}vw`,
                  y: `${p.startY}vh`,
                  z: `${p.startZ}px`,
                  opacity: 0.8,
                  scale: 0.8,
                },
                show: {
                  x: `${p.blockX}px`,
                  y: `${p.blockY}px`,
                  z: `${p.blockZ}px`,
                  opacity: 0,
                  scale: 0,
                  transition: {
                    duration: 2.2,
                    delay: p.delay,
                    ease: [0.42, 0, 1, 1],
                  },
                },
              }}
              initial="hidden"
              animate="show"
            />
          ))}

          {/* Central convergence glow — particle blocks meeting point */}
          <motion.div
            className="absolute rounded-full pointer-events-none"
            style={{
              width: 280,
              height: 280,
              background:
                'radial-gradient(circle, rgba(34,211,238,0.4) 0%, rgba(6,182,212,0.2) 35%, transparent 70%)',
            }}
            initial={{ scale: 0, opacity: 0 }}
            animate={{
              scale: [0, 2.5, 1.5, 0],
              opacity: [0, 1.2, 0.7, 0],
              transition: { duration: 2.0, delay: 0.9, ease: 'easeOut' },
            }}
          />

          {/* Outer crystalline ring pulse */}
          <motion.div
            className="absolute rounded-full border-2 border-cyan-400/40 pointer-events-none"
            style={{ width: 360, height: 360 }}
            initial={{ scale: 0.1, opacity: 0 }}
            animate={{
              scale: [0.1, 1.8, 1.3, 0],
              opacity: [0, 0.6, 0.3, 0],
              transition: { duration: 2.2, delay: 1.3, ease: 'easeOut' },
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ── Progress dots (right-side chapter indicator) ─────────────

function ProgressDots({ chapter, phase }: { chapter: number; phase: Phase }) {
  return (
    <div className="fixed right-8 top-1/2 -translate-y-1/2 z-[500] flex flex-col gap-3 pointer-events-none">
      {[0, 1, 2, 3].map((i) => {
        const active = chapter === i && phase !== 'transform'
        return (
          <div
            key={i}
            className="rounded-full transition-all duration-500"
            style={{
              width:           active ? 6 : 3,
              height:          active ? 6 : 3,
              backgroundColor: active
                ? 'rgba(45,212,191,0.9)'
                : 'rgba(255,255,255,0.15)',
              boxShadow: active ? '0 0 8px 2px rgba(45,212,191,0.45)' : 'none',
            }}
          />
        )
      })}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────

export function ExploreJourney() {
  const router = useRouter()

  // Virtual scroll — driven by wheel / touch / keyboard
  const rawProgress = useRef(0)
  const motionVal   = useMotionValue(0)
  const smoothVal   = useSpring(motionVal, { stiffness: 72, damping: 22 })

  const [phase,            setPhase]           = useState<Phase>('dna')
  const [chapter,          setChapter]         = useState(0)
  const [displayProgress,  setDisplayProgress] = useState(0)
  const [burstKey,         setBurstKey]        = useState(0)
  const [flashKey,         setFlashKey]        = useState(0)

  const prevPhase   = useRef<Phase>('dna')
  const prevChapter = useRef(0)
  const bottomLockRef = useRef(false)
  const lastManualInputAtRef = useRef(0)
  const autoAdvanceDoneRef = useRef(false)

  // Drives extra Y-spin on the DNA model — ramped up during transform
  const dnaTurboRef = useRef(0)

  // Drives DNA material opacity fade during morph — syncs with mesh bridge
  const dnaMorphFadeRef = useRef(0)

  // CSS scaleX that squeezes the DNA thinner across slides 2 & 3.
  // Direct motion value (no spring) for instant responsive width restoration on upward scroll.
  const dnaThinX = useMotionValue(1)
  const prewarmHumanoid = displayProgress >= 0.4
  const showHumanoid = phase === 'humanoid'
  const showMeshBridge = phase === 'transform' || (phase === 'humanoid' && displayProgress < 0.68)

  // Lock page scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  // Ensure deterministic top-of-journey state on first paint/reload.
  // This prevents a black frame waiting for the first input-driven progress update.
  useEffect(() => {
    bottomLockRef.current = false
    rawProgress.current = 0
    prevPhase.current = 'dna'
    prevChapter.current = 0
    dnaTurboRef.current = 0
    dnaMorphFadeRef.current = 1
    dnaThinX.set(1)

    setPhase('dna')
    setChapter(0)
    setDisplayProgress(0)
    motionVal.set(0)
  }, [motionVal, dnaThinX])

  // Intercept wheel / touch / keyboard → accumulate virtual progress
  useEffect(() => {
    const addDelta = (delta: number) => {
      // Once user reaches bottom, lock further wheel/touch/key scrolling.
      if (bottomLockRef.current) return
      if (delta !== 0) lastManualInputAtRef.current = Date.now()
      rawProgress.current = Math.max(0, Math.min(1, rawProgress.current + delta / TOTAL_SCROLL))
      if (rawProgress.current >= 1) bottomLockRef.current = true
      motionVal.set(rawProgress.current)
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      addDelta(e.deltaY)
    }

    let touchY = 0
    const onTouchStart = (e: TouchEvent) => { touchY = e.touches[0].clientY }
    const onTouchMove  = (e: TouchEvent) => {
      e.preventDefault()
      const dy = touchY - e.touches[0].clientY
      touchY   = e.touches[0].clientY
      addDelta(dy * 2)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') addDelta(220)
      if (e.key === 'ArrowUp'   || e.key === 'PageUp')   addDelta(-220)
    }

    window.addEventListener('wheel',      onWheel,      { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true  })
    window.addEventListener('touchmove',  onTouchMove,  { passive: false })
    window.addEventListener('keydown',    onKeyDown)
    return () => {
      window.removeEventListener('wheel',      onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove',  onTouchMove)
      window.removeEventListener('keydown',    onKeyDown)
    }
  }, [motionVal])

  // Auto-advance: when user reaches chapter 1 (Evolution in Motion),
  // jump to next section after 1s only if no manual input occurred.
  useEffect(() => {
    if (chapter !== 1) {
      autoAdvanceDoneRef.current = false
      return
    }
    if (autoAdvanceDoneRef.current) return

    const enteredAt = Date.now()
    const timer = window.setTimeout(() => {
      const stillInEvolutionWindow = rawProgress.current >= 0.22 && rawProgress.current < 0.44
      const noManualInputSinceEnter = lastManualInputAtRef.current <= enteredAt

      if (stillInEvolutionWindow && noManualInputSinceEnter) {
        autoAdvanceDoneRef.current = true
        rawProgress.current = 0.56
        motionVal.set(0.56)
      }
    }, 1000)

    return () => window.clearTimeout(timer)
  }, [chapter, motionVal])

  const handleSkipToTop = () => {
    window.location.reload()
  }

  // Subscribe to smooth progress → update phase, chapter & turbo spin
  useEffect(() => {
    const unsub = smoothVal.on('change', (p) => {
      setDisplayProgress(p)

      // Ramp DNA turbo spin: starts at p=0.36, peaks at p=0.52
      // smoothstep gives a natural ease-in curve
      const t = Math.max(0, Math.min(1, (p - 0.36) / (0.52 - 0.36)))
      const smoothT = t * t * (3 - 2 * t) // smoothstep
      dnaTurboRef.current = smoothT * 7   // 0 → 7 extra rad/frame

      // DNA morph fade: during transform (0.44–0.56) the DNA dissolves
      // Early humanoid (0.56–0.68) it continues fading, then locks at 0
      const morphStart = 0.40   // slightly before transform for lead-in
      const morphEnd = 0.68     // into early humanoid phase
      const morphT = Math.max(0, Math.min(1, (p - morphStart) / (morphEnd - morphStart)))
      dnaMorphFadeRef.current = Math.max(0, 1 - morphT)

      // DNA width squeeze (bidirectional):
      //  p <= 0.22 => full width (1)
      //  p >= 0.52 => thinnest (0.12)
      //  in-between => linearly interpolated
      const thinT = Math.max(0, Math.min(1, (p - 0.22) / (0.52 - 0.22)))
      const thinScale = 1 - thinT * 0.88
      dnaThinX.set(thinScale)

      // Phase
      const newPhase: Phase =
        p < 0.44 ? 'dna'       :
        p < 0.56 ? 'transform' :
        'humanoid'

      if (newPhase !== prevPhase.current) {
        if (newPhase === 'transform') {
          setBurstKey((k) => k + 1)
          setFlashKey((k) => k + 1)
        }
        prevPhase.current = newPhase
        setPhase(newPhase)
      }

      // Chapter — frozen during transform window so text doesn't flash
      let ch = prevChapter.current
      if (p < 0.44)       ch = p < 0.22 ? 0 : 1
      else if (p >= 0.56) ch = p < 0.75 ? 2 : 3

      if (ch !== prevChapter.current) {
        prevChapter.current = ch
        setChapter(ch)
      }
    })
    return unsub
  }, [smoothVal, dnaThinX])

  const ease = [0.16, 1, 0.3, 1] as const

  return (
    <div className="fixed inset-0 bg-[#030712] overflow-hidden">

      {/* ── DNA R3F canvas ─────────────────────────────── */}
      <AnimatePresence initial={false}>
        {(phase === 'dna' || phase === 'transform') && (
          <motion.div
            key="dna-canvas"
            className="absolute inset-0"
            style={{ scaleX: dnaThinX, transformOrigin: 'center center' }}
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
          >
            <DNACanvas turboRef={dnaTurboRef} morphFadeRef={dnaMorphFadeRef} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Scan flash — fires when transform phase begins ── */}
      <AnimatePresence>
        {phase === 'transform' && (
          <motion.div
            key={`flash-${flashKey}`}
            className="absolute inset-0 pointer-events-none z-10"
          >
            {/* Cool core pulse */}
            <motion.div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 58% 48% at 50% 50%, rgba(224,242,254,0.9) 0%, rgba(103,232,249,0.62) 30%, rgba(20,184,166,0.22) 62%, transparent 84%)',
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 0] }}
              transition={{ duration: 0.55, times: [0, 0.18, 1], ease: 'easeOut' }}
            />
            {/* Secondary cyan bloom */}
            <motion.div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 88% 74% at 50% 50%, rgba(6,182,212,0.36) 0%, rgba(45,212,191,0.18) 52%, transparent 82%)',
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 0] }}
              transition={{ duration: 1.4, times: [0, 0.22, 1], ease: 'easeOut' }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Humanoid: instant zoom-out reveal ──────────── */}
      <AnimatePresence>
        {(showHumanoid || prewarmHumanoid) && (
          <motion.div
            key="humanoid"
            className="absolute inset-0"
            initial={false}
            animate={{
              opacity: showHumanoid ? 1 : 0,
              scale:   showHumanoid ? 1 : 1.06,
            }}
            exit={{ opacity: 0, scale: 1.06 }}
            transition={{
              opacity: { duration: 0.22, ease: 'easeOut' },
              scale:   { duration: 0.3,  ease: [0.16, 1, 0.3, 1] },
            }}
            style={{
              transformOrigin: '50% 50%',
              pointerEvents: showHumanoid ? 'auto' : 'none',
            }}
          >
            {/* Humanoid canvas — pre-mounted, centered, no translate offsets */}
            <div className="absolute inset-0">
              <HumanoidCanvas morphFadeRef={dnaMorphFadeRef} />
            </div>
            {/* Edge vignette */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: [
                  'radial-gradient(ellipse 100% 35% at 50% 0%,   rgba(3,7,18,0.92) 0%, transparent 100%)',
                  'radial-gradient(ellipse 100% 30% at 50% 100%, rgba(3,7,18,0.92) 0%, transparent 100%)',
                ].join(', '),
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Particle block bridge — DNA → Humanoid transition ── */}
      <ParticleBlockBridge displayProgress={displayProgress} />

      {/* ── Particle-mesh morph bridge ─────────────────── */}
      <AnimatePresence>
        {showMeshBridge && (
          <motion.div
            key={`burst-${burstKey}`}
            className="absolute inset-0 pointer-events-none z-[14]"
            initial={{ opacity: 1 }}
            animate={{ opacity: phase === 'transform' ? 1 : 0.45 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
          >
            <svg
              viewBox="-420 -420 840 840"
              className="absolute inset-0 w-full h-full"
              preserveAspectRatio="xMidYMid slice"
            >
              {MESH_LINKS.map((edge) => {
                const from = MESH_NODES[edge.from]
                const to = MESH_NODES[edge.to]
                return (
                  <motion.line
                    key={edge.id}
                    stroke="rgba(125, 211, 252, 0.35)"
                    strokeWidth={1}
                    initial={{ x1: from.sx, y1: from.sy, x2: to.sx, y2: to.sy, opacity: 0 }}
                    animate={{
                      x1: [from.sx, from.tx],
                      y1: [from.sy, from.ty],
                      x2: [to.sx, to.tx],
                      y2: [to.sy, to.ty],
                      opacity: [0, 0.75, 0.45],
                    }}
                    transition={{
                      duration: 1.0,
                      delay: edge.delay,
                      times: [0, 0.62, 1],
                      ease: [0.2, 0, 0.6, 1],
                    }}
                  />
                )
              })}
            </svg>

            {MESH_NODES.map((node) => (
              <motion.div
                key={node.id}
                className="absolute rounded-full"
                style={{
                  width: node.size,
                  height: node.size,
                  left: '50%',
                  top: '50%',
                  marginLeft: -(node.size / 2),
                  marginTop: -(node.size / 2),
                  background: 'rgba(186,230,253,0.95)',
                  boxShadow: '0 0 10px rgba(34,211,238,0.6)',
                }}
                initial={{ x: node.sx, y: node.sy, opacity: 0, scale: 0.8 }}
                animate={{
                  x: [node.sx, node.tx],
                  y: [node.sy, node.ty],
                  opacity: [0, 1, 0.5],
                  scale: [0.8, 1, 0.9],
                }}
                transition={{
                  duration: node.dur,
                  delay: node.delay,
                  times: [0, 0.58, 1],
                  ease: [0.16, 1, 0.3, 1],
                }}
              />
            ))}

            {/* Core pulse anchors both forms during morph */}
            <motion.div
              className="absolute rounded-full"
              style={{
                width: 420,
                height: 420,
                left: '50%',
                top: '50%',
                marginLeft: -210,
                marginTop: -210,
                border: '1px solid rgba(125,211,252,0.48)',
                boxShadow: '0 0 70px rgba(56,189,248,0.28)',
              }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.25, 1.9], opacity: [0, 0.8, 0] }}
              transition={{ duration: 0.95, ease: 'easeOut' }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Film grain ─────────────────────────────────── */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none z-[9999]"
        style={{
          opacity: 0.025,
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n' x='0' y='0'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.68' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='200' height='200' filter='url(%23n)'/%3E%3C/svg%3E\")",
          animation: 'grain 0.45s steps(1) infinite',
        }}
      />

      {/* ── Centered section text ──────────────────────── */}
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none" style={{ marginLeft: '3.5vw' }}>
        <AnimatePresence mode="wait" initial={false}>
          {phase !== 'transform' && (
            <motion.div
              key={chapter}
              className="flex flex-col items-center text-center px-8"
              initial={false}
              animate={{ opacity: 1, y: 0  }}
              exit={{    opacity: 0, y: -20 }}
              transition={{ duration: 0.85, ease }}
            >
              <p className="flex items-center gap-3 text-[9px] tracking-[0.44em] uppercase
                            text-teal-400/50 mb-7 select-none">
                <span className="w-6 h-px bg-teal-400/30" />
                {SECTIONS[chapter].eyebrow}
                <span className="w-6 h-px bg-teal-400/30" />
              </p>

              <h2
                className="font-bold leading-[1.04] tracking-tight text-white
                           whitespace-pre-line select-none"
                style={{ fontSize: 'clamp(3rem, 9vw, 8.5rem)' }}
              >
                {SECTIONS[chapter].heading}
              </h2>

              <p
                className="mt-7 font-light max-w-[36ch] leading-relaxed select-none"
                style={{
                  fontSize: 'clamp(0.95rem, 1.4vw, 1.2rem)',
                  color:    'rgba(255,255,255,0.38)',
                }}
              >
                {SECTIONS[chapter].body}
              </p>

              {SECTIONS[chapter].cta && (
                <motion.button
                  className="pointer-events-auto mt-12 px-10 py-4 rounded-full
                             bg-teal-500 text-white text-sm font-medium
                             hover:bg-teal-400 transition-colors duration-300
                             tracking-wide shadow-lg shadow-teal-900/50"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0  }}
                  transition={{ delay: 0.55 }}
                  onClick={handleSkipToTop}
                >
                  {SECTIONS[chapter].cta}
                </motion.button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Scroll hint (fades after first scroll) ─────── */}
      <AnimatePresence>
        {displayProgress < 0.03 && (
          <motion.div
            className="absolute bottom-10 inset-x-0 flex flex-col items-center gap-2
                       pointer-events-none z-[400]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{    opacity: 0 }}
            transition={{ delay: 1.6, duration: 0.8 }}
          >
            <span className="text-[9px] tracking-[0.3em] uppercase text-white/30">
              Scroll
            </span>
            <div className="w-px h-8 bg-gradient-to-b from-white/25 to-transparent" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Chapter progress dots ──────────────────────── */}
      <ProgressDots chapter={chapter} phase={phase} />

      {/* ── Back button ────────────────────────────────── */}
      <motion.button
        onClick={() => router.push('/')}
        className="absolute top-7 left-8 z-[500] flex items-center gap-2.5
                   text-white/30 hover:text-white/70 text-[10px] tracking-[0.35em]
                   uppercase transition-colors duration-300"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8, duration: 0.6 }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Back
      </motion.button>

      {/* ── Brand wordmark ─────────────────────────────── */}
      <motion.span
        className="absolute top-7 right-8 z-[500] text-[11px] tracking-[0.28em]
                   uppercase font-semibold text-white/25 pointer-events-none"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8, duration: 0.6 }}
      >
        Satyam
      </motion.span>

    </div>
  )
}

// Preload assets once the explore chunk is evaluated so phase switches are instant.
useGLTF.preload('/models/dna.gltf')
useGLTF.preload('/models/scene.gltf')

