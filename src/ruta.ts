/** Cambia de pantalla reemplazando la entrada actual del historial: no queda nada atrás, así que el gesto de deslizar desde el borde no cambia de pantalla. */
export const ir = (hash: string) => location.replace(hash)
