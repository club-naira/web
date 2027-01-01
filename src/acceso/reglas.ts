import type { Access, Where } from 'payload'

import { puedeAdministrar } from './cuenta'

export const soloQuienAdministra: Access = ({ req }) => puedeAdministrar(req.user)

export const conSesion: Access = ({ req }) => Boolean(req.user)

export const publicadoOConSesion: Access = ({ req }) =>
  req.user ? true : { _status: { equals: 'published' } }

export const publicadoYFueraDeLaPapelera: Access = ({ req }): true | Where =>
  req.user
    ? true
    : { and: [{ _status: { equals: 'published' } }, { deletedAt: { exists: false } }] }

export const archivoPorEnlaceOConSesion: Access = ({ req, isReadingStaticFile }) =>
  Boolean(isReadingStaticFile || req.user)
