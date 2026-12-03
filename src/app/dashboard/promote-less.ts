/** Prompt for less amount when promoting. Returns null if cancelled/invalid. */
export function promptPromoteLess(
  currentLess?: number | string | null,
): number | null {
  const defaultValue =
    currentLess === null || currentLess === undefined || currentLess === ''
      ? ''
      : String(currentLess);
  const raw = window.prompt('Enter less amount for this promotion', defaultValue);
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    window.alert('Less amount is required to promote this product.');
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    window.alert('Enter a valid less amount (0 or greater).');
    return null;
  }
  return Math.round(value * 100) / 100;
}
