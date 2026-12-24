import type { ReactNode } from 'react'

// Una opcion que se marca o se quita.
export function Interruptor({ marcado, onCambio, disabled, children }: { marcado: boolean; onCambio: (marcado: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="interruptor">
      <input type="checkbox" checked={marcado} disabled={disabled} onChange={(e) => onCambio(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}
