'use client'

/**
 * Hero.tsx
 *
 * Healthcare + AI themed overlay sections rendered over the sticky 3D canvas.
 * Each section is full-viewport height and scrolls naturally while the
 * canvas stays fixed behind them.
 */

import { useRef, useEffect } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import Spline from '@splinetool/react-spline'

const ease = [0.16, 1, 0.3, 1] as [number, number, number, number]

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  show: { opacity: 1, y: 0, transition: { duration: 0.9, ease } },
}

const fadeIn = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.9, ease } },
}

const stagger = (delay = 0.5) => ({
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.16, delayChildren: delay } },
})

// ── Spline humanoid statue ────────────────────────────────────

function SplineHumanoidScene() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        // Tilt the canvas plane so legs appear closer (bottom forward)
        // and head recedes (top back) — creates a genuine depth illusion
        transform: 'perspective(900px) rotateX(-10deg)',
        transformOrigin: '50% 60%',
      }}
    >
      <Spline
        scene="https://prod.spline.design/H2dQgUitEwLqlI0F/scene.splinecode"
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  )
}

// ── DNA → Particle Blocks → Humanoid transformation ────────
// Phase 1: DNA particles form into large block structures
// Phase 2: Blocks converge and fade as humanoid rises

const BLOCK_PARTICLES = Array.from({ length: 32 }, (_, i) => {
  const t = i / 32
  const angle = t * Math.PI * 4
  const strand = i % 2 === 0 ? 1 : -1
  const radius = 32 + Math.random() * 14
  const colors = ['#2dd4bf', '#22d3ee', '#818cf8', '#67e8f9', '#06b6d4']
  
  // Create a 3D grid of larger blocks
  const gridX = Math.floor(i / 8) - 2
  const gridY = Math.floor((i % 8) / 4) - 1
  const gridZ = i % 4 - 2
  
  return {
    id: i,
    // Initial: scattered in helix formation
    startX: Math.cos(angle) * radius * strand,
    startY: Math.sin(angle * 0.5) * 36 - 5,
    startZ: 0,
    // Mid: form into blocks
    blockX: gridX * 8,
    blockY: gridY * 8 + 2,
    blockZ: gridZ * 8,
    // Colors transition from teal/cyan to white
    color: colors[Math.floor(i / 6) % colors.length],
    size: 6 + (i % 4) * 2,
    // Staggered delays that finish before humanoid appears
    delay: i * 0.035,
  }
})

function DNAParticleBlockTransition() {
  return (
    <motion.div
      className="absolute inset-0 flex items-center justify-center pointer-events-none z-[5] overflow-hidden"
      initial="hidden"
      whileInView="show"
      viewport={{ once: false, amount: 0.35 }}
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
        variants={{
          hidden: { scale: 0, opacity: 0 },
          show: {
            scale: [0, 2.5, 1.5, 0],
            opacity: [0, 1.2, 0.7, 0],
            transition: { duration: 2.0, delay: 1.2, ease: 'easeOut' },
          },
        }}
      />

      {/* Outer crystalline ring pulse */}
      <motion.div
        className="absolute rounded-full border-2 border-cyan-400/40 pointer-events-none"
        style={{ width: 360, height: 360 }}
        variants={{
          hidden: { scale: 0.1, opacity: 0 },
          show: {
            scale: [0.1, 1.8, 1.3, 0],
            opacity: [0, 0.6, 0.3, 0],
            transition: { duration: 2.2, delay: 1.3, ease: 'easeOut' },
          },
        }}
      />
    </motion.div>
  )
}

// ── Reusable section wrapper ──────────────────────────────────

function SectionReveal({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <motion.div
      className={className}
      variants={stagger(0.2)}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.3 }}
    >
      {children}
    </motion.div>
  )
}

// ── Pill label ────────────────────────────────────────────────

