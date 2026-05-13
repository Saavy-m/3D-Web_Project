'use client'

/**
 * Model.tsx — GLBSlot
 *
 * Renders a single GLTF/GLB model (useGLTF works for both formats).
 *
 * Key design decisions that prevent ALL flash / disappearing:
 *
 * 1. Scene cloning (useMemo)
 *    useGLTF returns a CACHED scene object. Three.js only allows an
 *    object in ONE parent at a time. In React Strict Mode (dev), the
 *    component mounts → unmounts → remounts, and on the second mount
 *    both instances briefly coexist — the second mount "steals" the
 *    scene from the first, making it disappear. Cloning gives each
 *    mount its own independent scene object.
 *
 * 2. Material cloning + synchronous opacity init (useMemo)
 *    All materials are cloned so opacity changes are instance-local.
 *    Initial opacity is set to opacityRef.current SYNCHRONOUSLY during
 *    the memo — so the model is NEVER at the wrong opacity on any frame,
 *    including on Strict Mode remounts.
 *
 * 3. opacityRef (MutableRefObject<number>)
 *    Driven by the parent Scene's useFrame based on scroll position.
 *    No React state → no re-renders → no flash.
 *
 * 4. GLBSlotWithBoundary (exported)
 *    Each slot is wrapped in a React error boundary so one failing
 *    model cannot crash the rest of the canvas.
 */

import { Component, useMemo, useRef, type MutableRefObject } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

// ── Types ─────────────────────────────────────────────────────

type MouseVec = { x: number; y: number }

export interface GLBSlotProps {
  /** Public path, e.g. "/models/hero_dna.gltf" — works for .gltf and .glb */
  path: string
  mouse: MutableRefObject<MouseVec>
  /** 0–1 opacity target, lerped each frame. Driven by scroll in Scene. */
  opacityRef: MutableRefObject<number>
  position?: [number, number, number]
  scale?: number
  spinSpeed?: number
  tiltStrength?: number
  floatAmplitude?: number
  floatSpeed?: number
  /**
   * When provided, the model's uniform scale is lerped toward this value
   * every frame (overrides the static `scale` prop at runtime).
   * Use for scroll-driven zoom effects.
   */
  scaleRef?: MutableRefObject<number>
  /**
   * Extra Y-rotation (radians) added each frame on top of the base spinSpeed.
   * Set this to scroll-velocity × multiplier in Scene for scroll-driven spin.
   */
  scrollSpinRef?: MutableRefObject<number>
  /**
   * Static corrective rotation [x, y, z] in radians applied directly to the
   * model primitive — use to fine-tune orientation after normalizeScene.
   */
  rotation?: [number, number, number]
  /**
   * When true, resets the baked-in diagonal rotation on the Sketchfab_model
   * root node (the first child of the scene Group) so only the standard
   * Z→Y-up conversion from GLTF_SceneRootNode remains.
   */
  normalizeScene?: boolean
}

// ── Error Boundary ────────────────────────────────────────────

interface EBState { hasError: boolean }
class SlotErrorBoundary extends Component<
  { children: React.ReactNode },
  EBState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError(): EBState { return { hasError: true } }
  render() {
    // On error: render nothing (don't crash siblings / canvas)
    if (this.state.hasError) return null
    return this.props.children
  }
}

// ── GLBSlot (inner) ───────────────────────────────────────────

