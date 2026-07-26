const THOUSANDS_SEPARATORS = /[\u00A0\u202F\u2009\s]/g;

export function fmt(value: number): string {
  return `${value.toLocaleString('fr-FR').replace(THOUSANDS_SEPARATORS, ' ')} F`;
}
