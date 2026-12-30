import config from '@payload-config'
import { getPayload } from 'payload'

import { volverDeGoogle } from '@/acceso/google'

export const GET = async (request: Request) => volverDeGoogle(await getPayload({ config }), request)
