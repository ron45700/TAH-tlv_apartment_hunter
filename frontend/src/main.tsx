import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// IBM Plex Sans Hebrew (#330 point 16), bundled and served by the site (invariant 15): only the Hebrew
// and Latin subsets (₪ is in the Hebrew one), each loaded by its unicode-range when the page uses it.
import '@fontsource/ibm-plex-sans-hebrew/hebrew-400.css'
import '@fontsource/ibm-plex-sans-hebrew/hebrew-500.css'
import '@fontsource/ibm-plex-sans-hebrew/hebrew-600.css'
import '@fontsource/ibm-plex-sans-hebrew/hebrew-700.css'
import '@fontsource/ibm-plex-sans-hebrew/latin-400.css'
import '@fontsource/ibm-plex-sans-hebrew/latin-500.css'
import '@fontsource/ibm-plex-sans-hebrew/latin-600.css'
import '@fontsource/ibm-plex-sans-hebrew/latin-700.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/card.css'
import './styles/peek.css'
import './styles/post.css'
import './styles/bar.css'
import './styles/phonebar.css'
import './styles/forms.css'
import './styles/profile.css'
import './styles/actions.css'
import './styles/viewer.css'
import './styles/admin.css'
import './styles/skeleton.css'
import { App } from './App'

// Safari on the iPhone shows a control's pressed state (`:active`, #547) only on a page that listens
// for touches
document.addEventListener('touchstart', () => undefined, { passive: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