function GLBSlotInner({
  path,
  mouse,
  opacityRef,
  position = [0, 0, 0],
  scale = 1.5,
  spinSpeed = 0.35,
  tiltStrength = 0.25,
  floatAmplitude = 0.12,
  floatSpeed = 0.5,
  scaleRef,
  scrollSpinRef,
  rotation = [0, 0, 0],
  normalizeScene = false,
}: GLBSlotProps) {
  const { scene: rawScene } = useGLTF(path)

  // ── Clone scene so each mount owns independent objects ────────
  const scene = useMemo(() => {
    const cloned = rawScene.clone(true)
    if (normalizeScene) {
      // Two nodes carry baked matrices that must be cleared:
      //  • Sketchfab_model  — diagonal (-44.5°, -25.4°, 67.1°) from the exporter
      //  • GLTF_SceneRootNode — +90° X "Z-up → Y-up" conversion that tips the
      //    helix onto its side (horizontal) in Three.js Y-up world space.
      // GLTF matrix nodes have matrixAutoUpdate=false so rotation.set() is ignored;
      // we must write obj.matrix directly.
      const RESET_NODES = new Set(['Sketchfab_model', 'GLTF_SceneRootNode'])
      cloned.traverse((obj: THREE.Object3D) => {
        if (!RESET_NODES.has(obj.name)) return
        obj.matrix.identity()
        obj.position.set(0, 0, 0)
        obj.quaternion.set(0, 0, 0, 1)
        obj.scale.set(1, 1, 1)
        obj.matrixAutoUpdate = false
        obj.matrixWorldNeedsUpdate = true
      })

      // Centre the model on its TRUE vertex centroid (not bounding-box midpoint).
      // A helix that doesn't complete whole rotations has a non-zero vertex
      // average in X/Z even when the bounding box is symmetric, causing the
      // perceived screen position to orbit as the model spins. Centering on
      // the vertex average fixes this regardless of scroll direction.
      cloned.updateMatrixWorld(true)
      const centroid = new THREE.Vector3()
      let vtxCount = 0
      const _tmp = new THREE.Vector3()
      cloned.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh || !mesh.geometry) return
        mesh.updateWorldMatrix(true, false)
        const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
        if (!pos) return
        for (let i = 0; i < pos.count; i++) {
          _tmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
          centroid.add(_tmp)
          vtxCount++
        }
      })
      if (vtxCount > 0) {
        centroid.divideScalar(vtxCount)
        // Apply centroid offset directly to position, then recalculate matrices
        // to ensure consistent centering regardless of camera parallax or mouse position
        cloned.position.x = -centroid.x
        cloned.position.z = -centroid.z
        cloned.updateMatrixWorld(true)
        
        // Verify centroid is now at origin by recalculating
        const verifyCentroid = new THREE.Vector3()
        let verifyCount = 0
        cloned.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh || !mesh.geometry) return
          mesh.updateWorldMatrix(true, false)
          const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
          if (!pos) return
          for (let i = 0; i < pos.count; i++) {
            _tmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
            verifyCentroid.add(_tmp)
            verifyCount++
          }
        })
        if (verifyCount > 0) {
          verifyCentroid.divideScalar(verifyCount)
          // Fine-tune if needed (handle floating point precision)
          if (Math.abs(verifyCentroid.x) > 0.01 || Math.abs(verifyCentroid.z) > 0.01) {
            cloned.position.x -= verifyCentroid.x
            cloned.position.z -= verifyCentroid.z
          }
        }
      }
      cloned.updateMatrixWorld(true)
    }
    return cloned
  }, [rawScene, normalizeScene])

  // ── Clone materials + set initial opacity synchronously ───────
  //
  // Running this in useMemo (not useEffect / useFrame) means:
  //   • Happens synchronously during render, before the first paint
  //   • opacityRef.current is already correct (e.g. 0 for hidden slots)
  //   • No flash: the model NEVER briefly shows at the wrong opacity
  const materials = useMemo(() => {
    const mats: THREE.MeshStandardMaterial[] = []
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      // Clone each material so opacity is per-instance
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          const c = (m as THREE.Material).clone() as THREE.MeshStandardMaterial
          c.transparent = true
          c.opacity = opacityRef.current    // init to current target
          return c
        })
        mats.push(...(mesh.material as THREE.MeshStandardMaterial[]))
      } else {
        const c = (mesh.material as THREE.Material).clone() as THREE.MeshStandardMaterial
        c.transparent = true
        c.opacity = opacityRef.current      // init to current target
        mesh.material = c
        mats.push(c)
      }
    })
    return mats
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]) // opacityRef is a stable ref — intentionally not in deps

  const outerRef  = useRef<THREE.Group>(null)
  const innerRef  = useRef<THREE.Group>(null)
  // When scaleRef is provided the group drives scale; init to scaleRef's starting value
  // so there is no jump on first frame.
  const curScale  = useRef(scaleRef ? (scaleRef.current) : 1)

  useFrame((state, delta) => {
    if (outerRef.current) {
      // Float
      outerRef.current.position.y =
        Math.sin(state.clock.elapsedTime * floatSpeed) * floatAmplitude

      // Base time-driven spin + optional scroll-velocity spin
      outerRef.current.rotation.y +=
        delta * spinSpeed + (scrollSpinRef ? scrollSpinRef.current : 0)

      // Scroll-driven scale (lerped for smoothness)
      if (scaleRef) {
        curScale.current = THREE.MathUtils.lerp(curScale.current, scaleRef.current, 0.05)
        outerRef.current.scale.setScalar(curScale.current)
      }
    }

    // Mouse tilt
    if (innerRef.current) {
      innerRef.current.rotation.x = THREE.MathUtils.lerp(
        innerRef.current.rotation.x,
        mouse.current.y * tiltStrength,
        0.04,
      )
      innerRef.current.rotation.y = THREE.MathUtils.lerp(
        innerRef.current.rotation.y,
        mouse.current.x * tiltStrength,
        0.04,
      )
    }

    // Opacity lerp — snappy for quick transitions
    const target = opacityRef.current
    for (const mat of materials) {
      mat.opacity = THREE.MathUtils.lerp(mat.opacity, target, 0.18)
    }
  })

  return (
    <group position={position}>
      <group ref={outerRef}>
        <group ref={innerRef}>
          {/* Static corrective rotation to fix diagonal model geometry */}
          <group rotation={rotation}>
            <primitive object={scene} scale={scaleRef ? 1 : scale} castShadow receiveShadow />
          </group>
        </group>
      </group>
    </group>
  )
}

