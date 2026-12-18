/** Invite codes: remember the code from an invite link until the new family finishes signing up. */
const KEY = 'bk-ref';
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
export function rememberRef(code: string | undefined) {
  const c = cleanCode(code ?? '');
  if (c.length >= 5) try { globalThis.localStorage?.setItem(KEY, c); } catch { /* storage blocked */ }
}
export function rememberedRef(): string {
  try { return globalThis.localStorage?.getItem(KEY) ?? ''; } catch { return ''; }
}
export function forgetRef() { try { globalThis.localStorage?.removeItem(KEY); } catch { /* storage blocked */ } }
export const inviteLink = (code: string) => `https://babysitkinder.com/sign-up?ref=${encodeURIComponent(code)}`;
