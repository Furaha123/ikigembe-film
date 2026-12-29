# Shared interface primitives

This checkout uses Angular 19; it contains no React components or Tailwind configuration.

Use CSS custom properties in `src/styles.css` for colors, spacing, typography, and radii. Shared classes `ik-card`, `ik-button`, `ik-control`, and `ik-badge` support framework-independent styling. Component styles customize layout. Dashboard, navigation, and shared tables consume surface and text tokens.

Use `LoadingSkeletonComponent` for decorative row or chart placeholders. Set `aria-busy` on the containing region and supply an empty state after loading.

The shared admin table uses OnPush with signal-derived filtering and pagination. Replace input arrays rather than mutating them. Supply a unique, stable `rowKey` (default `id`); missing keys fall back to object identity. Page containers retain data fetching and mutation responsibilities; action templates remain projected.

The dashboard uses OnPush. Other management pages still need state audits before conversion. Further work includes migration of producer and public page styles, modal focus management, and browser accessibility and responsive audits. Dependencies remain pending evidence of unused runtime paths.
