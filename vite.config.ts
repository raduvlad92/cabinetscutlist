import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The interactive 3D view (three.js) is its own lazily loaded chunk, so its size is expected.
export default defineConfig({ plugins: [react()], base: './', build: { chunkSizeWarningLimit: 700 } })
