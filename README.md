# Satyam — 3D Healthcare AI Landing Page

A high-fidelity, interactive 3D web prototype for a next-generation healthcare AI platform. Built with Next.js 15, React Three Fiber, and Spline, it demonstrates how immersive 3D experiences can be seamlessly integrated into a production-grade web application.

---

## Overview

Satyam showcases an end-to-end scrollable landing page where each section is backed by a different 3D model, scroll-driven animations, and smooth cross-fade transitions — all without blocking the main thread or triggering layout reflows.

---

## Key Features

### Hero Section
- **Spline 3D scene** embedded full-viewport with real-time cursor light tracking
- Four-corner contextual stat cards (Genomic Analysis, Real-Time AI, Precision Medicine, Continuous Care) frame the model without obscuring it
- Staggered `framer-motion` entrance animations with custom easing
- Scroll-driven opacity fade-out so the Spline scene cleanly disappears as the user enters the next section
- CTAs anchored to the bottom-center; pointer events carefully routed so the 3D canvas remains fully interactive

### Genomics Section
- DNA double-helix model (`.gltf`) rendered via React Three Fiber
- Scroll-velocity–driven spin burst — the helix accelerates on each scroll tick and decays smoothly
- Mouse-parallax tilt via a dedicated `CameraRig`
- Appears on the right side with content on the left

### Diagnostics Section
- Full-width split panel: stat grid on the right, narrative copy on the left, skull model visible through the transparent centre
- Dark radial gradients applied only to the outer edges to maintain readability without covering the model

### Precision Care Section
- Inline R3F `<Canvas>` (independent of the background scene) renders the skull model
- Bounding-box normalisation ensures consistent size regardless of the source file's unit scale
- Layout: "Every patient is unique." above the skull canvas → "Treat them that way." + CTA below

### CTA / Footer
- Final conversion section with contact and docs links
- Consistent design language: teal/cyan/blue gradient palette, tracked uppercase labels, thin rule dividers

---

## Architecture

```
app/
  layout.tsx          Root layout (Inter font, global CSS)
  page.tsx            Entry point → <LandingPage />
  api/model/route.ts  Model API route

components/
  LandingPage.tsx     Orchestrates sticky canvas + scrollable sections
  SceneWrapper.tsx    Client boundary wrapping the R3F Canvas
  Scene.tsx           R3F scene — lighting, camera rig, DNA model, bloom post-processing
  Model.tsx           GLBSlot — GLTF loader with per-instance material cloning,
                      opacity ref (no React state), scroll-driven animation
  Hero.tsx            All five page sections + inline skull canvas + Spline hero

public/models/
  dna.gltf            DNA double-helix (Genomics section)
  hero_dna.gltf       Legacy hero helix (replaced by Spline)
  human_male_skull.gltf  Skull (Precision Care section)
```

### Scroll Architecture

Scroll progress (`0–1`) is stored in a `MutableRefObject` — never in React state. The R3F `useFrame` loop reads it every frame and drives `smoothstep` opacity curves for each model, producing zero-rerender, jank-free transitions.

### Opacity / Transition Design

| Model | Fade-in | Fade-out |
|-------|---------|----------|
| Spline hero | always visible | CSS opacity on scroll |
| DNA helix | scroll `0.22 → 0.30` | scroll `0.38 → 0.50` |

Material opacity is lerped at factor `0.18` per frame inside `useFrame` for a snappy but smooth feel.

### WebGL Safety

- `powerPreference: 'default'` — avoids discrete GPU thrashing on macOS / mobile
- `webglcontextlost` / `webglcontextrestored` listeners restore rendering after GPU preemption
- `reactStrictMode: false` — prevents double-mount from creating two simultaneous WebGL contexts (browser hard-limit ~8–16)
- Per-instance scene and material cloning prevents Strict Mode's double-mount from "stealing" shared Three.js objects

---

## Tech Stack

| Layer | Library | Version |
|-------|---------|---------|
| Framework | Next.js | 15 |
| 3D Runtime | Three.js | 0.169 |
| React 3D | @react-three/fiber | 9 |
| Helpers | @react-three/drei | 10 |
| Post-FX | @react-three/postprocessing | 3 |
| Interactive 3D | @splinetool/react-spline | 4 |
| Animation | framer-motion | 12 |
| Styling | Tailwind CSS | 3 |
| Language | TypeScript | 5 |

---

## Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Production build
npm run build && npm start
```

Open [http://localhost:3000](http://localhost:3000).

---

## Environment Notes

- No environment variables required — all models are served from `/public/models/`
- The Spline scene is loaded from Spline's CDN (`prod.spline.design`) — requires an internet connection at runtime
- `transpilePackages: ['@splinetool/react-spline', '@splinetool/runtime']` is set in `next.config.mjs` because Spline ships ESM-only subpath exports that webpack cannot handle without transpilation
