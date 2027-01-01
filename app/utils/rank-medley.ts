/** Older shared links may explicitly enable medleys. Only explicit opt-outs disable them. */
export const readRankMedley = (value?: unknown): boolean => value !== '0' && value !== 'false'

/** Keep default rankings unparameterized and preserve opt-outs on reload. */
export const rankMedleyQuery = (enabled: boolean): '0' | undefined => enabled ? undefined : '0'
