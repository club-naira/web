export function intercalar<T>(actuales: T[], orden: T[], nuevas: T[] = orden): T[] {
  const lista = [...actuales]
  orden.forEach((id, i) => {
    if (!nuevas.includes(id) || lista.includes(id)) return
    const anterior = orden.slice(0, i).findLast((otra) => lista.includes(otra))
    const siguiente = orden.slice(i + 1).find((otra) => lista.includes(otra))
    if (anterior !== undefined) lista.splice(lista.indexOf(anterior) + 1, 0, id)
    else if (siguiente !== undefined) lista.splice(lista.indexOf(siguiente), 0, id)
    else lista.push(id)
  })
  return lista
}
