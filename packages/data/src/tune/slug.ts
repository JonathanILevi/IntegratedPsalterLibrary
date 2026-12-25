declare const tuneSlugStringBrand: unique symbol;
/** Slugified tune string (NFKD normalized, lowercase ASCII alphanumeric only). */
export type TuneSlugString = string & { readonly [tuneSlugStringBrand]: true };

/**
 * Slugifies a raw tune name: decomposes Unicode via NFKD, keeps only ASCII
 * alphanumeric characters, and converts to lowercase.
 */
export function slugifyTuneName(name: string): TuneSlugString {
  const decomposed = name.normalize('NFKD');
  let out = '';
  for (let i = 0; i < decomposed.length; i++) {
    const code = decomposed.charCodeAt(i);
    if (
      (code >= 0x30 && code <= 0x39) || // 0-9
      (code >= 0x61 && code <= 0x7a) // a-z
    ) {
      out += decomposed[i];
    } else if (code >= 0x41 && code <= 0x5a) {
      // A-Z -> a-z
      out += String.fromCharCode(code + 32);
    }
  }
  return out as TuneSlugString;
}
