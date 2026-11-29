import { digDepth, questionDepth, zoneAt } from '../config';

export { digDepth, questionDepth };

/** Which of a tier's four gem variants you unearth, from the stratum you're
 *  in when the board closes (shallow zones give plain stones, the deep ones
 *  the fancy cuts). */
export function variantForDepth(depth: number): number {
  return zoneAt(depth).variant;
}
