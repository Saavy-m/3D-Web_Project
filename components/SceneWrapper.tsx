'use client'

import { useRef } from 'react'
import dynamic from 'next/dynamic'

const Scene = dynamic(
  () => import('./Scene').then((mod) => mod.Scene),
  { ssr: false },
)

interface Props {
  scrollRef?: React.MutableRefObject<number>
}

export function SceneWrapper({ scrollRef }: Props) {
  const fallbackRef = useRef(0)
  return <Scene scrollRef={scrollRef ?? fallbackRef} />
}
