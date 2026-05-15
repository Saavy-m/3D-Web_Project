'use client'

import React from 'react'

// Import the mesh node/link arrays and the morph effect logic from ExploreJourney
import { MESH_NODES, MESH_LINKS } from './ExploreJourney'
import { motion, AnimatePresence } from 'framer-motion'

export default function CheckEffectPage() {
  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden">
      <svg
        viewBox="-420 -420 840 840"
        className="absolute inset-0 w-full h-full"
        preserveAspectRatio="xMidYMid slice"
      >
        {MESH_LINKS.map((edge) => {
          const from = MESH_NODES[edge.from]
          const to = MESH_NODES[edge.to]
          return (
            <motion.line
              key={edge.id}
              stroke="rgba(125, 211, 252, 0.35)"
              strokeWidth={1}
              initial={{ x1: from.sx, y1: from.sy, x2: to.sx, y2: to.sy, opacity: 0 }}
              animate={{
                x1: [from.sx, from.tx],
                y1: [from.sy, from.ty],
                x2: [to.sx, to.tx],
                y2: [to.sy, to.ty],
                opacity: [0, 0.75, 0.45],
              }}
              transition={{
                duration: 1.0,
                delay: edge.delay,
                times: [0, 0.62, 1],
                ease: [0.2, 0, 0.6, 1],
                repeat: Infinity,
                repeatType: 'reverse',
              }}
            />
          )
        })}
      </svg>
      {MESH_NODES.map((node) => (
        <motion.div
          key={node.id}
          className="absolute rounded-full"
          style={{
            width: node.size,
            height: node.size,
            left: '50%',
            top: '50%',
            marginLeft: -(node.size / 2),
            marginTop: -(node.size / 2),
            background: 'rgba(186,230,253,0.95)',
            boxShadow: '0 0 10px rgba(34,211,238,0.6)',
          }}
          initial={{ x: node.sx, y: node.sy, opacity: 0, scale: 0.8 }}
          animate={{
            x: [node.sx, node.tx],
            y: [node.sy, node.ty],
            opacity: [0, 1, 0.5],
            scale: [0.8, 1, 0.9],
          }}
          transition={{
            duration: node.dur,
            delay: node.delay,
            times: [0, 0.58, 1],
            ease: [0.16, 1, 0.3, 1],
            repeat: Infinity,
            repeatType: 'reverse',
          }}
        />
      ))}
    </div>
  )
}
