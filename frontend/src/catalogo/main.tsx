import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../letra'
import '../estilos/index.css'
import './catalogo.css'
import Catalogo from './Catalogo'

createRoot(document.getElementById('root')!).render(<StrictMode><Catalogo /></StrictMode>)
