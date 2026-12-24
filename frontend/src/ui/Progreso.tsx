// Cuanto va de algo que se puede contar. Si no se puede, `Cargando`.
export function Progreso({ valor, maximo, etiqueta }: { valor: number; maximo: number; etiqueta: string }) {
  return <progress className="progreso" max={maximo} value={valor} aria-label={etiqueta} />
}
