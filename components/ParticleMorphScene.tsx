'use client'

/**
 * ParticleMorphScene.tsx — cinematic GPU particle morph
 * DNA → volumetric dust cloud → human body
 *
 * 7-stage shader pipeline (no simple mix):
 *   0→0.10    DNA surface lock (shimmer)
 *   0.10→0.34 Surface breakup wave (noise threshold, per-particle delay)
 *   0.26→0.50 Cloud expansion + curl turbulence
 *   0.50→0.62 Full atmospheric floating cloud
 *   0.58→0.86 Target acquisition + reassembly convergence
 *   0.86→1.0  Final lock + residual float
 *
 * Key design decisions
 *  - Per-particle aDelay (distance-wave breakup) → not all particles move at once
 *  - aCloudTarget: multi-shell sphere distribution baked CPU-side → huge GPU cloud
 *  - Curl noise (FBM-based) for divergence-free atmospheric motion
 *  - Gaussian sprite texture → round glowing particles, not square dots
 *  - HDR tri-color fragment: white-gold core → champagne halo → rose edge
 *  - Dual layer: sharp core + large soft glow shell
 *  - AdditiveBlending + depthWrite=false + toneMapped=false
 *  - Stability-first defaults to avoid route startup stalls.
 */

import { useRef, useMemo, type MutableRefObject } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { useGLTF, Stars } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// ── Constants ────────────────────────────────────────────────

const DEFAULT_PARTICLE_COUNT = 9_000

const BG_COLOR = '#04060f'

// Muted rose-gold palette — warm, softer, but still readable on the dark bg.
const COLOR_CHAMPAGNE = new THREE.Color('#FFF2E9')
const COLOR_GOLD      = new THREE.Color('#E8B79E')
const COLOR_AMBER     = new THREE.Color('#C26F76')
const COLOR_ROSE      = new THREE.Color('#A95C74')

type LookPreset = 'restrained' | 'hero' | 'atmospheric'

const LOOKS: Record<LookPreset, {
  sizeA: [number, number]
  sizeB: [number, number]
  opacityA: number
  opacityB: number
  cloudSpread: number
  turbulence: number
  fogNear: number
  fogFar: number
  bloomIntensity: number
  vignetteDarkness: number
  starCount: number
  starFactor: number
}> = {
  restrained: {
    sizeA: [0.88, 1.45],
    sizeB: [0.88, 1.45],
    opacityA: 0.96,
    opacityB: 0.84,
    cloudSpread: 0.66,
    turbulence: 0.34,
    fogNear: 3.0,
    fogFar: 10.5,
    bloomIntensity: 0.18,
    vignetteDarkness: 0.34,
    starCount: 450,
    starFactor: 0.95,
  },
  hero: {
    sizeA: [0.9, 1.6],
    sizeB: [1.6, 2.8],
    opacityA: 1.0,
    opacityB: 1.0,
    cloudSpread: 0.80,
    turbulence: 0.85,
    fogNear: 2.5,
    fogFar: 9.0,
    bloomIntensity: 0.26,
    vignetteDarkness: 0.45,
    starCount: 700,
    starFactor: 1.3,
  },
  atmospheric: {
    sizeA: [1.0, 1.8],
    sizeB: [1.8, 3.2],
    opacityA: 1.0,
    opacityB: 1.0,
    cloudSpread: 0.50,
    turbulence: 0.55,
    fogNear: 2.0,
    fogFar: 8.0,
    bloomIntensity: 0.3,
    vignetteDarkness: 0.52,
    starCount: 900,
    starFactor: 1.6,
  },
}

// ── GLSL Vertex ──────────────────────────────────────────────

