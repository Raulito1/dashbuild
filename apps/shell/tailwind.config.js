/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // ── Dark surface tokens ───────────────────────────────────────────────
        "surface":                    "#0b1326",
        "surface-dim":                "#0b1326",
        "surface-bright":             "#31394d",
        "surface-container-lowest":   "#060e20",
        "surface-container-low":      "#131b2e",
        "surface-container":          "#171f33",
        "surface-container-high":     "#222a3d",
        "surface-container-highest":  "#2d3449",
        "surface-variant":            "#2d3449",
        "surface-tint":               "#b7c4ff",
        "background":                 "#0b1326",

        // ── On-surface ───────────────────────────────────────────────────────
        "on-surface":          "#dae2fd",
        "on-surface-variant":  "#c3c6d7",
        "on-background":       "#dae2fd",
        "inverse-surface":     "#dae2fd",
        "inverse-on-surface":  "#283044",

        // ── Primary ──────────────────────────────────────────────────────────
        "primary":                    "#b7c4ff",
        "primary-container":          "#3f64de",
        "primary-fixed":              "#dce1ff",
        "primary-fixed-dim":          "#b7c4ff",
        "on-primary":                 "#002681",
        "on-primary-container":       "#efefff",
        "on-primary-fixed":           "#001551",
        "on-primary-fixed-variant":   "#0039b4",
        "inverse-primary":            "#2c54ce",

        // ── Secondary ─────────────────────────────────────────────────────────
        "secondary":                   "#c0c1ff",
        "secondary-container":         "#3131c0",
        "secondary-fixed":             "#e1e0ff",
        "secondary-fixed-dim":         "#c0c1ff",
        "on-secondary":                "#1000a9",
        "on-secondary-container":      "#b0b2ff",
        "on-secondary-fixed":          "#07006c",
        "on-secondary-fixed-variant":  "#2f2ebe",

        // ── Tertiary ──────────────────────────────────────────────────────────
        "tertiary":                   "#89ceff",
        "tertiary-container":         "#0074a6",
        "tertiary-fixed":             "#c9e6ff",
        "tertiary-fixed-dim":         "#89ceff",
        "on-tertiary":                "#00344d",
        "on-tertiary-container":      "#e4f2ff",
        "on-tertiary-fixed":          "#001e2f",
        "on-tertiary-fixed-variant":  "#004c6e",

        // ── Error ─────────────────────────────────────────────────────────────
        "error":              "#ffb4ab",
        "error-container":    "#93000a",
        "on-error":           "#690005",
        "on-error-container": "#ffdad6",

        // ── Outline ───────────────────────────────────────────────────────────
        "outline":          "#8d90a0",
        "outline-variant":  "#434655",
      },
      fontFamily: {
        headline: ["Inter", "sans-serif"],
        body:     ["Inter", "sans-serif"],
        label:    ["Inter", "sans-serif"],
        sans:     ["Inter", "sans-serif"],
      },
      borderRadius: {
        DEFAULT: "0.125rem",
        sm:      "0.0625rem",
        lg:      "0.25rem",
        xl:      "0.5rem",
        "2xl":   "0.75rem",
        full:    "0.75rem",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to:   { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.3s ease-out",
      },
    },
  },
  plugins: [],
};
