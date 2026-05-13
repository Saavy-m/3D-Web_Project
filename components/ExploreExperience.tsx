'use client'

/**
 * ExploreExperience.tsx
 *
 * Full-screen overlay triggered by "Explore Platform".
 *
 * Three phases:
 *   1. dna      (0 – 3.5 s)  — Vertical spinning DNA helix fills the screen
 *   2. descend  (3.5 – 5.8 s)— DNA slides entirely off the bottom; when
 *                               half-visible (~4.5 s) golden+white dust
 *                               scatters outward from the model centre
 *   3. humanoid (5.8 s +)    — Converging gold/white dust reassembles into
 *                               the humanoid; model zooms in from below with
 *                               a blur-dissolve effect
 */

import { useRef, useState, useEffect, Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { Environment, Stars } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import { motion, AnimatePresence } from 'framer-motion'
import Spline from '@splinetool/react-spline'
import { GLBSlot } from './Model'

type Phase = 'dna' | 'descend' | 'humanoid'

// ── Golden+white scatter dust — disintegrates from DNA centre ────────────────
const SCATTER_DUST = Array.from({ length: 65 }, (_, i) => {
  const angle       = (i / 65) * Math.PI * 2 + (Math.random() - 0.5) * 0.4
  const r           = 70 + Math.random() * 240
  const goldColors  = ['#fbbf24', '#f59e0b', '#fcd34d', '#fde68a', '#f97316']
  const whiteColors = ['#ffffff', '#f3f4f6', '#e0e8ff', '#fafafa', '#ffe4c4']
  const palette     = i % 3 !== 1 ? goldColors : whiteColors
  return {
    id:    i,
    color: palette[i % palette.length],
    size:  2 + (i % 5) * 1.4,
    delay: Math.random() * 0.55,
    dur:   1.0 + Math.random() * 0.7,
    tx:    Math.cos(angle) * r,
    ty:    Math.sin(angle) * r * 0.52 - 40,
  }
})

// ── Golden+white converge dust — swarms inward to form humanoid ──────────────
const CONVERGE_DUST = Array.from({ length: 65 }, (_, i) => {
  const angle       = (i / 65) * Math.PI * 2 + (Math.random() - 0.5) * 0.4
  const r           = 200 + Math.random() * 280
  const goldColors  = ['#fbbf24', '#f59e0b', '#fcd34d', '#fde68a', '#f97316']
  const whiteColors = ['#ffffff', '#f3f4f6', '#e0e8ff', '#fafafa', '#ffe4c4']
  const palette     = i % 3 !== 1 ? goldColors : whiteColors
  return {
    id:    `c${i}`,
    color: palette[i % palette.length],
    size:  2 + (i % 5) * 1.4,
    delay: Math.random() * 0.9,
    dur:   0.9 + Math.random() * 0.7,
    sx:    Math.cos(angle) * r,
    sy:    Math.sin(angle) * r * 0.52,
  }
})

// ── Isolated R3F canvas — only alive during the 'dna' phase ─────

function DNACanvas() {
  const opacityRef = useRef<number>(1)
  const mouseRef   = useRef({ x: 0, y: 0 })
  const spinRef    = useRef<number>(0)

  return (
    <Canvas
      camera={{ position: [0, 0, 5], fov: 50, near: 0.1, far: 200 }}
      dpr={[1, 1.5]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      }}
    >
      <color attach="background" args={['#030712']} />
      <ambientLight intensity={0.3} />
      <directionalLight position={[5, 8, 5]}   intensity={1.5} color="#e0f2fe" />
      <pointLight     position={[-4, 4, -2]}    intensity={2.5} color="#67e8f9" />
      <pointLight     position={[0, 1.5, -4]}   intensity={3.5} color="#0e7490" distance={11} decay={2} />
      <Environment preset="studio" background={false} />
      <Stars radius={90} depth={55} count={2000} factor={3} saturation={0.1} fade speed={0.2} />

      <Suspense fallback={null}>
        <GLBSlot
          path="/models/dna.gltf"
          mouse={mouseRef}
          opacityRef={opacityRef}
          position={[0, 0, 0]}
          scale={1.5}
          spinSpeed={0.45}
          tiltStrength={0}
          floatAmplitude={0.1}
          floatSpeed={0.55}
          normalizeScene
          scrollSpinRef={spinRef}
        />
      </Suspense>

      <EffectComposer>
        <Bloom intensity={1.4} luminanceThreshold={0.18} luminanceSmoothing={0.85} mipmapBlur />
      </EffectComposer>
    </Canvas>
  )
}

// ── Main overlay ──────────────────────────────────────────────