const VERT = /* glsl */`
precision highp float;

uniform float uProgress;
uniform float uTime;
uniform float uSizeMin;
uniform float uSizeMax;
uniform float uLayer;
uniform float uCloudSpread;
uniform float uTurbulence;

attribute vec3  aPositionTarget;
attribute vec3  aCloudTarget;
attribute vec3  aCloudTarget2;
attribute float aRandom;
attribute float aRandom2;
attribute float aDelay;
attribute float aCloudWeight;

varying float vCloudPhase;
varying float vBreakup;
varying float vReform;
varying float vRandom;
varying float vIntensity;
varying float vCloudWeight;

#define PI  3.14159265359
#define TAU 6.28318530718

// ── Noise helpers ─────────────────────────────────────────────

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float hash13(vec3 p) {
  return hash33(p).x;
}

// 3-octave FBM using hash (no texture lookup needed)
float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * (hash13(p) * 2.0 - 1.0);
    p = p * 2.03 + vec3(1.7, 9.2, 3.8);
    a *= 0.5;
  }
  return v;
}

// Divergence-free curl field
vec3 curlNoise(vec3 p) {
  const float e = 0.06;
  float n1, n2, a, b;

  n1 = fbm3(p + vec3(0.0, e,   0.0));
  n2 = fbm3(p - vec3(0.0, e,   0.0));
  a  = (n1 - n2) / (2.0 * e);

  n1 = fbm3(p + vec3(0.0, 0.0, e));
  n2 = fbm3(p - vec3(0.0, 0.0, e));
  b  = (n1 - n2) / (2.0 * e);
  float cx = a - b;

  n1 = fbm3(p + vec3(0.0, 0.0, e));
  n2 = fbm3(p - vec3(0.0, 0.0, e));
  a  = (n1 - n2) / (2.0 * e);
  n1 = fbm3(p + vec3(e,   0.0, 0.0));
  n2 = fbm3(p - vec3(e,   0.0, 0.0));
  b  = (n1 - n2) / (2.0 * e);
  float cy = a - b;

  n1 = fbm3(p + vec3(e,   0.0, 0.0));
  n2 = fbm3(p - vec3(e,   0.0, 0.0));
  a  = (n1 - n2) / (2.0 * e);
  n1 = fbm3(p + vec3(0.0, e,   0.0));
  n2 = fbm3(p - vec3(0.0, e,   0.0));
  b  = (n1 - n2) / (2.0 * e);
  float cz = a - b;

  return vec3(cx, cy, cz);
}

void main() {
  // Per-particle delay for gentle wave timing, but one continuous transition curve.
  float p = clamp(uProgress - aDelay * 0.55, 0.0, 1.0);
  // ── Timing redesign: each phase has breathing room ────────
  // DNA holds → disperses (0.08–0.32) → dust hangs →
  // cloud assembles (0.30–0.54) → pure cloud (0.54–0.64) →
  // cloud exits (0.64–0.86) → human solidifies FROM cloud (0.72–0.96)
  float tBreakup  = smoothstep(0.00, 0.18, p);
  float tCloudIn  = smoothstep(0.06, 0.22, p);
  float tCloudOut = smoothstep(0.40, 0.76, p);
  float tCloud    = tCloudIn * (1.0 - tCloudOut);
  float tReform   = smoothstep(0.30, 0.84, p);

  vCloudPhase = tCloud;
  vBreakup    = tBreakup;
  vReform     = tReform;
  vRandom     = aRandom;
  vCloudWeight = aCloudWeight;

  // ── Curl turbulence — strong, time-animated ──────────────
  float ct = uTime * 0.12 + aRandom * 3.7;
  vec3  cseed = vec3(
    sin(ct) * 0.6 + aRandom2 * 1.0,
    cos(ct * 0.73) * 0.8,
    sin(ct * 1.31 + aRandom2 * 2.0) * 0.5
  );
  vec3 curl = curlNoise(aCloudTarget * 0.45 + cseed) * uTurbulence;

  // Vortex orbit: kept compact so cloud stays centred
  float va = aRandom * TAU + uTime * (0.22 + aRandom * 0.35) * (1.0 + tCloud * 0.6);
  float vr = (0.18 + aRandom * 0.42) * uCloudSpread * (0.15 + tCloud * 0.30);
  vec3 vortex = vec3(cos(va), sin(uTime * 0.14 + aRandom * PI) * 0.5, sin(va)) * vr;

  // Slow global drift
  vec3 drift = vec3(
    sin(uTime * 0.35 + aRandom * TAU) * 0.08,
    cos(uTime * 0.25 + aRandom * 4.18) * 0.10,
    sin(uTime * 0.45 + aRandom * 5.23) * 0.07
  ) * uTurbulence;

  // Keep the breakup reading as one organism by biasing toward a single body-like field.
  vec3 cloudTarget = mix(aCloudTarget, aCloudTarget2, smoothstep(0.08, 0.28, p));
  float humanLock = smoothstep(0.24, 0.48, p);
  float holdout = 1.0 - smoothstep(0.18, 0.92, aRandom);

  // ── Single mid-transition cloud detour ─
  vec3 cloudPos = cloudTarget * uCloudSpread
                + curl  * (0.18 + uLayer * 0.06 + tCloud * 0.14)
                + vortex * (0.22 + tCloud * 0.18)
                + drift * (0.08 + tCloud * 0.08);

  // One transition only: DNA -> humanoid, with mid-way atmospheric detour.
  vec3 baseMorph = mix(position, cloudPos, tBreakup);
  vec3 reformTarget = mix(cloudPos, aPositionTarget, humanLock * (0.78 + 0.22 * smoothstep(0.10, 0.90, aRandom)));
  reformTarget += (curl + drift) * holdout * (0.10 + tReform * 0.10);
  vec3 pos = mix(baseMorph, reformTarget, tReform);

  // Keep the early DNA/cloud phases readable, but soften the human phase so it does not blow out.
  vIntensity = 0.58 + tCloud * 0.82 + tReform * 0.36 + humanLock * 0.12 + (1.0 - tReform) * 0.12 * aRandom;

  // ── Point size ────────────────────────────────────────────
  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  // Particles swell during cloud phase (volumetric appearance)
  float dnaLift = 1.0 - tBreakup;
  float sizeMult = 0.24 + tCloud * 0.17 + tReform * 0.03 + humanLock * 0.02 + uLayer * 0.05 + dnaLift * 0.12;
  float sz = mix(uSizeMin, uSizeMax, aRandom) * sizeMult;
  gl_PointSize = max(1.0, sz * (95.0 / -mvPos.z));
}
`

