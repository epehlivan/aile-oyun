import type { LingoWord } from './lingoWords';

/** Pools for 4, 6 and 7 letters, loaded lazily together with the five-letter pool. */
export const lingoLengthPools: Record<4 | 6 | 7, LingoWord[]> = { 4: [], 6: [], 7: [] };
