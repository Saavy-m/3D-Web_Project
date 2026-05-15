'use client'

import dynamic from 'next/dynamic'

// SSR-disable: Three.js requires browser globals (WebGL, window, etc.)
const ParticleMorphScene = dynamic(
  () =>
    import('@/components/ParticleMorphScene').then((m) => m.ParticleMorphScene),
  { ssr: false },
)

export default function MorphClient() {
  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#050816]">
      {/* Full-bleed particle canvas */}
      <ParticleMorphScene
        className="absolute inset-0 w-full h-full"
        look="restrained"
        dprMax={0.9}
        lowPower
      />
    </main>
  )
}