// ── GLSL Fragment ────────────────────────────────────────────

const FRAG = /* glsl */`
precision highp float;

uniform vec3  uColorCore;
uniform vec3  uColorMid;
uniform vec3  uColorEdge;
uniform float uOpacity;

varying float vCloudPhase;
varying float vBreakup;
varying float vReform;
varying float vRandom;
varying float vIntensity;
varying float vCloudWeight;

void main() {
  vec2  uv   = gl_PointCoord * 2.0 - 1.0;
  float dist = length(uv);

  // Gaussian falloff — glowing round sprite
  float g = exp(-dist * dist * 2.8);
  if (g < 0.003) discard;

  // Tri-color: hot white-gold core → warm gold halo → rose edge
  float t1 = smoothstep(0.0, 0.38, dist);
  float t2 = smoothstep(0.32, 0.88, dist);
  vec3 color = mix(uColorCore, uColorMid, t1);
  color      = mix(color,      uColorEdge, t2);

  // Lift the DNA/cloud phases a little, then taper the human phase so it stays soft.
  float dnaLift = 1.0 - vBreakup;
  float phaseGain = clamp(1.08 + vBreakup * 0.34 + vCloudPhase * 0.28 - vReform * 0.18, 0.78, 1.40);
  color *= phaseGain * (0.78 + vIntensity * 0.14);
  color = mix(color, vec3(0.99, 0.84, 0.84), 0.03 + vCloudPhase * 0.03 - vReform * 0.01);
  color += vec3(0.20, 0.12, 0.10) * dnaLift * (0.65 + vRandom * 0.25);

  float cloudMask = mix(0.34, 1.0, vCloudWeight);
  float alphaBoost = clamp(0.78 + vBreakup * 0.28 + vCloudPhase * 0.18 - vReform * 0.10, 0.34, 1.0);
  alphaBoost += dnaLift * 0.28;
  alphaBoost *= mix(1.0, cloudMask, vCloudPhase);
  float alpha = g * uOpacity * alphaBoost;
  gl_FragColor = vec4(color * alpha, alpha);
}
`

// ── Geometry helpers ─────────────────────────────────────────

