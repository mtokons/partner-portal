<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## UI design system
- Before changing UI anywhere under `src/`, consult the root `DESIGN.md` and use it as the site's visual baseline.
- Apply its neutral surfaces, system typography, Action Blue, and restrained chrome consistently across route groups.
- Adapt composition to each workflow: preserve portal navigation, data density, accessibility, SCCG identity, and status colors; use photography-led full-bleed tiles only where the content supports them.
- When touching an existing page, align that surface without broad unrelated redesign.