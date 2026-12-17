import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// global layers first, so component styles can override them
import './styles/base.css'
import './styles/glass.css'

import { I18nProvider } from './i18n/index.jsx'
import { isLowPowerDevice } from './hooks/useLiquidGlass.js'
import App from './App.jsx'

if (isLowPowerDevice()) {
  document.documentElement.classList.add('is-lite')
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
)