function sampleSceneSurface(scene: THREE.Group, count: number): Float32Array {
  scene.updateMatrixWorld(true)
  const slims: THREE.BufferGeometry[] = []

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const src = mesh.geometry as THREE.BufferGeometry
    if (!src.getAttribute('position')) return

    const baked = src.clone()
    baked.applyMatrix4(mesh.matrixWorld)
    const slim = new THREE.BufferGeometry()
    slim.setAttribute('position', baked.getAttribute('position').clone())
    if (baked.index) slim.setIndex(baked.index.clone())
    slims.push(slim)
  })

  if (slims.length === 0) return new Float32Array(count * 3)

  const merged  = mergeGeometries(slims, false) ?? slims[0]
  const dummy   = new THREE.Mesh(merged, new THREE.MeshBasicMaterial())
  const sampler = new MeshSurfaceSampler(dummy).build()

  const out = new Float32Array(count * 3)
  const tmp = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    sampler.sample(tmp)
    out[i * 3]     = tmp.x
    out[i * 3 + 1] = tmp.y
    out[i * 3 + 2] = tmp.z
  }

  merged.dispose()
  slims.forEach((g) => g.dispose())
  return out
}

function normaliseCloud(arr: Float32Array): Float32Array {
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minZ = Infinity, maxZ = -Infinity

  for (let i = 0; i < arr.length; i += 3) {
    if (arr[i]   < minX) minX = arr[i];   if (arr[i]   > maxX) maxX = arr[i]
    if (arr[i+1] < minY) minY = arr[i+1]; if (arr[i+1] > maxY) maxY = arr[i+1]
    if (arr[i+2] < minZ) minZ = arr[i+2]; if (arr[i+2] > maxZ) maxZ = arr[i+2]
  }

  const cx   = (minX + maxX) * 0.5
  const cy   = (minY + maxY) * 0.5
  const cz   = (minZ + maxZ) * 0.5
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ) * 0.5 || 1

  const out = new Float32Array(arr.length)
  for (let i = 0; i < arr.length; i += 3) {
    out[i]   = (arr[i]   - cx) / span
    out[i+1] = (arr[i+1] - cy) / span
    out[i+2] = (arr[i+2] - cz) / span
  }
  return out
}

/**
 * Multi-shell sphere distribution for volumetric cloud targets.
 * 15 % inner core, 65 % mid volume (DENSE), 20 % outer wisps
 * Heavily weighted toward mid-volume for dense cloud phase appearance.
 * Oblate (Y-squished) for natural floating mass.
 */
function generateCloudTargets(count: number, spread: number): Float32Array {
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const shell = Math.random()
    let r: number
    if (shell < 0.15) {
      // Sparse inner core
      r = (0.01 + Math.random() * 0.15) * spread
    } else if (shell < 0.80) {
      // Dense mid volume (65% of all particles)
      r = (0.15 + Math.random() * 0.52) * spread
    } else {
      // Outer wispy edges
      r = (0.60 + Math.random() * 0.65) * spread
    }
    const theta = Math.random() * Math.PI * 2
    const phi   = Math.acos(2 * Math.random() - 1)
    out[i * 3]     = r * Math.sin(phi) * Math.cos(theta)
    out[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.58  // Oblate squish
    out[i * 3 + 2] = r * Math.cos(phi)
  }
  return out
}

function generateDenseCloudTargets(count: number, spread: number): Float32Array {
  const out = new Float32Array(count * 3)

  for (let i = 0; i < count; i++) {
    const lane = Math.random()
    const angle = Math.random() * Math.PI * 2
    const ovalX = 1.18
    const ovalY = 0.72
    const ovalZ = 0.94

    let x: number
    let y: number
    let z: number

    if (lane < 0.68) {
      // Thin ring / oval body with more empty space through the middle.
      const ring = (0.18 + Math.pow(Math.random(), 0.72) * 0.18) * spread
      x = Math.cos(angle) * ring * ovalX
      y = (Math.random() - 0.5) * 0.16 * spread
      z = Math.sin(angle) * ring * ovalZ

      // Slight ripples so the oval feels alive instead of geometric.
      x += Math.cos(angle * 3.0) * 0.022 * spread
      y += Math.sin(angle * 2.0) * 0.028 * spread
      z += Math.sin(angle * 4.0) * 0.020 * spread
    } else if (lane < 0.88) {
      // Outer streamers coming off the ring.
      const streamer = (0.34 + Math.pow(Math.random(), 0.55) * 0.28) * spread
      x = Math.cos(angle) * streamer * 1.16
      y = (Math.random() - 0.5) * 0.24 * spread
      z = Math.sin(angle) * streamer * 0.98
    } else {
      // A sparse inner core, kept small so the cloud reads lighter overall.
      const core = (0.04 + Math.random() * 0.10) * spread
      x = Math.cos(angle) * core
      y = (Math.random() - 0.5) * 0.12 * spread
      z = Math.sin(angle) * core
    }

    out[i * 3] = x
    out[i * 3 + 1] = y
    out[i * 3 + 2] = z
  }

  return out
}

