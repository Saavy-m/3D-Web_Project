'use client'

/**
 * LandingPage.tsx
 *
 * Base page entry:
 *  - Renders only the Hero section
 *  - Locks body scrolling while mounted
 */

import { useEffect } from 'react'
import {
  HeroSection,
} from './Hero'

export function LandingPage() {
  // Base page: keep hero-only and prevent page scrolling.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  return (
    <>
      {/* ── Hero-only content ─────────────────────────────────── */}
      <main className="relative z-10 h-screen overflow-hidden">
        <HeroSection />
      </main>


    </>
  )
}
