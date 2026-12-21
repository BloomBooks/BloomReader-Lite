// Keep this import first: see bigIntStandIn.ts.
import './bigIntStandIn'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { setUpUiLanguage } from './l10n/messages'

const uiLanguage = setUpUiLanguage()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App uiLanguage={uiLanguage} />
  </React.StrictMode>,
)