function generateCircleRingTargets(count: number, spread: number): Float32Array {
  const out = new Float32Array(count * 3)

  for (let i = 0; i < count; i++) {
    const lane = Math.random()
    const angle = Math.random() * Math.PI * 2
    const ringRadius = (0.18 + Math.pow(Math.random(), 0.72) * 0.15) * spread
    const ringThickness = (0.012 + Math.random() * 0.04) * spread

    let x = Math.cos(angle) * ringRadius
    let y = Math.sin(angle) * ringRadius
    let z = (Math.random() - 0.5) * 0.08 * spread

    if (lane < 0.18) {
      const core = (0.03 + Math.random() * 0.08) * spread
      x = (Math.random() - 0.5) * core
      y = (Math.random() - 0.5) * core
      z = (Math.random() - 0.5) * core * 0.45
    } else if (lane < 0.70) {
      x += (Math.random() - 0.5) * ringThickness
      y += (Math.random() - 0.5) * ringThickness
      z += (Math.random() - 0.5) * ringThickness
    } else {
      const outward = 1.08 + Math.random() * 0.42
      x *= outward
      y *= outward
      z += (Math.random() - 0.5) * 0.18 * spread
      x += Math.cos(angle) * (0.10 + Math.random() * 0.12) * spread
      y += Math.sin(angle) * (0.10 + Math.random() * 0.12) * spread
    }

    out[i * 3] = x
    out[i * 3 + 1] = y
    out[i * 3 + 2] = z
  }

  return out
}

function generateHumanCloudTargets(bodyPositions: Float32Array, spread: number): Float32Array {
  const out = new Float32Array(bodyPositions.length)

  for (let i = 0; i < bodyPositions.length; i += 3) {
    const sourceX = bodyPositions[i]
    const sourceY = bodyPositions[i + 1]
    const sourceZ = bodyPositions[i + 2]

    // Rotate the sampled body upright before shaping the silhouette.
    const x0 = sourceY
    const y0 = -sourceX
    const z0 = sourceZ

    const isUpperBody = y0 > -0.08
    const isHead = y0 > 0.66
    const isShoulderBand = y0 > 0.18 && y0 <= 0.66
    const isTorso = y0 > -0.22 && y0 <= 0.18
    const isHips = y0 > -0.48 && y0 <= -0.22

    const waistPinch = Math.max(0, 1 - Math.abs(y0 - 0.02) / 0.18)
    const splitLift = isUpperBody ? 0.07 : -0.06

    let x = x0
    let y = y0
    let z = z0

    if (isHead) {
      y += 0.10 * spread
      x *= 0.62
      z *= 0.72
    } else if (isShoulderBand) {
      x *= 1.35
      y += 0.02 * spread
      z *= 0.88
    } else if (isTorso) {
      x *= 0.72 + waistPinch * 0.18
      y += splitLift * spread * 0.35
      z *= 0.82
    } else if (isHips) {
      x *= 0.58
      y += splitLift * spread * 0.25
      z *= 0.76
    } else {
      const legSide = sourceX < 0 ? -1 : 1
      x = x * 0.38 + legSide * 0.14 * spread
      y -= 0.06 * spread
      z *= 0.72
    }

    if (isUpperBody) {
      y += 0.05 * spread * (0.5 + waistPinch * 0.5)
    } else {
      y -= 0.06 * spread * (0.4 + waistPinch * 0.6)
    }

    // Keep a slice of the human target loose so the final form still sheds and circulates dust.
    if (Math.random() < 0.22) {
      const haloScale = 1.10 + Math.random() * 0.26
      x *= haloScale
      y *= haloScale
      z *= haloScale
      x += (Math.random() - 0.5) * 0.24 * spread
      y += (Math.random() - 0.5) * 0.16 * spread
      z += (Math.random() - 0.5) * 0.24 * spread
    }

    out[i] = x * spread + (Math.random() - 0.5) * 0.025 * spread
    out[i + 1] = y * spread + (Math.random() - 0.5) * 0.02 * spread
    out[i + 2] = z * spread + (Math.random() - 0.5) * 0.025 * spread
  }

  return out
}

