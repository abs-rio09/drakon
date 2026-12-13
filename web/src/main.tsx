import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { PageTracker } from './features/analytics/PageTracker'
import { listenForErrors } from './lib/errorReport'

listenForErrors()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <PageTracker />
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