// ── GLBSlot (exported) — Suspense + ErrorBoundary wrapper ─────

export function GLBSlot(props: GLBSlotProps) {
  return (
    <SlotErrorBoundary>
      {/* Suspense: shows nothing while the GLTF file downloads */}
      {/* Once resolved, GLBSlotInner renders with correct opacity */}
      <GLBSlotInner {...props} />
    </SlotErrorBoundary>
  )
}

// ── HumanoidSlot — golden-lit local humanoid model ────────────

export interface HumanoidSlotProps {
  path: string
  scale?: number
  position?: [number, number, number]
  /** Y-rotation radians/second for the slow waking spin */
  wakeSpinSpeed?: number
  /**
   * Resets baked Sketchfab rotation nodes so the model stands upright.
   * Mirror of the same option in GLBSlot.
   */
  normalizeScene?: boolean
}

function HumanoidSlotInner({
  path,
  scale = 2.4,
  position = [0, -0.2, 0],
  wakeSpinSpeed = 2.88,
  normalizeScene = false,
}: HumanoidSlotProps) {
  const { scene: rawScene } = useGLTF(path)
  const groupRef = useRef<THREE.Group>(null)

  const scene = useMemo(() => {
    const cloned = rawScene.clone(true)

    // Optional: clear baked Sketchfab rotation nodes
    if (normalizeScene) {
      const RESET = new Set(['Sketchfab_model', 'GLTF_SceneRootNode'])
      cloned.traverse((obj: THREE.Object3D) => {
        if (!RESET.has(obj.name)) return
        obj.matrix.identity()
        obj.position.set(0, 0, 0)
        obj.quaternion.set(0, 0, 0, 1)
        obj.scale.set(1, 1, 1)
        obj.matrixAutoUpdate = false
        obj.matrixWorldNeedsUpdate = true
      })
    }

    // Compute bounds once and recenter X/Z so model pivot offsets from export
    // do not push the humanoid to one side of the viewport.
    const bbox  = new THREE.Box3().setFromObject(cloned)
    const center = bbox.getCenter(new THREE.Vector3())
    cloned.position.x -= center.x
    cloned.position.z -= center.z
    cloned.updateMatrixWorld(true)

    // Recompute bounds after recenter and derive a normalised Y value
    // (0 = bottom, 1 = top) for each mesh to drive the gold → white gradient.
    const recenteredBbox = new THREE.Box3().setFromObject(cloned)
    const minY  = recenteredBbox.min.y
    const range = (recenteredBbox.max.y - recenteredBbox.min.y) || 1

    const goldColor    = new THREE.Color(0xfbbf24)  // amber-400
    const whiteColor   = new THREE.Color(0xffffff)
    const goldEmissive = new THREE.Color(0xf59e0b)  // amber-500
    const whiteEmissive= new THREE.Color(0xdde8ff)  // soft blue-white

    // Override all materials with a gold-to-white gradient based on the
    // mesh centre Y position — bottom of model is golden, top is white.
    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return

      const meshBox  = new THREE.Box3().setFromObject(mesh)
      const centerY  = (meshBox.min.y + meshBox.max.y) / 2
      const t        = THREE.MathUtils.clamp((centerY - minY) / range, 0, 1)

      const blendedColor   = goldColor.clone().lerp(whiteColor,    t)
      const blendedEmissive= goldEmissive.clone().lerp(whiteEmissive, t)

      const applyGradient = (m: THREE.Material): THREE.MeshStandardMaterial => {
        const mat = m.clone() as THREE.MeshStandardMaterial
        mat.color             = blendedColor.clone()
        mat.emissive          = blendedEmissive.clone()
        mat.emissiveIntensity = 1.1
        mat.metalness         = 0.9
        mat.roughness         = 0.08
        mat.wireframe         = true
        mat.transparent       = true
        mat.opacity           = 0.88
        return mat
      }
      if (Array.isArray(mesh.material)) {
        mesh.material = (mesh.material as THREE.Material[]).map(applyGradient)
      } else {
        mesh.material = applyGradient(mesh.material as THREE.Material)
      }
    })

    return cloned
  }, [rawScene, normalizeScene])

  useFrame((state, delta) => {
    if (!groupRef.current) return
    // Slow waking rotation
    groupRef.current.rotation.y += delta * wakeSpinSpeed
    // Gentle float around base Y
    groupRef.current.position.y =
      position[1] + Math.sin(state.clock.elapsedTime * 0.45) * 0.08
  })

  return (
    <group ref={groupRef} position={position} scale={scale}>
      <primitive object={scene} />
    </group>
  )
}

export function HumanoidSlot(props: HumanoidSlotProps) {
  return (
    <SlotErrorBoundary>
      <HumanoidSlotInner {...props} />
    </SlotErrorBoundary>
  )
}