function generateOrganismCloudTargets(count: number, spread: number): Float32Array {
  const out = new Float32Array(count * 3)

  for (let i = 0; i < count; i++) {
    const zone = Math.random()
    const wobbleX = (Math.random() - 0.5) * 0.05 * spread
    const wobbleY = (Math.random() - 0.5) * 0.03 * spread
    const wobbleZ = (Math.random() - 0.5) * 0.05 * spread

    let x = 0
    let y = 0
    let z = 0

    if (zone < 0.16) {
      // Head
      y = 0.78 + Math.random() * 0.24
      x = (Math.random() - 0.5) * (0.14 + Math.random() * 0.10) * spread
      z = (Math.random() - 0.5) * (0.10 + Math.random() * 0.08) * spread
    } else if (zone < 0.42) {
      // Shoulders and arms
      y = 0.20 + Math.random() * 0.36
      const side = Math.random() < 0.5 ? -1 : 1
      const armReach = 0.28 + Math.pow(Math.random(), 0.55) * 0.34
      x = side * armReach * spread
      z = (Math.random() - 0.5) * 0.18 * spread
    } else if (zone < 0.72) {
      // Torso
      y = -0.10 + Math.random() * 0.42
      const torsoRadius = 0.16 + Math.pow(Math.random(), 0.65) * 0.20
      x = (Math.random() - 0.5) * torsoRadius * 2.0 * spread
      z = (Math.random() - 0.5) * torsoRadius * 1.4 * spread
    } else if (zone < 0.88) {
      // Hips and upper legs
      y = -0.42 + Math.random() * 0.24
      const side = Math.random() < 0.5 ? -1 : 1
      const legSpread = 0.14 + Math.pow(Math.random(), 0.7) * 0.16
      x = side * legSpread * spread
      z = (Math.random() - 0.5) * 0.12 * spread
    } else {
      // Lower legs and feet
      y = -0.88 + Math.random() * 0.44
      const side = Math.random() < 0.5 ? -1 : 1
      const lowerReach = 0.11 + Math.pow(Math.random(), 0.8) * 0.12
      x = side * lowerReach * spread
      z = (Math.random() - 0.5) * 0.10 * spread
    }

    out[i * 3] = x + wobbleX
    out[i * 3 + 1] = y + wobbleY
    out[i * 3 + 2] = z + wobbleZ
  }

  return out
}

/** Radial gradient sprite: white-gold core → transparent edge */
function createGaussianSprite(size = 16): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width  = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const g = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2)
  g.addColorStop(0.00, 'rgba(255,244,236,1.0)')
  g.addColorStop(0.08, 'rgba(242,194,168,0.52)')
  g.addColorStop(0.22, 'rgba(208,141,116,0.18)')
  g.addColorStop(0.48, 'rgba(183,110,121,0.04)')
  g.addColorStop(1.00, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace  = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

// ── AutoProgress — cinematic 14 s loop ───────────────────────

function AutoProgress({
  progressRef,
  enabled,
}: {
  progressRef: MutableRefObject<number>
  enabled: boolean
}) {
  useFrame(({ clock }) => {
    if (!enabled) return
    // 6 s rise → 2 s hold → 6 s fall → 2 s hold  (16 s total)
    // Longer rise/fall gives each transition phase more breathing room
    const PERIOD = 16.0
    const t      = (clock.elapsedTime % PERIOD) / PERIOD

    let p: number
    if (t < 0.375) {
      p = THREE.MathUtils.smoothstep(t / 0.375, 0, 1)
    } else if (t < 0.500) {
      p = 1
    } else if (t < 0.875) {
      p = 1 - THREE.MathUtils.smoothstep((t - 0.500) / 0.375, 0, 1)
    } else {
      p = 0
    }
    progressRef.current = p
  })
  return null
}

// ── CameraRig — slow cinematic drift ─────────────────────────

function CameraRig() {
  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, Math.sin(t * 0.05) * 0.40, 0.010)
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, Math.cos(t * 0.035) * 0.22 + 0.06, 0.010)
    camera.lookAt(0, 0, 0)
  })
  return null
}

