import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initFirebase } from './firebase'
import './index.css'

await initFirebase()

const review = window.location.hash.startsWith('#review') || window.location.search.includes('review=1')
const { default: Root } = review ? await import('./components/AssetReview.tsx') : await import('./App.tsx')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
