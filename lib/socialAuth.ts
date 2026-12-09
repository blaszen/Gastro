// lib/socialAuth.ts
// "Continue with Apple / Google" for GASTRO, backed by Firebase Auth.
//
// Apple: native sheet (expo-apple-authentication) + a hashed nonce, exchanged
//        for a Firebase credential. Users can choose "Hide My Email".
// Google: native Google Sign-In SDK (@react-native-google-signin/google-signin),
//        whose ID token is exchanged for a Firebase credential.
import { Platform } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from "@react-native-google-signin/google-signin";
import {
  GoogleAuthProvider,
  OAuthProvider,
  User,
  UserCredential,
  getAdditionalUserInfo,
  reauthenticateWithCredential,
  revokeAccessToken,
  signInWithCredential,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { claimName, nameProblem } from "./names";

// OAuth client IDs from Firebase (Project settings → Your apps → iOS app).
// These are public identifiers, not secrets.
export const GOOGLE_IOS_CLIENT_ID = "518513988174-8sj40bp8f5q1gl6523puapd9ch7vessi.apps.googleusercontent.com";
export const GOOGLE_WEB_CLIENT_ID = "518513988174-9ko5f55hdodv9mq45jqj2r5rnubm1bb4.apps.googleusercontent.com";

/** Thrown when the person closes the Apple/Google sheet; callers stay quiet. */
export class SignInCancelled extends Error {
  constructor() {
    super("cancelled");
  }
}

export const googleAvailable = () => Boolean(GOOGLE_IOS_CLIENT_ID && GOOGLE_WEB_CLIENT_ID);

export async function appleAvailable() {
  if (Platform.OS !== "ios") return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

let googleConfigured = false;
function configureGoogle() {
  if (googleConfigured || !googleAvailable()) return;
  GoogleSignin.configure({
    iosClientId: GOOGLE_IOS_CLIENT_ID,
    webClientId: GOOGLE_WEB_CLIENT_ID,
    scopes: ["profile", "email"],
  });
  googleConfigured = true;
}

/** First sign-in: create the profile doc and reserve a unique name. */
async function ensureProfile(cred: UserCredential, fallbackName?: string) {
  const user = cred.user;
  if (!getAdditionalUserInfo(cred)?.isNewUser) return;
  const now = new Date().toISOString();
  await setDoc(
    doc(db, "users", user.uid),
    {
      uid: user.uid,
      email: (user.email || "").toLowerCase(),
      photoURL: user.photoURL || "",
      createdAt: now,
      notificationsSeenAt: now,
    },
    { merge: true }
  ).catch((e) => console.error("Profile creation failed:", e));
  // Apple/Google names can collide ("Josh"): take a numbered one if needed;
  // the chef can change it any time in Settings.
  const wanted = (user.displayName || fallbackName || "").trim().slice(0, 30);
  const safe = wanted && !nameProblem(wanted) ? wanted : "Chef";
  await claimName(safe, true).catch((e) => console.error("Name claim failed:", e));
}

// ------------------------------------------------------------------ Apple

async function appleCredential() {
  const rawNonce = Crypto.randomUUID() + Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let result: AppleAuthentication.AppleAuthenticationCredential;
  try {
    result = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (e: any) {
    if (e?.code === "ERR_REQUEST_CANCELED") throw new SignInCancelled();
    throw e;
  }
  if (!result.identityToken) throw new Error("Apple didn't return an identity token.");
  const credential = new OAuthProvider("apple.com").credential({
    idToken: result.identityToken,
    rawNonce,
  });
  // Apple only shares the name on the very first authorization.
  const name = [result.fullName?.givenName, result.fullName?.familyName].filter(Boolean).join(" ");
  return { credential, name, authorizationCode: result.authorizationCode };
}

export async function signInWithApple() {
  const { credential, name } = await appleCredential();
  const cred = await signInWithCredential(auth, credential);
  await ensureProfile(cred, name);
  return cred.user;
}

// ----------------------------------------------------------------- Google

async function googleCredential() {
  configureGoogle();
  if (!googleAvailable()) throw new Error("Google sign-in isn't set up yet.");
  try {
    await GoogleSignin.hasPlayServices();
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) throw new SignInCancelled();
    const idToken = res.data.idToken;
    if (!idToken) throw new Error("Google didn't return an ID token.");
    return { credential: GoogleAuthProvider.credential(idToken), name: res.data.user.name || "" };
  } catch (e: any) {
    if (e instanceof SignInCancelled) throw e;
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) {
      throw new SignInCancelled();
    }
    throw e;
  }
}

export async function signInWithGoogle() {
  const { credential, name } = await googleCredential();
  const cred = await signInWithCredential(auth, credential);
  await ensureProfile(cred, name);
  return cred.user;
}

// ------------------------------------------------------------ account mgmt

export type ProviderKind = "password" | "apple" | "google";

export function primaryProvider(user: User | null | undefined): ProviderKind {
  const ids = user?.providerData.map((p) => p.providerId) || [];
  if (ids.includes("password")) return "password";
  if (ids.includes("apple.com")) return "apple";
  if (ids.includes("google.com")) return "google";
  return "password";
}

/**
 * Re-confirms identity for social accounts before deletion. For Apple it also
 * revokes the app's Sign in with Apple token, as App Review requires.
 */
export async function reauthenticateSocial(user: User) {
  const kind = primaryProvider(user);
  if (kind === "apple") {
    const { credential, authorizationCode } = await appleCredential();
    await reauthenticateWithCredential(user, credential);
    if (authorizationCode) {
      await revokeAccessToken(auth, authorizationCode).catch((e) =>
        console.warn("Apple token revoke failed:", e?.code || e)
      );
    }
    return;
  }
  if (kind === "google") {
    const { credential } = await googleCredential();
    await reauthenticateWithCredential(user, credential);
    return;
  }
  throw new Error("Use your password to confirm.");
}

/** Clears the native Google session so the account picker shows next time. */
export async function signOutSocial() {
  if (!googleAvailable()) return;
  configureGoogle();
  await GoogleSignin.signOut().catch(() => {});
}

/** Friendly copy for the auth errors social sign-in can raise. */
export function socialErrorMessage(e: any) {
  const code = e?.code || "";
  if (code === "auth/account-exists-with-different-credential") {
    return "You already have a GASTRO account with this email. Sign in with your email and password instead.";
  }
  if (code === "auth/network-request-failed") return "No connection. Check your internet and try again.";
  if (code === "auth/operation-not-allowed") return "This sign-in option isn't turned on yet. Please use email for now.";
  if (code === "auth/user-disabled") return "This account has been disabled. Contact support for help.";
  return e?.message && !String(e.message).startsWith("Firebase")
    ? String(e.message)
    : "Couldn't sign you in. Please try again.";
}
