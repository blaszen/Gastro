import type { User } from "firebase/auth";

// Email/password accounts must confirm their address before using GASTRO.
// Apple and Google already verify the email, so those skip this step.
// Apple's App Review demo account (its inbox isn't one Apple can open).
const REVIEW_UIDS = new Set(["pj7TSWlrrgbIaBwGx7Uw30czhYG3"]);

export function needsEmailVerification(u: User | null | undefined): boolean {
  if (!u || u.emailVerified || REVIEW_UIDS.has(u.uid)) return false;
  const providers = (u.providerData || []).map((p) => p?.providerId);
  if (providers.includes("apple.com") || providers.includes("google.com")) return false;
  return providers.includes("password");
}

// Throwaway inbox services. Accounts need a real, reachable email.
const DISPOSABLE = new Set([
  "mailinator.com", "10minutemail.com", "10minutemail.net", "guerrillamail.com",
  "guerrillamail.net", "guerrillamailblock.com", "sharklasers.com", "grr.la",
  "temp-mail.org", "tempmail.com", "tempmail.net", "tempmailo.com", "temp-mail.io",
  "yopmail.com", "yopmail.net", "trashmail.com", "trashmail.de", "getnada.com",
  "nada.email", "dispostable.com", "maildrop.cc", "fakeinbox.com", "throwawaymail.com",
  "mintemail.com", "mohmal.com", "emailondeck.com", "getairmail.com", "moakt.com",
  "burnermail.io", "spamgourmet.com", "mailnesia.com", "mytemp.email", "tempr.email",
  "discard.email", "inboxkitten.com", "1secmail.com", "1secmail.net", "emailfake.com",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@")[1] || "";
  return DISPOSABLE.has(domain);
}
