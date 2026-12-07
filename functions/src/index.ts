import { onCall, HttpsError } from "firebase-functions/v2/https";
import {
  onDocumentCreated,
  onDocumentCreatedWithAuthContext,
  onDocumentDeleted,
  onDocumentWritten,
} from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { initializeApp } from "firebase-admin/app";
import { AggregateField, FieldValue, getFirestore, QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";

initializeApp();
const db = getFirestore();

// Set with: npx firebase-tools functions:secrets:set SPOONACULAR_KEY
const SPOONACULAR_KEY = defineSecret("SPOONACULAR_KEY");
const BASE = "https://api.spoonacular.com";

// Spoonacular's terms allow caching responses for up to 1 hour.
const CACHE_TTL_MS = 60 * 60 * 1000;
// Server-side only: client access is denied by the catch-all Firestore rule.
const CACHE_COLLECTION = "spoonacularCache";

const MAX_RESULTS = 10;

// Pasting a key into a terminal can add stray whitespace or line breaks.
const apiKey = () => SPOONACULAR_KEY.value().trim();

function cacheKey(path: string, params: URLSearchParams) {
  const sorted = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  // Firestore doc IDs can't contain "/", so encode the whole request string.
  return encodeURIComponent(path + "?" + new URLSearchParams(sorted)).slice(0, 1400);
}

async function readCache(key: string) {
  try {
    const snap = await db.collection(CACHE_COLLECTION).doc(key).get();
    const entry = snap.data();
    if (entry && entry.expiresAt?.toMillis() > Date.now()) return entry.data;
  } catch (err) {
    logger.warn("Cache read failed", { err: String(err) });
  }
  return null;
}

async function writeCache(key: string, path: string, data: unknown) {
  try {
    await db.collection(CACHE_COLLECTION).doc(key).set({
      path,
      data,
      createdAt: Timestamp.now(),
      // A Firestore TTL policy on this field deletes expired entries automatically.
      expiresAt: Timestamp.fromMillis(Date.now() + CACHE_TTL_MS),
    });
  } catch (err) {
    // Caching is best-effort; never fail the request over it.
    logger.warn("Cache write failed", { err: String(err) });
  }
}

async function callSpoonacular(path: string, params: URLSearchParams) {
  const key = cacheKey(path, params);
  const cached = await readCache(key);
  if (cached) return cached;

  const url = new URLSearchParams(params);
  url.set("apiKey", apiKey());
  const r = await fetch(`${BASE}${path}?${url}`);

  if (r.ok) {
    const data = await r.json();
    await writeCache(key, path, data);
    return data;
  }

  // Log Spoonacular's own message (never the key) so failures are diagnosable.
  const body = (await r.text()).slice(0, 300);
  logger.error("Spoonacular request failed", { path, status: r.status, body });

  if (r.status === 401) {
    throw new HttpsError("failed-precondition", "Recipe search is misconfigured (invalid API key).");
  }
  if (r.status === 402 || r.status === 429) {
    throw new HttpsError("resource-exhausted", "Recipe search has hit its daily limit. Try again later.");
  }
  throw new HttpsError("unavailable", `Recipe search is unavailable (upstream ${r.status}).`);
}

export const spoonacularSearch = onCall(
  { secrets: [SPOONACULAR_KEY], maxInstances: 10 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in required.");

    const query = String(req.data?.query ?? "").trim().toLowerCase();
    if (!query) throw new HttpsError("invalid-argument", "Missing query.");
    const offset = Math.max(0, Math.min(900, Number(req.data?.offset) || 0));
    const number = Math.max(1, Math.min(MAX_RESULTS, Number(req.data?.number) || MAX_RESULTS));

    // Normalised params so identical searches share a cache entry.
    // fillIngredients is deliberately not forwarded: the list cards don't use it,
    // and full ingredients come from spoonacularRecipe when a recipe is opened.
    const params = new URLSearchParams({
      query,
      number: String(number),
      offset: String(offset),
      addRecipeInformation: "true",
    });
    const type = String(req.data?.type ?? "").trim().toLowerCase();
    if (type) params.set("type", type);

    return callSpoonacular("/recipes/complexSearch", params);
  }
);

export const spoonacularRecipe = onCall(
  { secrets: [SPOONACULAR_KEY], maxInstances: 10 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in required.");
    const id = String(req.data?.id ?? "");
    if (!/^\d+$/.test(id)) throw new HttpsError("invalid-argument", "Bad id.");
    return callSpoonacular(`/recipes/${id}/information`, new URLSearchParams());
  }
);

// ---------------------------------------------------------------------------
// Favorite counts
// Keeps recipes/{id}.favoriteCount in step with users/{uid}/favorites/{id} so
// the app can rank trending recipes and featured chefs. Spoonacular favourites
// (numeric ids) have no recipe doc and are skipped.
// ---------------------------------------------------------------------------
async function bumpFavoriteCount(recipeId: string, delta: number) {
  if (!/^[A-Za-z0-9]{15,}$/.test(recipeId)) return;
  const ref = db.collection("recipes").doc(recipeId);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const current = Number(snap.get("favoriteCount")) || 0;
      tx.update(ref, { favoriteCount: Math.max(0, current + delta) });
    });
  } catch (err) {
    logger.warn("favoriteCount update failed", { recipeId, delta, err: String(err) });
  }
}

