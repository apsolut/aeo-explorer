const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

// Tailwind v4 + Turbopack: config is ONLY in CSS (@theme, @source not needed here).
// No legacy tailwind.config.* files allowed (caused selector mangling + turbopack "unknown module" crashes in parse_css).
// Permanent prevention implemented in build-prod.js + package clean: control char strip on CSS sources.

export default config;