export function ExploreExperience({ onClose }: { onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('dna')

  useEffect(() => {
    // 3500 ms — begin DNA descent (canvas starts sliding off the bottom)
    const t1 = setTimeout(() => setPhase('descend'), 3500)
    // 4500 ms — DNA is ~halfway down; dust scatters + humanoid starts simultaneously
    const t2 = setTimeout(() => setPhase('humanoid'), 4500)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])

  return (
    <motion.div
      className="fixed inset-0 z-[500] bg-[#030712] overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
    >
      {/* Skip button */}
      <motion.button
        onClick={onClose}
        className="absolute top-6 right-8 z-[510] flex items-center gap-2 text-white/35
                   hover:text-white/75 text-[11px] tracking-[0.3em] uppercase
                   transition-colors duration-300 pointer-events-auto"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.2 }}
      >
        Skip <span className="w-5 h-px bg-current inline-block" />
      </motion.button>

      {/* ── DNA canvas — slides entirely off the bottom when 'descend' starts ── */}
      <AnimatePresence>
        {phase === 'dna' && (
          <motion.div
            key="dna-canvas"
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ y: '100vh', opacity: 0.2 }}
            transition={{ duration: 0.55, ease: [0.4, 0, 0.9, 1] }}
          >
            <DNACanvas />
          </motion.div>
        )}
      </AnimatePresence>

      {/* DNA label */}
      <AnimatePresence>
        {phase === 'dna' && (
          <motion.div
            key="dna-label"
            className="absolute bottom-[14vh] inset-x-0 text-center pointer-events-none"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.7, delay: 0.65 }}
          >
            <p className="text-[10px] tracking-[0.4em] uppercase text-teal-400/60 mb-2">
              Decoding the genome
            </p>
            <div className="flex items-center justify-center gap-2">
              <span className="w-8 h-px bg-teal-400/30" />
              <span className="text-white/20 text-[9px] tracking-widest uppercase">3.2 billion base pairs</span>
              <span className="w-8 h-px bg-teal-400/30" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Scatter dust — disintegration burst from DNA centre ─────── */}
      <AnimatePresence>
        {phase === 'humanoid' && (
          <motion.div
            key="scatter-dust"
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
          >
            {SCATTER_DUST.map((p) => (
              <motion.div
                key={p.id}
                className="absolute rounded-full"
                style={{
                  width:           p.size,
                  height:          p.size,
                  backgroundColor: p.color,
                  filter:          'blur(1px)',
                  boxShadow:       `0 0 8px 2px ${p.color}99`,
                }}
                initial={{ x: 0, y: 0, scale: 1.2, opacity: 0.9 }}
                animate={{ x: p.tx, y: p.ty, scale: 0, opacity: 0 }}
                transition={{ duration: p.dur, delay: 0, ease: [0.1, 0, 0.6, 1] }}
              />
            ))}

            {/* Golden glow at the disintegration origin */}
            <motion.div
              className="absolute rounded-full"
              style={{
                width:  320,
                height: 320,
                background:
                  'radial-gradient(circle, rgba(251,191,36,0.55) 0%, rgba(245,158,11,0.18) 40%, transparent 70%)',
              }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 2.4, 0.6, 0], opacity: [0, 1, 0.4, 0] }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            />

            {/* White flash ring */}
            <motion.div
              className="absolute rounded-full border border-white/30"
              style={{ width: 380, height: 380 }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.8, 0], opacity: [0, 0.5, 0] }}
              transition={{ duration: 0.3, delay: 0, ease: 'easeOut' }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Converge dust — swarms inward to form the humanoid ──────── */}
      <AnimatePresence>
        {phase === 'humanoid' && (
          <motion.div
            key="converge-dust"
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
          >
            {CONVERGE_DUST.map((p) => (
              <motion.div
                key={p.id}
                className="absolute rounded-full"
                style={{
                  width:           p.size,
                  height:          p.size,
                  backgroundColor: p.color,
                  filter:          'blur(1px)',
                  boxShadow:       `0 0 6px 2px ${p.color}88`,
                }}
                initial={{ x: p.sx, y: p.sy, scale: 1.2, opacity: 0.85 }}
                animate={{ x: 0, y: 0, scale: 0, opacity: 0 }}
                transition={{ duration: p.dur, delay: 0, ease: [0.4, 0, 1, 1] }}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Humanoid rises from converging dust ─────────────────────── */}
      <AnimatePresence>
        {phase === 'humanoid' && (
          <motion.div
            key="humanoid"
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 0.88, y: '6vh', filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1,   y: 0,      filter: 'blur(0px)' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.01, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Spline humanoid with perspective depth */}
            <div
              style={{
                width:  '100%',
                height: '100%',
                transform:       'perspective(900px) rotateX(-10deg)',
                transformOrigin: '50% 60%',
              }}
            >
              <Spline
                scene="https://prod.spline.design/H2dQgUitEwLqlI0F/scene.splinecode"
                style={{ width: '100%', height: '100%' }}
              />
            </div>

            {/* Top + bottom vignette */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: [
                  'radial-gradient(ellipse 100% 32% at 50% 0%,   rgba(3,7,18,0.95) 0%, transparent 100%)',
                  'radial-gradient(ellipse 100% 28% at 50% 100%, rgba(3,7,18,0.95) 0%, transparent 100%)',
                ].join(', '),
              }}
            />

            {/* Label + CTA */}
            <div className="absolute bottom-[11vh] inset-x-0 text-center pointer-events-none">
              <motion.p
                className="text-[10px] tracking-[0.4em] uppercase text-teal-400/70 mb-4"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.55 }}
              >
                Assembled from your genome
              </motion.p>
              <motion.button
                className="pointer-events-auto px-8 py-3 rounded-full bg-teal-500 text-white
                           text-sm font-medium hover:bg-teal-400 transition-colors duration-300
                           tracking-wide shadow-lg shadow-teal-900/50"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.85 }}
                onClick={onClose}
              >
                Enter the Platform →
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
