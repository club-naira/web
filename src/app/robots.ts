import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules:
      process.env.SITIO_PUBLICO === '1'
        ? { userAgent: '*', allow: '/', disallow: ['/panel', '/vista-previa'] }
        : { userAgent: '*', disallow: '/' },
  }
}
