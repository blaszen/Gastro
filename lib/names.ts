// lib/names.ts
// Chef names are unique across GASTRO. The server (claimDisplayName) is the
// only writer; these helpers check availability and claim a name.
import { getFunctions, httpsCallable } from "firebase/functions";
import { doc, getDoc } from "firebase/firestore";
import { app, auth, db } from "./firebase";
import { findBadWord } from "./contentFilter";

const claimFn = httpsCallable<{ name: string; autoSuffix?: boolean }, { name: string }>(
  getFunctions(app),
  "claimDisplayName"
);

export const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** A quick local check before asking the server. Returns an error message or null. */
export function nameProblem(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2) return "Your name needs at least 2 characters.";
  if (name.length > 30) return "Keep your name to 30 characters or fewer.";
  // Letters (any language), numbers, spaces and . ' _ - only. Written without
  // \p{L} so it runs on every JavaScript engine; the server checks again.
  if (/^[\s.'_-]/.test(name) || /[<>@#$%^&*()+=\[\]{}|\\/:;"?,!~`]/.test(name)) {
    return "Use letters, numbers, spaces, dots, dashes or apostrophes.";
  }
  if (findBadWord(name)) return "Let's keep GASTRO kitchen-friendly. Please choose a different name.";
  return null;
}

/** True when someone else already has this name. Works before sign-in. */
export async function isNameTaken(raw: string, myUid?: string | null) {
  try {
    const snap = await getDoc(doc(db, "usernames", nameKey(raw)));
    return snap.exists() && snap.get("uid") !== myUid;
  } catch {
    return false; // the server makes the final call
  }
}

/**
 * Claims a name for the signed-in chef. With autoSuffix (Apple/Google sign-up),
 * a taken name gets a number ("Josh 482") instead of failing.
 */
export async function claimName(raw: string, autoSuffix = false) {
  try {
    const res = await claimFn({ name: raw.trim().replace(/\s+/g, " "), autoSuffix });
    await auth.currentUser?.reload().catch(() => {});
    return res.data.name;
  } catch (err: any) {
    const code = String(err?.code || "");
    if (code.includes("already-exists") || code.includes("invalid-argument") || code.includes("resource-exhausted")) {
      throw new Error(err.message);
    }
    throw new Error("Couldn't save your name. Please try again.");
  }
}
