import { readdir } from 'fs/promises'
import { join } from 'path'
import { NextResponse } from 'next/server'

/**
 * GET /api/model
 * Scans /public/models/ and returns the first .gltf or .glb file found.
 * .gltf takes precedence over .glb when both exist.
 * Returns { path: '/models/filename.gltf' } or { path: null } if none.
 */
export async function GET() {
  try {
    const dir = join(process.cwd(), 'public', 'models')
    const files = await readdir(dir)
    const gltf = files.find((f) => f.toLowerCase().endsWith('.gltf'))
    const glb  = files.find((f) => f.toLowerCase().endsWith('.glb'))
    const found = gltf ?? glb
    if (!found) return NextResponse.json({ path: null })
    return NextResponse.json({ path: `/models/${found}` })
  } catch {
    return NextResponse.json({ path: null })
  }
}

