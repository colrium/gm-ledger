/**
 * The refusal a disabled account gets, with the admin's own reason when one
 * was stored. Login and the guard share it, so both name the same state.
 */
export function disabledMessage(reason?: string | null): string {
  const text = reason?.trim();
  return text
    ? `This account has been disabled: ${text}.`
    : 'This account has been disabled.';
}