function Eyebrow({ text }: { text: string }) {
  return (
    <motion.span
      variants={fadeUp}
      className="inline-flex items-center gap-2 text-[10px] tracking-[0.32em] uppercase
                 text-teal-400/70 font-light mb-5"
    >
      <span className="w-8 h-px bg-teal-400/40" />
      {text}
      <span className="w-8 h-px bg-teal-400/40" />
    </motion.span>
  )
}

// ─────────────────────────────────────────────────────────────
// Section 1 — Hero / above the fold
// ─────────────────────────────────────────────────────────────

export function HeroSection() {
  const splineWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onScroll = () => {
      if (!splineWrapRef.current) return
      const progress = Math.min(window.scrollY / window.innerHeight, 1)
      splineWrapRef.current.style.opacity = String(1 - progress * 1.8)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="relative h-screen overflow-hidden select-none">

      {/* ── Spline — full viewport, cursor-interactive ─────── */}
      <div ref={splineWrapRef} className="absolute inset-0 z-0">
        <Spline scene="https://prod.spline.design/T3GoyzMnssiYP5xp/scene.splinecode" />
      </div>

      {/* ── Vignette — darkens edges, keeps center bright ──── */}
      <div
        className="absolute inset-0 z-10 pointer-events-none"
        style={{
          background: [
            'radial-gradient(ellipse 120% 40% at 50% 0%,   rgba(3,7,18,0.82) 0%, transparent 100%)',
            'radial-gradient(ellipse 120% 30% at 50% 100%, rgba(3,7,18,0.75) 0%, transparent 100%)',
            'radial-gradient(ellipse 30% 100% at 0%   50%, rgba(3,7,18,0.65) 0%, transparent 100%)',
            'radial-gradient(ellipse 30% 100% at 100% 50%, rgba(3,7,18,0.65) 0%, transparent 100%)',
          ].join(', '),
        }}
      />

      {/* ── Nav ───────────────────────────────────────────── */}
      <motion.nav
        className="absolute top-0 inset-x-0 z-30 flex items-center justify-between px-8 py-7 pointer-events-auto"
        variants={{ hidden: { opacity: 0, y: -10 }, show: { opacity: 1, y: 0, transition: { duration: 0.7, ease } } }}
        initial="hidden"
        animate="show"
      >
        <span className="text-[11px] tracking-[0.28em] uppercase font-semibold text-white/80">
          Satyam
        </span>
        <div className="flex items-center gap-8">
          {(['Solutions', 'Research', 'About', 'Contact'] as const).map((label) => (
            <a
              key={label}
              href={`#${label.toLowerCase()}`}
              className="text-[11px] tracking-[0.2em] uppercase text-white/35
                         hover:text-white/70 transition-colors duration-300"
            >
              {label}
            </a>
          ))}
        </div>
      </motion.nav>

      {/* ── TOP-LEFT corner ───────────────────────────────── */}
      <motion.div
        className="absolute top-[18vh] left-[4vw] z-20 pointer-events-none max-w-[220px]"
        variants={stagger(0.6)}
        initial="hidden"
        animate="show"
      >
        <motion.p variants={fadeUp} className="text-[9px] tracking-[0.3em] uppercase text-teal-400/60 mb-2">
          Genomic Analysis
        </motion.p>
        <motion.p variants={fadeUp} className="text-white/70 text-sm font-light leading-relaxed">
          Full-genome sequencing interpreted in{' '}
          <span className="text-teal-300 font-medium">under 90 seconds</span>
        </motion.p>
        <motion.div variants={fadeUp} className="mt-3 flex items-center gap-2">
          <span className="w-8 h-px bg-teal-400/40" />
          <span className="text-[9px] tracking-widest text-white/25 uppercase">99.4% specificity</span>
        </motion.div>
      </motion.div>

      {/* ── TOP-RIGHT corner ──────────────────────────────── */}
      <motion.div
        className="absolute top-[18vh] right-[4vw] z-20 pointer-events-none max-w-[220px] text-right"
        variants={stagger(0.75)}
        initial="hidden"
        animate="show"
      >
        <motion.p variants={fadeUp} className="text-[9px] tracking-[0.3em] uppercase text-cyan-400/60 mb-2">
          Real-Time AI
        </motion.p>
        <motion.p variants={fadeUp} className="text-white/70 text-sm font-light leading-relaxed">
          Multi-modal diagnostics fusing imaging,{' '}
          <span className="text-cyan-300 font-medium">labs & history</span>
        </motion.p>
        <motion.div variants={fadeUp} className="mt-3 flex items-center justify-end gap-2">
          <span className="text-[9px] tracking-widest text-white/25 uppercase">0.3 s inference</span>
          <span className="w-8 h-px bg-cyan-400/40" />
        </motion.div>
      </motion.div>

      {/* ── BOTTOM-LEFT corner ────────────────────────────── */}
      <motion.div
        className="absolute bottom-[14vh] left-[4vw] z-20 pointer-events-none max-w-[220px]"
        variants={stagger(0.9)}
        initial="hidden"
        animate="show"
      >
        <motion.p variants={fadeUp} className="text-[9px] tracking-[0.3em] uppercase text-blue-400/60 mb-2">
          Precision Medicine
        </motion.p>
        <motion.p variants={fadeUp} className="text-white/70 text-sm font-light leading-relaxed">
          Treatment pathways built from each patient&apos;s{' '}
          <span className="text-blue-300 font-medium">molecular profile</span>
        </motion.p>
        <motion.div variants={fadeUp} className="mt-3 flex items-center gap-2">
          <span className="w-8 h-px bg-blue-400/40" />
          <span className="text-[9px] tracking-widest text-white/25 uppercase">3 000+ conditions</span>
        </motion.div>
      </motion.div>

      {/* ── BOTTOM-RIGHT corner ───────────────────────────── */}
      <motion.div
        className="absolute bottom-[14vh] right-[4vw] z-20 pointer-events-none max-w-[220px] text-right"
        variants={stagger(0.9)}
        initial="hidden"
        animate="show"
      >
        <motion.p variants={fadeUp} className="text-[9px] tracking-[0.3em] uppercase text-teal-400/60 mb-2">
          Continuous Care
        </motion.p>
        <motion.p variants={fadeUp} className="text-white/70 text-sm font-light leading-relaxed">
          24/7 monitoring with{' '}
          <span className="text-teal-300 font-medium">early-warning escalation</span>{' '}
          at every touchpoint
        </motion.p>
        <motion.div variants={fadeUp} className="mt-3 flex items-center justify-end gap-2">
          <span className="text-[9px] tracking-widest text-white/25 uppercase">200+ organisations</span>
          <span className="w-8 h-px bg-teal-400/40" />
        </motion.div>
      </motion.div>

      {/* ── Centre title ──────────────────────────────────── */}
      <motion.div
        className="absolute inset-x-0 top-[28vh] z-20 text-center pointer-events-none px-4"
        variants={stagger(0.45)}
        initial="hidden"
        animate="show"
      >
        <motion.div variants={fadeUp} className="flex justify-center mb-4">
          <Eyebrow text="Next-Gen Healthcare AI" />
        </motion.div>
        <motion.h1
          variants={fadeUp}
          className="font-bold leading-[1.08] tracking-tight"
          style={{ fontSize: 'clamp(2.4rem, 6vw, 5rem)' }}
        >
          <span className="text-white">Decode the Language</span>
          <br />
          <span className="bg-gradient-to-r from-teal-400 via-cyan-300 to-blue-400 bg-clip-text text-transparent">
            of Life Itself
          </span>
        </motion.h1>
      </motion.div>

      {/* ── Bottom-centre CTA ─────────────────────────────── */}
      <motion.div
        className="absolute bottom-[5vh] inset-x-0 z-20 flex flex-col items-center gap-5"
        variants={stagger(1.1)}
        initial="hidden"
        animate="show"
      >
        <motion.div variants={fadeUp} className="pointer-events-auto">
          <Link
            href="/explore"
            className="inline-flex min-w-[280px] justify-center px-14 py-3 rounded-full text-white text-sm font-semibold
                       bg-gradient-to-r from-teal-500 via-cyan-400 to-teal-500 border border-cyan-200/60
                       tracking-[0.08em] shadow-lg shadow-teal-900/50 hero-cta-highlight"
          >
            Explore Platform
          </Link>
        </motion.div>
        <motion.div variants={fadeUp} className="flex flex-col items-center gap-2 opacity-35 pointer-events-none">
          <span className="text-[9px] tracking-[0.3em] uppercase text-white/50">Scroll</span>
          <div className="w-px h-8 bg-gradient-to-b from-white/40 to-transparent" />
        </motion.div>
      </motion.div>

    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// Section 2 — Genomic Intelligence
// ─────────────────────────────────────────────────────────────

export function GenomicsSection() {
  return (
    <div id="solutions" className="relative h-screen flex items-center pointer-events-none select-none">
      <div
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(ellipse 52% 100% at 0%   50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 42% 100% at 100% 50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 0%,   rgba(3,7,18,0.65) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 100%, rgba(3,7,18,0.65) 0%, transparent 100%)',
          ].join(', '),
        }}
      />
      <div className="relative z-10 max-w-lg ml-[8vw] px-6">
        <SectionReveal>
          <Eyebrow text="Genomic Intelligence" />
          <motion.h2 variants={fadeUp} className="text-4xl md:text-5xl font-bold leading-tight text-white mb-5">
            Read the DNA.
            <br />
            <span className="text-teal-400">Rewrite the outcome.</span>
          </motion.h2>
          <motion.p variants={fadeUp} className="text-white/45 text-base leading-relaxed mb-8">
            Our transformer models analyse full-genome sequences in under 90 seconds,
            identifying disease markers with 99.4 % specificity across 3 000+ conditions.
          </motion.p>
          <motion.ul variants={stagger(0)} className="space-y-3 text-sm">
            {[
              'Whole-genome sequencing interpretation',
              'Polygenic risk score modelling',
              'Pharmacogenomic drug compatibility',
              'Hereditary variant classification',
            ].map((item) => (
              <motion.li
                key={item}
                variants={fadeUp}
                className="flex items-center gap-3 text-white/55"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 shrink-0" />
                {item}
              </motion.li>
            ))}
          </motion.ul>
        </SectionReveal>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// Section 3 — Real-Time Diagnostics
// ─────────────────────────────────────────────────────────────

export function DiagnosticsSection() {
  return (
    <div id="research" className="relative h-screen flex items-center pointer-events-none select-none">

      {/* ── Humanoid rises from DNA centre after particles converge ─ */}
      <motion.div
        className="absolute inset-0 z-0 pointer-events-none"
        initial={{ opacity: 0, y: '18%', clipPath: 'circle(0% at 50% 55%)' }}
        whileInView={{ opacity: 1, y: '0%', clipPath: 'circle(110% at 50% 55%)' }}
        transition={{ delay: 1.1, duration: 1.8, ease: [0.16, 1, 0.3, 1] }}
        viewport={{ once: false, amount: 0.45 }}
      >
        <SplineHumanoidScene />
      </motion.div>

      {/* ── DNA → Particle Blocks → Humanoid transform ────── */}
      <DNAParticleBlockTransition />

      {/* ── Consistent edge vignette ────────────────────── */}
      <div
        className="absolute inset-0 pointer-events-none z-[8]"
        style={{
          background: [
            'radial-gradient(ellipse 42% 100% at 0%   50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 42% 100% at 100% 50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 0%,   rgba(3,7,18,0.65) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 100%, rgba(3,7,18,0.65) 0%, transparent 100%)',
          ].join(', '),
        }}
      />

      <div className="relative z-10 w-full flex items-center px-[5vw]">
        {/* ── Left column ────────────────────────────────── */}
        <SectionReveal className="w-[26vw] min-w-[200px] max-w-[320px]">
          <Eyebrow text="Real-Time Diagnostics" />
          <motion.h2
            variants={fadeUp}
            className="text-3xl md:text-4xl font-bold leading-tight text-white mb-5"
          >
            See what
            <br />
            <span className="text-cyan-400">others miss.</span>
          </motion.h2>
          <motion.p variants={fadeUp} className="text-white/45 text-sm leading-relaxed">
            Multi-modal AI fuses imaging, lab results, and patient history
            to surface critical insights at the point of care — before
            symptoms escalate.
          </motion.p>
        </SectionReveal>

        {/* ── Centre gap — humanoid rotates here ────────── */}
        <div className="flex-1" />

        {/* ── Right column ───────────────────────────────── */}
        <SectionReveal className="w-[26vw] min-w-[200px] max-w-[320px] flex flex-col items-end">
          <motion.div
            variants={fadeUp}
            className="grid grid-cols-2 gap-3 text-left w-full pointer-events-auto mb-6"
          >
            {[
              { stat: '0.3 s',  label: 'Inference time' },
              { stat: '98.7%',  label: 'Accuracy' },
              { stat: '120+',   label: 'Imaging modalities' },
              { stat: '24 / 7', label: 'Monitoring' },
            ].map(({ stat, label }) => (
              <div
                key={label}
                className="rounded-xl border border-white/8 p-3 backdrop-blur-sm bg-white/3"
              >
                <div className="text-xl font-bold text-cyan-300">{stat}</div>
                <div className="text-[10px] text-white/40 mt-1 tracking-wide">{label}</div>
              </div>
            ))}
          </motion.div>
          <motion.ul variants={stagger(0)} className="space-y-2 text-sm text-right w-full">
            {[
              'CT / MRI anomaly detection',
              'Lab-result trend analysis',
              'Early-warning escalation',
            ].map((item) => (
              <motion.li
                key={item}
                variants={fadeUp}
                className="flex items-center justify-end gap-3 text-white/50"
              >
                {item}
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
              </motion.li>
            ))}
          </motion.ul>
        </SectionReveal>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// Section 4 — Precision Patient Care
// ─────────────────────────────────────────────────────────────

export function PatientCareSection() {
  return (
    <div className="relative h-screen flex items-center pointer-events-none select-none pt-[8vh]">

      {/* ── Spline humanoid — full viewport background ────── */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        <SplineHumanoidScene />
      </div>

      {/* Consistent edge vignette */}
      <div
        className="absolute inset-0 pointer-events-none z-[8]"
        style={{
          background: [
            'radial-gradient(ellipse 42% 100% at 0%   50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 42% 100% at 100% 50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 0%,   rgba(3,7,18,0.65) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 100%, rgba(3,7,18,0.65) 0%, transparent 100%)',
          ].join(', '),
        }}
      />

      {/* ── Left column ─────────────────────────────────── */}
      <div className="relative z-10 w-full flex items-center px-[5vw]">
        <SectionReveal className="w-[26vw] min-w-[200px] max-w-[300px]">
          <Eyebrow text="Precision Care" />
          <motion.h2
            variants={fadeUp}
            className="font-bold leading-tight text-white mb-5"
            style={{ fontSize: 'clamp(1.6rem, 3.5vw, 3rem)' }}
          >
            Every patient is{' '}
            <span className="bg-gradient-to-r from-blue-400 to-teal-400 bg-clip-text text-transparent">
              unique.
            </span>
          </motion.h2>
          <motion.p variants={fadeUp} className="text-white/45 text-sm leading-relaxed">
            Personalised treatment pathways built from each patient&apos;s molecular
            profile, clinical history, and real-world outcomes data.
          </motion.p>
          <motion.ul variants={stagger(0)} className="mt-6 space-y-3 text-sm">
            {[
              'Whole-genome variant profiling',
              'Pharmacogenomic compatibility',
              'Continuous outcomes tracking',
            ].map((item) => (
              <motion.li
                key={item}
                variants={fadeUp}
                className="flex items-center gap-3 text-white/55"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                {item}
              </motion.li>
            ))}
          </motion.ul>
        </SectionReveal>

        {/* ── Centre gap — humanoid fills here ──────────── */}
        <div className="flex-1" />

        {/* ── Right column ────────────────────────────────── */}
        <SectionReveal className="w-[26vw] min-w-[200px] max-w-[300px] flex flex-col items-end">
          <motion.h2
            variants={fadeUp}
            className="font-bold leading-tight text-white mb-5 text-right"
            style={{ fontSize: 'clamp(1.6rem, 3.5vw, 3rem)' }}
          >
            Treat them{' '}
            <span className="bg-gradient-to-r from-teal-400 to-cyan-400 bg-clip-text text-transparent">
              that way.
            </span>
          </motion.h2>
          <motion.div
            variants={fadeUp}
            className="grid grid-cols-2 gap-3 text-left w-full mb-6"
          >
            {[
              { stat: '3 000+', label: 'Conditions' },
              { stat: '98.1%',  label: 'Adherence lift' },
              { stat: '40%',    label: 'Cost reduction' },
              { stat: '24 / 7', label: 'Monitoring' },
            ].map(({ stat, label }) => (
              <div
                key={label}
                className="rounded-xl border border-white/8 p-3 backdrop-blur-sm bg-white/3"
              >
                <div className="text-xl font-bold text-teal-300">{stat}</div>
                <div className="text-[10px] text-white/40 mt-1 tracking-wide">{label}</div>
              </div>
            ))}
          </motion.div>
          <motion.div variants={fadeUp} className="pointer-events-auto">
            <a
              href="#contact"
              className="px-7 py-3 rounded-full bg-gradient-to-r from-teal-500 to-cyan-500 text-white text-sm
                         font-medium hover:opacity-90 transition-opacity duration-300 tracking-wide"
            >
              Request a Demo
            </a>
          </motion.div>
        </SectionReveal>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// Section 5 — CTA / footer strip
// ─────────────────────────────────────────────────────────────

export function CTASection() {
  return (
    <div id="contact" className="relative h-screen flex flex-col items-center justify-center pointer-events-none select-none">
      <div
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(ellipse 42% 100% at 0%   50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 42% 100% at 100% 50%, rgba(3,7,18,0.72) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 0%,   rgba(3,7,18,0.65) 0%, transparent 100%)',
            'radial-gradient(ellipse 100% 28% at 50% 100%, rgba(3,7,18,0.65) 0%, transparent 100%)',
          ].join(', '),
        }}
      />
      <SectionReveal className="relative z-10 text-center px-6">
        <Eyebrow text="Get Started" />
        <motion.h2 variants={fadeUp} className="text-4xl md:text-6xl font-bold text-white mb-6 leading-tight">
          The future of medicine
          <br />
          <span className="text-teal-400">starts here.</span>
        </motion.h2>
        <motion.p variants={fadeUp} className="text-white/40 text-base max-w-md mx-auto mb-10">
          Join 200+ healthcare organisations using Satyam to accelerate diagnoses,
          reduce costs, and improve patient outcomes.
        </motion.p>
        <motion.div variants={fadeUp} className="flex justify-center gap-4 pointer-events-auto">
          <a
              href="mailto:hello@satyam.health"
            className="px-8 py-3.5 rounded-full bg-teal-500 text-white text-sm font-medium
                       hover:bg-teal-400 transition-colors duration-300 tracking-wide"
          >
            Contact Us
          </a>
          <a
            href="#"
            className="px-8 py-3.5 rounded-full border border-white/15 text-white/60 text-sm
                       hover:border-white/30 hover:text-white/80 transition-all duration-300 tracking-wide
                       backdrop-blur-sm"
          >
            View Docs
          </a>
        </motion.div>
      </SectionReveal>

      {/* Footer note */}
      <motion.p
        variants={fadeIn}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true }}
        className="absolute bottom-8 text-[10px] tracking-widest text-white/20 uppercase"
      >
        © 2026 Satyam · All rights reserved
      </motion.p>
    </div>
  )
}