export const onFavoriteAdded = onDocumentCreated("users/{uid}/favorites/{recipeId}", (event) =>
  bumpFavoriteCount(event.params.recipeId, 1)
);

export const onFavoriteRemoved = onDocumentDeleted("users/{uid}/favorites/{recipeId}", (event) =>
  bumpFavoriteCount(event.params.recipeId, -1)
);

// ---------------------------------------------------------------- AI recipes
// Gemini on Vertex AI, called with the function's own service account, so no
// API key is needed. Billed to the project's Blaze plan.
const GEMINI_MODEL = "gemini-3.5-flash";
const AI_DAILY_LIMIT = 15;
const AI_USAGE_COLLECTION = "aiUsage"; // server-only (catch-all rule denies clients)

async function accessToken() {
  const res = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } }
  );
  if (!res.ok) throw new Error(`metadata token ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

const RECIPE_SCHEMA = {
  type: "OBJECT",
  properties: {
    refused: { type: "BOOLEAN" },
    title: { type: "STRING" },
    description: { type: "STRING" },
    ingredients: { type: "ARRAY", items: { type: "STRING" } },
    instructions: { type: "ARRAY", items: { type: "STRING" } },
    prepTimeMinutes: { type: "INTEGER" },
    servings: { type: "INTEGER" },
  },
  required: ["refused", "title", "ingredients", "instructions", "prepTimeMinutes", "servings"],
};

const SYSTEM_PROMPT = `You are GASTRO's recipe developer. Turn the cook's request into one complete, tested-style home recipe.
Rules:
- Ingredients: one per item, with quantities in US units and metric in parentheses where useful (e.g. "2 cups (480 ml) chicken stock").
- Instructions: clear numbered-style steps without the numbers, each one action, with times, temperatures (°F and °C) and doneness cues.
- Respect any dietary needs, allergies, equipment, time limits or ingredients the cook mentions.
- prepTimeMinutes is total active plus cooking time. servings is a whole number.
- Use safe food-handling temperatures for meat, poultry, fish and eggs.
- If the request is not about food or cooking, or asks for something unsafe or inedible, set refused to true and leave the other fields minimal.`;

export const generateRecipe = onCall({ maxInstances: 10, timeoutSeconds: 60 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to use the recipe generator.");

  const prompt = String(req.data?.prompt || "").trim().slice(0, 600);
  if (prompt.length < 3) throw new HttpsError("invalid-argument", "Describe the dish you want.");

  // Per-user daily limit keeps costs predictable.
  const day = new Date().toISOString().slice(0, 10);
  const usageRef = db.collection(AI_USAGE_COLLECTION).doc(`${uid}_${day}`);
  const used = await db.runTransaction(async (tx) => {
    const n = ((await tx.get(usageRef)).data()?.count as number) || 0;
    if (n >= AI_DAILY_LIMIT) return n;
    tx.set(usageRef, { uid, day, count: n + 1, expiresAt: Timestamp.fromMillis(Date.now() + 3 * 86400000) });
    return n;
  });
  if (used >= AI_DAILY_LIMIT) {
    throw new HttpsError("resource-exhausted", `You've used all ${AI_DAILY_LIMIT} AI recipes for today. Try again tomorrow.`);
  }

  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${GEMINI_MODEL}:generateContent`;

  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 4096,
          responseMimeType: "application/json",
          responseSchema: RECIPE_SCHEMA,
        },
      }),
    });
  } catch (err) {
    logger.error("Gemini request failed", { err: String(err) });
    throw new HttpsError("unavailable", "The recipe generator is unavailable. Please try again.");
  }

  if (!res.ok) {
    logger.error("Gemini error", { status: res.status, body: (await res.text()).slice(0, 2000) });
    throw new HttpsError("internal", "The recipe generator couldn't create a recipe. Please try again.");
  }

  const body: any = await res.json();
  const text = body?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  let recipe: any;
  try {
    recipe = JSON.parse(text);
  } catch {
    logger.error("Gemini returned non-JSON", { text: text.slice(0, 500) });
    throw new HttpsError("internal", "The recipe generator returned something unexpected. Please try again.");
  }
  if (recipe.refused) {
    throw new HttpsError("failed-precondition", "That doesn't look like a recipe request. Try describing a dish.");
  }

  const strList = (v: unknown, max: number) =>
    (Array.isArray(v) ? v : []).map((s) => String(s).trim()).filter(Boolean).slice(0, max);

  return {
    title: String(recipe.title || "").slice(0, 120),
    description: String(recipe.description || "").slice(0, 400),
    ingredients: strList(recipe.ingredients, 40),
    instructions: strList(recipe.instructions, 30),
    prepTimeMinutes: Math.max(0, Math.min(1440, Number(recipe.prepTimeMinutes) || 0)),
    servings: Math.max(1, Math.min(50, Number(recipe.servings) || 1)),
    remaining: AI_DAILY_LIMIT - used - 1,
  };
});

// ------------------------------------------------------------ Leaderboard
// Contribution points live on users/{uid}: points + stats {recipes, saves,
// lessons}. Always recomputed from source data (never incremented), so they
// can't drift. Clients can read them but Firestore rules block writes.
const POINTS = { recipe: 10, save: 5, lesson: 3 };

async function recomputeStats(uid: string) {
  if (!uid) return;
  const userRef = db.collection("users").doc(uid);
  try {
    const user = await userRef.get();
    if (!user.exists) return; // deleted account: don't resurrect the doc

    const mine = db.collection("recipes").where("userId", "==", uid);
    const [shared, saves, lessons] = await Promise.all([
      mine.where("isPublic", "==", true).count().get(),
      mine.aggregate({ total: AggregateField.sum("favoriteCount") }).get(),
      userRef.collection("progress").count().get(),
    ]);
    const stats = {
      recipes: shared.data().count,
      saves: Math.max(0, Number(saves.data().total) || 0),
      lessons: lessons.data().count,
    };
    const points = stats.recipes * POINTS.recipe + stats.saves * POINTS.save + stats.lessons * POINTS.lesson;

    const prev = user.data() || {};
    const same =
      prev.points === points &&
      prev.stats?.recipes === stats.recipes &&
      prev.stats?.saves === stats.saves &&
      prev.stats?.lessons === stats.lessons;
    if (!same) await userRef.update({ points, stats, statsUpdatedAt: Timestamp.now() });
  } catch (err) {
    logger.warn("recomputeStats failed", { uid, err: String(err) });
  }
}

// Recipe created/edited/deleted (also fires when favoriteCount changes).
export const onRecipeWritten = onDocumentWritten("recipes/{recipeId}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  const changed =
    !before ||
    !after ||
    before.isPublic !== after.isPublic ||
    before.userId !== after.userId ||
    (before.favoriteCount || 0) !== (after.favoriteCount || 0);
  if (!changed) return;
  const uids = new Set([before?.userId, after?.userId].filter(Boolean) as string[]);
  await Promise.all([...uids].map(recomputeStats));
});

export const onLessonProgress = onDocumentWritten("users/{uid}/progress/{lessonId}", (event) =>
  recomputeStats(event.params.uid)
);

// Nightly safety net + backfill for chefs who contributed before v2.
export const recomputeAllStats = onSchedule(
  { schedule: "every day 03:30", timeZone: "America/Los_Angeles", timeoutSeconds: 540 },
  async () => {
    let last: QueryDocumentSnapshot | undefined;
    let n = 0;
    for (;;) {
      let q = db.collection("users").orderBy("__name__").limit(200);
      if (last) q = q.startAfter(last);
      const page = await q.get();
      if (page.empty) break;
      for (const d of page.docs) await recomputeStats(d.id);
      n += page.size;
      last = page.docs[page.docs.length - 1];
    }
    logger.info("Recomputed leaderboard stats", { users: n });
  }
);

// ------------------------------------------------------- Push notifications
// Expo push tokens are stored in users/{uid}/private/push (owner-only).
type Push = { title: string; body: string; url?: string };

async function displayName(uid: string) {
  const snap = await db.collection("users").doc(uid).get().catch(() => null);
  return (snap?.get("displayName") as string) || "A cook";
}

async function sendPush(uid: string, msg: Push) {
  const ref = db.collection("users").doc(uid).collection("private").doc("push");
  const tokens = ((await ref.get().catch(() => null))?.get("tokens") as string[] | undefined) || [];
  const valid = tokens.filter((t) => typeof t === "string" && t.startsWith("ExponentPushToken"));
  if (!valid.length) return;

  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(
        valid.map((to) => ({
          to,
          title: msg.title,
          body: msg.body,
          sound: "default",
          data: msg.url ? { url: msg.url } : {},
        }))
      ),
    });
    const json: any = await res.json().catch(() => ({}));
    const tickets: any[] = Array.isArray(json?.data) ? json.data : [];
    // Forget tokens for uninstalled apps / revoked permission.
    const dead = valid.filter((_, i) => tickets[i]?.details?.error === "DeviceNotRegistered");
    if (dead.length) await ref.update({ tokens: FieldValue.arrayRemove(...dead) }).catch(() => {});
    if (!res.ok) logger.warn("Expo push failed", { status: res.status, body: JSON.stringify(json).slice(0, 500) });
  } catch (err) {
    logger.warn("Expo push error", { err: String(err) });
  }
}

async function hasBlocked(uid: string, otherUid: string) {
  const snap = await db.collection("users").doc(uid).collection("blocked").doc(otherUid).get().catch(() => null);
  return Boolean(snap?.exists);
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export const pushOnMessage = onDocumentCreated("chats/{threadId}/messages/{messageId}", async (event) => {
  const data = event.data?.data();
  const sender = data?.senderId as string | undefined;
  if (!sender) return;
  const { threadId } = event.params;
  const recipients = threadId.split("_").filter((u) => u && u !== sender);
  const name = await displayName(sender);
  const text = String(data?.text || "").trim();
  await Promise.all(
    recipients.map(async (to) => {
      if (await hasBlocked(to, sender)) return;
      await sendPush(to, { title: name, body: clip(text || "Sent you a message", 140), url: `/chat/${threadId}` });
    })
  );
});

export const pushOnFriendRequest = onDocumentCreated("users/{uid}/friendRequests/{fromUid}", async (event) => {
  const { uid, fromUid } = event.params;
  if (await hasBlocked(uid, fromUid)) return;
  const name = (event.data?.get("fromName") as string) || (await displayName(fromUid));
  await sendPush(uid, { title: "New friend request", body: `${name} wants to cook with you on GASTRO.`, url: "/messages" });
});

// Accepting writes into the requester's friends list, authored by the accepter.
export const pushOnFriendAccepted = onDocumentCreatedWithAuthContext(
  "users/{uid}/friends/{friendUid}",
  async (event) => {
    const { uid, friendUid } = event.params;
    if (event.authId !== friendUid) return;
    const name = (event.data?.get("displayName") as string) || (await displayName(friendUid));
    await sendPush(uid, { title: "Friend request accepted", body: `You and ${name} are now friends. Say hi!`, url: "/messages" });
  }
);

export const pushOnRecipeSaved = onDocumentCreated("users/{uid}/favorites/{recipeId}", async (event) => {
  const { uid, recipeId } = event.params;
  if (!/^[A-Za-z0-9]{15,}$/.test(recipeId)) return; // Spoonacular recipes have no author
  const recipe = await db.collection("recipes").doc(recipeId).get().catch(() => null);
  const author = recipe?.get("userId") as string | undefined;
  if (!author || author === uid || (await hasBlocked(author, uid))) return;
  const name = await displayName(uid);
  const title = clip(String(recipe?.get("title") || "your recipe"), 60);
  await sendPush(author, {
    title: "Your recipe got saved",
    body: `${name} saved “${title}”. +${POINTS.save} points!`,
    url: `/recipe/${recipeId}`,
  });
});
