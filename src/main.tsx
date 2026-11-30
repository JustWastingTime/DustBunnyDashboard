import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { site } from './site'
import { applySiteTheme } from './themes'
import { sectionForPath, sectionMeta } from './pageMeta'

const section = sectionForPath(window.location.pathname)
const page = section ? sectionMeta[section] : { title: site.siteTitle, description: site.description, themeColor: site.themeColor }
document.title = page.title
document.querySelector('meta[name="description"]')?.setAttribute('content', page.description)
document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page.themeColor)
applySiteTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
