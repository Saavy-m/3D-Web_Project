'use client'

import dynamic from 'next/dynamic'

const ExploreJourney = dynamic(
  () => import('@/components/ExploreJourney').then((m) => m.ExploreJourney),
  { ssr: false },
)

export default function ExploreClient() {
  return <ExploreJourney />
}
