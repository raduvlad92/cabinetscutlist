import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-semi-condensed/latin-500.css'
import '@fontsource/barlow-semi-condensed/latin-600.css'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './styles.css'
import './design.css'

createRoot(document.getElementById('root')!).render(<App />)

// Offline use: after one visit the app opens without a connection (see public/sw.js). Each build
// registers the worker under its own main-bundle name, so a release replaces the cached copy.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const version = new URL(import.meta.url).pathname.split('/').pop() ?? ''
    navigator.serviceWorker
      .register('./sw.js?v=' + encodeURIComponent(version))
      .then(() => navigator.serviceWorker.ready)
      .then(registration => {
        // Files fetched before the worker took over, now and once the 3D view has loaded.
        const share = () =>
          registration.active?.postMessage({ cache: [new URL('./', location.href).href, ...performance.getEntriesByType('resource').map(entry => entry.name)] })
        share()
        setTimeout(share, 5000)
      })
      .catch(() => undefined)
  })
}
