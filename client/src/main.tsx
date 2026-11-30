import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import Home from './pages/Home.tsx'
import Play from './pages/Play.tsx'
const Admin = lazy(() => import('./pages/Admin.tsx')) // el profe carga esto; los celulares no
const Editor = lazy(() => import('./pages/Editor.tsx')) // el profe carga esto; los celulares no
const Host = lazy(() => import('./pages/Host.tsx')) // el profe carga esto; los celulares no
const Reports = lazy(() => import('./pages/Reports.tsx')) // el profe carga esto; los celulares no
const Report = lazy(() => import('./pages/Report.tsx')) // el profe carga esto; los celulares no
import { MotionConfig } from 'motion/react'
import ErrorBoundary from './ErrorBoundary.tsx'
import { installClicks } from './sound.ts'

installClicks()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
    <MotionConfig reducedMotion="user">
    <BrowserRouter>
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/play/:pin" element={<Play />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/lessons/:id" element={<Editor />} />
        <Route path="/admin/reports" element={<Reports />} />
        <Route path="/admin/reports/:id" element={<Report />} />
        <Route path="/host/:pin" element={<Host />} />
      </Routes>
    </Suspense>
    </BrowserRouter>
    </MotionConfig>
    </ErrorBoundary>
  </StrictMode>,
)
