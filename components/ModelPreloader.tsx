'use client'

import { useEffect } from 'react'
import { useGLTF } from '@react-three/drei'

const MODEL_PATHS = ['/models/dna.gltf', '/models/scene.gltf']

export function ModelPreloader() {
  useEffect(() => {
    const runPreload = () => {
      for (const path of MODEL_PATHS) {
        useGLTF.preload(path)
      }
    }

    type IdleWindow = Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
      cancelIdleCallback?: (id: number) => void
    }

    const idleWindow = window as IdleWindow

    if (idleWindow.requestIdleCallback) {
      const idleId = idleWindow.requestIdleCallback(runPreload, { timeout: 1200 })
      return () => {
        if (idleWindow.cancelIdleCallback) idleWindow.cancelIdleCallback(idleId)
      }
    }

    const timeoutId = window.setTimeout(runPreload, 0)
    return () => window.clearTimeout(timeoutId)
  }, [])

  return null
}
