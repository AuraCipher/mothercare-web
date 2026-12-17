/**
 * Phone values from the intake forms are prefilled with a bare dial code,
 * e.g. `"+92 "`. If the user leaves the field untouched, sending that string
 * stores a fake "phone" on the student's parent User row, whose `phone` column
 * is unique — the second such student fails with `P2002`.
 *
 * A value with no subscriber digits after the country code is NOT a phone
 * number. Omit it (undefined is dropped by JSON.stringify) instead.
 */
export function normalizeOptionalPhone(value?: string | null): string | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  // Bare dial codes: "+92", "+92 ", "+1", or "92" — but not a real number.
  if (/^\+?\d{1,3}$/.test(trimmed)) return undefined;
  return trimmed;
}
