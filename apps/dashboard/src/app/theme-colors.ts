/**
 * JS-side mirror of the color custom properties in `src/styles.scss`, for
 * the few places that can't just write `var(--token)` — ECharts series
 * options are painted on canvas and need a literal color string, not a CSS
 * variable reference. Anywhere styling is plain CSS/SCSS (a component's
 * `styles` block, a `[style.*]` binding), use `var(--token)` directly
 * instead of importing this; keep these two in sync by hand when
 * `styles.scss` changes.
 */
export const THEME_COLORS = {
  text: '#e6e9ee',
  muted: '#8a919c',
  accent: '#ff9100',
  red: '#ff1744',
  green: '#00e676',
} as const;
