'use client'

// Sustituye también al layout, que consulta la base: aquí no se consulta nada.
export default function ErrorGeneral() {
  return (
    <html lang="es">
      <body
        style={{ maxWidth: '40rem', margin: '0 auto', padding: '1rem', fontFamily: 'system-ui' }}
      >
        <title>Algo ha fallado · Club Naira</title>
        <main>
          <h1>Algo ha fallado</h1>
          <p>No hemos podido enseñarte esta página.</p>
          <p>
            {/* Un href vacío vuelve a pedir la página, aunque no llegue a cargar el JavaScript. */}
            <a href="">Volver a intentarlo</a>
          </p>
          <p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">Ir al inicio</a>
          </p>
        </main>
      </body>
    </html>
  )
}
