import site from './site.json'

export const SITE_HOST = site.host
export const SITE_URL = `https://${SITE_HOST}`
export const SITE_HOSTS: string[] = [SITE_HOST, ...site.aliases]
