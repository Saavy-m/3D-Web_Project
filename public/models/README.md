# 3D Model — Placement Instructions

## Where to put your `.glb` file

Place your model file here:

```
/public/models/model.glb
```

That path is relative to the **project root** (same level as `package.json`).

At runtime Next.js serves everything in `/public/` from the site root, so
the model is fetched from:

```
http://localhost:3000/models/model.glb
```

---

## What happens without a model

If no `model.glb` is present (or it fails to load), the scene automatically
falls back to an animated **torus-knot** geometry with an indigo metallic
material.  The fallback uses identical animation logic (float + spin + mouse
parallax), so the experience is fully functional without a custom model.

---

## Recommended model specs

| Property         | Recommendation                          |
|------------------|-----------------------------------------|
| Format           | `.glb` (binary GLTF, single file)       |
| Poly-count       | < 100k triangles for smooth 60 fps      |
| Textures         | PBR (BaseColor, Normal, Roughness/Metal)|
| Scale            | Roughly 1–2 units tall in Blender units |
| Origin           | Centred at world origin (0, 0, 0)       |

> **Tip:** Free high-quality `.glb` models are available on
> [Sketchfab](https://sketchfab.com/features/gltf) and
> [Poly Pizza](https://poly.pizza/).

---

## Adjusting model scale & position

In `components/Model.tsx`, find the `<primitive>` element:

```tsx
<primitive object={scene} scale={1.5} castShadow receiveShadow />
```

Change `scale` (number or `[x, y, z]` array) to fit your specific model.
You can also add a `position` prop:

```tsx
<primitive object={scene} scale={2} position={[0, -0.5, 0]} />
```
