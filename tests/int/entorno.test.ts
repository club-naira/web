import { spawnSync } from 'node:child_process'

import { describe, expect, test } from 'vitest'

import { revisarEntorno } from '@/entorno'

const BIEN = {
  DATABASE_URL: 'postgresql://inventado:clave@servidor.example.com/web?sslmode=require',
  PAYLOAD_SECRET: 'p'.repeat(64),
  URL_WEB: 'https://club.example.com',
  PANEL_OWNER_EMAIL: 'naira@example.com',
  GOOGLE_CLIENT_ID: '123-inventado.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'inventado-de-google',
  CLAVE_IBAN: Buffer.alloc(32, 7).toString('base64'),
  CRON_SECRET: 'c'.repeat(32),
  GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
  BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_Fotos1_inventado1',
  COPIAS_BLOB_TOKEN: 'vercel_blob_rw_Copias2_inventado2',
  NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString('base64'),
}

const nombres = (cambios: Record<string, string | undefined>) =>
  revisarEntorno({ ...BIEN, ...cambios }).map((problema) => problema.split(' ')[0])

test('si está todo bien, no dice nada', () => {
  expect(nombres({})).toEqual([])
  expect(nombres({ PANEL_ADMIN_EMAIL: 'admin@example.com' })).toEqual([])
})

test.each(Object.keys(BIEN))('nombra %s si falta o está en blanco', (nombre) => {
  for (const valor of [undefined, '', '  ']) expect(nombres({ [nombre]: valor })).toContain(nombre)
})

test('las nombra todas de una vez', () => {
  expect(revisarEntorno({}).map((problema) => problema.split(' ')[0])).toEqual(Object.keys(BIEN))
})

describe('nombra la que está mal escrita, sin enseñar lo que pone', () => {
  test.each([
    ['DATABASE_URL', 'mysql://servidor.example.com/web'],
    ['DATABASE_URL', 'servidor.example.com'],
    ['PAYLOAD_SECRET', 'muy-corto'],
    ['URL_WEB', 'http://club.example.com'],
    ['URL_WEB', 'https://club.example.com/'],
    ['URL_WEB', 'https://club.example.com/inicio'],
    ['URL_WEB', 'club.example.com'],
    ['URL_WEB', ' https://club.example.com'],
    ['PANEL_OWNER_EMAIL', 'naira@example'],
    ['PANEL_OWNER_EMAIL', 'Naira <naira@example.com>'],
    ['PANEL_ADMIN_EMAIL', 'admin.example.com'],
    ['PANEL_ADMIN_EMAIL', 'a@example.com, b@example.com'],
    ['GOOGLE_CLIENT_ID', 'inventado'],
    ['GOOGLE_CLIENT_SECRET', 'con espacio'],
    ['CLAVE_IBAN', Buffer.alloc(16, 7).toString('base64')],
    ['CLAVE_IBAN', Buffer.alloc(32, 7).toString('hex')],
    ['CRON_SECRET', `${'c'.repeat(32)}\n`],
    ['CRON_SECRET', 'corto'],
    ['GMAIL_APP_PASSWORD', 'la-de-entrar-1234'],
    ['BLOB_READ_WRITE_TOKEN', 'inventado'],
    ['COPIAS_BLOB_TOKEN', 'inventado'],
    ['COPIAS_BLOB_TOKEN', BIEN.BLOB_READ_WRITE_TOKEN],
    ['NEXT_SERVER_ACTIONS_ENCRYPTION_KEY', 'inventado'],
    ['NEXT_SERVER_ACTIONS_ENCRYPTION_KEY', Buffer.alloc(20, 8).toString('base64')],
  ])('%s', (nombre, valor) => {
    const problemas = revisarEntorno({ ...BIEN, [nombre]: valor })
    expect(problemas).toHaveLength(1)
    expect(problemas[0]).toMatch(new RegExp(`^${nombre} `))
    expect(problemas[0]).not.toContain(valor)
  })
})

describe('pnpm comprobar', () => {
  const lanzar = (cambios: Record<string, string>) => {
    const vacias = Object.fromEntries(
      [...Object.keys(BIEN), 'PANEL_ADMIN_EMAIL'].map((n) => [n, '']),
    )
    return spawnSync('pnpm', ['run', 'comprobar'], {
      env: { ...process.env, ...vacias, VERCEL_ENV: '', ...cambios },
      encoding: 'utf8',
    })
  }

  test('en producción para la construcción y nombra lo que falla, nunca su valor', () => {
    const { status, stdout, stderr } = lanzar({
      ...BIEN,
      CRON_SECRET: '',
      URL_WEB: 'http://secreta.example.com',
      VERCEL_ENV: 'production',
    })
    expect(status).not.toBe(0)
    expect(stderr).toMatch(/URL_WEB .*\n.*CRON_SECRET /)
    expect(stderr).not.toContain('PAYLOAD_SECRET')
    expect(stdout + stderr).not.toMatch(/secreta|inventado|abcd/)
  })

  test('con todo bien, o fuera de producción, sigue', () => {
    expect(lanzar({ ...BIEN, VERCEL_ENV: 'production' }).status).toBe(0)
    expect(lanzar({ VERCEL_ENV: 'preview' }).status).toBe(0)
    expect(lanzar({}).status).toBe(0)
  })

  test('va antes de las migraciones', async () => {
    const { default: vercel } = await import('../../vercel.json')
    expect(vercel.buildCommand).toBe('pnpm comprobar && pnpm migrate && pnpm build')
  })
})
