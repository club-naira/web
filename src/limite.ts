export async function conLimite<T>(tarea: Promise<T>, ms: number, code: string): Promise<T> {
  let reloj: NodeJS.Timeout | undefined
  const limite = new Promise<never>((_, rendirse) => {
    reloj = setTimeout(
      () => rendirse(Object.assign(new Error('No ha contestado a tiempo'), { code })),
      ms,
    )
  })
  try {
    return await Promise.race([tarea, limite])
  } finally {
    clearTimeout(reloj)
  }
}
