import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base + HashRouter means the build works at any GitHub Pages path
// (e.g. https://mendus59.github.io/Journeys/) without extra config.
export default defineConfig({
  base: './',
  plugins: [react()],
})
