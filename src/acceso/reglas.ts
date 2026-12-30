import type { Access } from 'payload'

import { esCuentaNaira } from './cuenta'

export const soloNaira: Access = ({ req }) => esCuentaNaira(req.user)

export const conSesion: Access = ({ req }) => Boolean(req.user)

export const publicadoOConSesion: Access = ({ req }) =>
  req.user ? true : { _status: { equals: 'published' } }