// ── ParticleMorph — core R3F component ───────────────────────

function ParticleMorph({
  progressRef,
  look,
  lowPower,
}: {
  progressRef: MutableRefObject<number>
  look: LookPreset
  lowPower: boolean
}) {
  const { scene: dnaScene  } = useGLTF('/models/dna.gltf')
  const { scene: bodyScene } = useGLTF('/models/scene.gltf')
  const cfg = LOOKS[look]

  const spriteTex = useMemo(() => createGaussianSprite(lowPower ? 32 : 64), [lowPower])

  const geometry = useMemo<THREE.BufferGeometry>(() => {
    const particleCount = DEFAULT_PARTICLE_COUNT
    const posA_raw = normaliseCloud(sampleSceneSurface(dnaScene as THREE.Group, particleCount))

    // The DNA helix "up" axis in scene space is the GLTF node-0 matrix column-2:
    // (-0.42895, 0.63343, 0.64403).  Rotate posA so that axis aligns with world +Y.
    const helixUp = new THREE.Vector3(-0.42895153164863586, 0.6334280967712401, 0.6440259218215943)
    const worldUp = new THREE.Vector3(0, 1, 0)
    const dnaQuat = new THREE.Quaternion().setFromUnitVectors(helixUp, worldUp)
    const dnaMat  = new THREE.Matrix4().makeRotationFromQuaternion(dnaQuat)
    const dme = dnaMat.elements  // column-major
    const posA = new Float32Array(posA_raw.length)
    for (let i = 0; i < posA_raw.length; i += 3) {
      const x = posA_raw[i], y = posA_raw[i + 1], z = posA_raw[i + 2]
      posA[i]     = dme[0] * x + dme[4] * y + dme[8]  * z
      posA[i + 1] = dme[1] * x + dme[5] * y + dme[9]  * z
      posA[i + 2] = dme[2] * x + dme[6] * y + dme[10] * z
    }

    const posB = normaliseCloud(sampleSceneSurface(bodyScene as THREE.Group, particleCount))
    const cloud = generateCircleRingTargets(particleCount, 0.42)
    const cloud2 = generateHumanCloudTargets(posB, 0.80)

    const rands  = new Float32Array(particleCount)
    const rands2 = new Float32Array(particleCount)
    const delays = new Float32Array(particleCount)
    const cloudWeights = new Float32Array(particleCount)

    for (let i = 0; i < particleCount; i++) {
      rands[i]  = Math.random()
      rands2[i] = Math.random()
      cloudWeights[i] = Math.random() < 0.38 ? 0.18 + Math.random() * 0.34 : 0.70 + Math.random() * 0.30
      const dx = posA[i*3], dy = posA[i*3+1], dz = posA[i*3+2]
      const dist = Math.sqrt(dx*dx + dy*dy + dz*dz)
      // Wave: particles further from center break later
      delays[i] = dist * 0.07 + Math.random() * 0.10
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',        new THREE.BufferAttribute(posA,   3))
    geo.setAttribute('aPositionTarget', new THREE.BufferAttribute(posB,   3))
    geo.setAttribute('aCloudTarget',    new THREE.BufferAttribute(cloud,  3))
    geo.setAttribute('aCloudTarget2',   new THREE.BufferAttribute(cloud2, 3))
    geo.setAttribute('aRandom',         new THREE.BufferAttribute(rands,  1))
    geo.setAttribute('aRandom2',        new THREE.BufferAttribute(rands2, 1))
    geo.setAttribute('aDelay',          new THREE.BufferAttribute(delays, 1))
    geo.setAttribute('aCloudWeight',    new THREE.BufferAttribute(cloudWeights, 1))
    return geo
  }, [dnaScene, bodyScene])

  const makeShader = (sizeMin: number, sizeMax: number, layer: number) =>
    new THREE.ShaderMaterial({
      vertexShader:   VERT,
      fragmentShader: FRAG,
      uniforms: {
        uProgress:    { value: 0.0 },
        uTime:        { value: 0.0 },
        uSizeMin:     { value: sizeMin },
        uSizeMax:     { value: sizeMax },
        uLayer:       { value: layer },
        uCloudSpread: { value: cfg.cloudSpread },
        uTurbulence:  { value: cfg.turbulence },
        uColorCore:   { value: COLOR_CHAMPAGNE.clone() },
        uColorMid:    { value: COLOR_GOLD.clone() },
        uColorEdge:   { value: COLOR_ROSE.clone() },
        uOpacity:     { value: layer === 0.0 ? cfg.opacityA : cfg.opacityB },
        uSprite:      { value: spriteTex },
      },
      transparent: true,
      depthWrite:  false,
      blending:    THREE.AdditiveBlending,
      toneMapped:  false,
      side:        THREE.DoubleSide,
      // Force rendering, don't cull
      
    })

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const materialA = useMemo(() => makeShader(cfg.sizeA[0], cfg.sizeA[1], 0.0), [cfg, spriteTex])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const materialB = useMemo(() => makeShader(cfg.sizeB[0], cfg.sizeB[1], 1.0), [cfg, spriteTex])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const p = progressRef.current

    const mats = [materialA, materialB]
    for (const mat of mats) {
      mat.uniforms.uTime.value     = t
      // Set progress directly, no slow lerp
      mat.uniforms.uProgress.value = p
      // Set opacity directly based on layer
      mat.uniforms.uOpacity.value = mat === materialA ? cfg.opacityA : cfg.opacityB
    }
  })

  return (
    <group rotation={[0, 0, 0]} scale={1.08}>
      <points geometry={geometry} material={materialA} />
      <points geometry={geometry} material={materialB} />
    </group>
  )
}

// ── Public API ────────────────────────────────────────────────

export interface ParticleMorphSceneProps {
  /**
   * Drive progress externally (0 = DNA, 1 = Human).
   * Omit for the built-in cinematic auto-loop.
   */
  progress?: number
  className?: string
  look?: LookPreset
  dprMax?: number
  lowPower?: boolean
}

export function ParticleMorphScene({
  progress,
  className,
  look = 'hero',
  dprMax = 1.2,
  lowPower = false,
}: ParticleMorphSceneProps) {
  const progressRef = useRef<number>(0)
  const autoMode    = progress === undefined
  const cfg = LOOKS[look]

  if (!autoMode) {
    progressRef.current = Math.max(0, Math.min(1, progress))
  }

  return (
    <div
      className={['relative w-full h-full overflow-hidden', className].filter(Boolean).join(' ')}
      style={{ background: BG_COLOR }}
    >
      <Canvas
        className="absolute inset-0 h-full w-full"
        camera={{ position: [0, 0, 5.8], fov: 30, near: 0.01, far: 120 }}
        dpr={[1, dprMax]}
        gl={{
          antialias:       false,
          alpha:           false,
          powerPreference: lowPower ? 'default' : 'high-performance',
          toneMapping:     THREE.NoToneMapping,
        }}
      >
        <color attach="background" args={[BG_COLOR]} />
        <fog attach="fog" args={[BG_COLOR, cfg.fogNear, cfg.fogFar]} />

        {!lowPower && (
          <Stars
            radius={55}
            depth={40}
            count={cfg.starCount}
            factor={cfg.starFactor}
            saturation={0}
            fade
            speed={0.05}
          />
        )}

        <ambientLight intensity={0.12} color={COLOR_GOLD} />
        <pointLight position={[2.5, 2.0, 2.0]} intensity={0.28} color={COLOR_CHAMPAGNE} />
        <pointLight position={[-2.0, -1.0, 1.5]} intensity={0.18} color={COLOR_AMBER} />

        <CameraRig />
        <AutoProgress progressRef={progressRef} enabled={autoMode} />
        <ParticleMorph
          progressRef={progressRef}
          look={look}
          lowPower={lowPower}
        />

        {!lowPower && (
          <EffectComposer>
            <Bloom
              intensity={cfg.bloomIntensity}
              luminanceThreshold={0.32}
              luminanceSmoothing={0.7}
              mipmapBlur
            />
            <Vignette eskil={false} offset={0.16} darkness={cfg.vignetteDarkness} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  )
}

ParticleMorphScene.preload = function preload() {
  useGLTF.preload('/models/dna.gltf')
  useGLTF.preload('/models/scene.gltf')
}
