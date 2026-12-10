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
import { DocumentReference, FieldValue, getFirestore, QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { randomUUID } from "crypto";
import { getAuth } from "firebase-admin/auth";
import { findBadWord, maskBadWords } from "./contentFilter";
import { UI_STRINGS } from "./i18nStrings";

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

// ---------------------------------------------------------------------------
// App-wide AI spending cap. GASTRO's Google Cloud budget is $10/month, so AI
// may spend at most ~30 cents a day across ALL users (about $9/month worst
// case, leaving room for storage and the database). Costs are conservative
// estimates in tenths of a cent. Once today's budget is used, AI features
// pause until midnight UTC; nothing else in the app is affected.
const DAILY_AI_BUDGET = 300; // tenths of a cent = $0.30/day
export const AI_COST = { image: 40, text: 2, translateBatch: 3 } as const;

/** Reserves `cost` from today's budget; false means "budget used up, skip". */
async function spendAi(cost: number, what: string): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const ref = db.collection(AI_USAGE_COLLECTION).doc(`_global_${day}`);
  const ok = await db.runTransaction(async (tx) => {
    const spent = ((await tx.get(ref)).data()?.spent as number) || 0;
    if (spent + cost > DAILY_AI_BUDGET) return false;
    tx.set(ref, { day, spent: spent + cost, expiresAt: Timestamp.fromMillis(Date.now() + 7 * 86400000) }, { merge: true });
    return true;
  });
  if (!ok) logger.warn("Daily AI budget reached", { what, day });
  return ok;
}

/** Gives back a reservation when Google refused the call (refusals aren't billed). */
async function refundAi(cost: number) {
  const day = new Date().toISOString().slice(0, 10);
  await db
    .collection(AI_USAGE_COLLECTION)
    .doc(`_global_${day}`)
    .set({ spent: FieldValue.increment(-cost) }, { merge: true })
    .catch(() => {});
}

/** Peek without reserving, so background jobs can skip quietly. */
async function aiBudgetLeft(cost: number) {
  const day = new Date().toISOString().slice(0, 10);
  const snap = await db.collection(AI_USAGE_COLLECTION).doc(`_global_${day}`).get();
  return ((snap.data()?.spent as number) || 0) + cost <= DAILY_AI_BUDGET;
}

async function spendAiOrThrow(cost: number, what: string) {
  if (!(await spendAi(cost, what))) {
    throw new HttpsError("resource-exhausted", "GASTRO's AI kitchen is resting for today. Please try again tomorrow.");
  }
}

async function accessToken() {
  const res = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } }
  );
  if (!res.ok) throw new Error(`metadata token ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

const LANG_NAMES: Record<string, string> = { es: "Spanish", tl: "Tagalog (Filipino)", vi: "Vietnamese" };
const languageNote = (lang: unknown) =>
  typeof lang === "string" && LANG_NAMES[lang] ? `\n\nWrite the whole recipe in ${LANG_NAMES[lang]}.` : "";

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

  await spendAiOrThrow(AI_COST.text, "generateRecipe");
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${GEMINI_MODEL}:generateContent`;

  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: prompt + languageNote(req.data?.lang) }] }],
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

// ------------------------------------------------------------ AI photos
// Every recipe gets a photo: if the cook doesn't add one, Gemini's image model
// ("Nano Banana") makes a realistic food photo. Imagen was retired in 2026.
const IMAGE_MODELS = ["gemini-3.1-flash-image", "gemini-2.5-flash-image"];
const PHOTO_DAILY_LIMIT = 15;
const MAX_PHOTO_ATTEMPTS = 6;
const PHOTO_RETRY_AFTER_MS = 6 * 3600000; // failed photos retry on the 6-hourly backfill

function photoPrompt(title: string, description = "", ingredients: string[] = []) {
  const keyIngredients = ingredients.slice(0, 8).join(", ");
  return [
    `A mouth-watering, realistic food photograph of "${title}".`,
    description ? `The dish: ${description}` : "",
    keyIngredients ? `Made with: ${keyIngredients}.` : "",
    "Plated beautifully on a ceramic dish on a dark wooden table, soft natural window light,",
    "shallow depth of field, shot from a 45-degree angle, appetizing and true to the recipe.",
    "No text, no words, no watermark, no logos, no people, no hands.",
  ]
    .filter(Boolean)
    .join(" ");
}

async function generateFoodImage(prompt: string): Promise<{ data: Buffer; mimeType: string }> {
  if (!(await spendAi(AI_COST.image, "image"))) throw new Error("daily AI budget reached");
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const token = await accessToken();
  let lastError = "";
  let billed = false;
  for (const model of IMAGE_MODELS) {
    const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${model}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3" } },
      }),
    });
    if (!res.ok) {
      lastError = `${model} ${res.status}: ${(await res.text()).slice(0, 500)}`;
      logger.warn("Image model failed", { lastError });
      continue;
    }
    billed = true;
    const body: any = await res.json();
    const part = (body?.candidates?.[0]?.content?.parts || []).find((p: any) => p.inlineData?.data);
    if (part) {
      return { data: Buffer.from(part.inlineData.data, "base64"), mimeType: part.inlineData.mimeType || "image/png" };
    }
    lastError = `${model}: no image in response (${body?.candidates?.[0]?.finishReason || "unknown"})`;
    logger.warn("Image model returned no image", { lastError });
  }
  if (!billed) await refundAi(AI_COST.image);
  throw new Error(lastError || "No image model available");
}

/** Saves to Storage and returns a long-lived download URL (same form the app uses). */
async function savePhoto(img: { data: Buffer; mimeType: string }, path: string) {
  const bucket = getStorage().bucket();
  const token = randomUUID();
  const file = bucket.file(path);
  await file.save(img.data, {
    resumable: false,
    metadata: {
      contentType: img.mimeType,
      cacheControl: "public, max-age=31536000",
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

// Only real web URLs count; a "file://" path from someone's phone is a broken photo.
const hasPhoto = (r: any) => typeof r?.imageUrl === "string" && /^https?:\/\//.test(r.imageUrl.trim());
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

/** Claims a recipe (so two workers don't both pay for an image), then adds a photo. */
async function addPhotoToRecipe(recipeId: string) {
  const ref = db.collection("recipes").doc(recipeId);
  // Out of AI budget today: try again later without using up an attempt.
  if (!(await aiBudgetLeft(AI_COST.image))) return false;
  const claimed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const r = snap.data();
    if (!r || hasPhoto(r) || r.photoStatus === "generating") return null;
    if ((r.photoAttempts || 0) >= MAX_PHOTO_ATTEMPTS) return null;
    tx.update(ref, { photoStatus: "generating", photoAttempts: (r.photoAttempts || 0) + 1 });
    return r;
  });
  if (!claimed) return false;

  try {
    const ingredients = Array.isArray(claimed.ingredients) ? claimed.ingredients.map(String) : [];
    const img = await generateFoodImage(
      photoPrompt(String(claimed.title || "a home-cooked dish"), String(claimed.description || ""), ingredients)
    );
    const ext = img.mimeType.includes("jpeg") ? "jpg" : "png";
    const url = await savePhoto(img, `recipeImages/${claimed.userId || "system"}/ai-${recipeId}-${Date.now()}.${ext}`);
    // Don't overwrite a photo the cook added while we were generating.
    await db.runTransaction(async (tx) => {
      const r = (await tx.get(ref)).data();
      if (!r) return;
      if (hasPhoto(r)) tx.update(ref, { photoStatus: "done" });
      else tx.update(ref, { imageUrl: url, aiPhoto: true, photoStatus: "done" });
    });
    return true;
  } catch (err) {
    logger.error("Recipe photo failed", { recipeId, err: String(err) });
    await ref.update({ photoStatus: "failed", photoFailedAt: Date.now() }).catch(() => {});
    return false;
  }
}

// New or edited recipe without a photo → make one.
export const autoRecipePhoto = onDocumentWritten(
  { document: "recipes/{recipeId}", timeoutSeconds: 120, memory: "512MiB" },
  async (event) => {
    const after = event.data?.after.data();
    if (!after || hasPhoto(after)) return;
    // "failed" is retried slowly by the backfill, not in a tight loop here.
    if (after.photoStatus === "generating" || after.photoStatus === "failed") return;
    if ((after.photoAttempts || 0) >= MAX_PHOTO_ATTEMPTS) return;
    await addPhotoToRecipe(event.params.recipeId);
  }
);

// Backfill recipes created before photos were automatic, and retry failures.
export const backfillRecipePhotos = onSchedule(
  { schedule: "every 6 hours", timeoutSeconds: 540, memory: "512MiB" },
  async () => {
    const snap = await db
      .collection("recipes")
      .select("imageUrl", "photoStatus", "photoAttempts", "photoFailedAt")
      .get();
    const now = Date.now();
    const todo = snap.docs.filter((d) => {
      const r = d.data();
      if (hasPhoto(r) || r.photoStatus === "generating") return false;
      if ((r.photoAttempts || 0) >= MAX_PHOTO_ATTEMPTS) return false;
      return r.photoStatus !== "failed" || now - (r.photoFailedAt || 0) > PHOTO_RETRY_AFTER_MS;
    });
    const started = Date.now();
    let done = 0;
    for (const d of todo) {
      if (Date.now() - started > 480000) break; // stay inside the timeout
      if (await addPhotoToRecipe(d.id)) done++;
      await sleep(4000); // gentle pace: the image API rate-limits bursts
    }
    logger.info("Recipe photo backfill", { missing: todo.length, added: done });
  }
);

// Create tab: preview a photo for an AI recipe before it's saved.
export const generateRecipePhoto = onCall(
  { maxInstances: 10, timeoutSeconds: 120, memory: "512MiB" },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in to generate photos.");
    const title = String(req.data?.title || "").trim().slice(0, 120);
    if (title.length < 2) throw new HttpsError("invalid-argument", "Add a recipe title first.");
    const description = String(req.data?.description || "").trim().slice(0, 400);
    const ingredients = (Array.isArray(req.data?.ingredients) ? req.data.ingredients : [])
      .map((s: unknown) => String(s).slice(0, 80))
      .slice(0, 12);

    const day = new Date().toISOString().slice(0, 10);
    const usageRef = db.collection(AI_USAGE_COLLECTION).doc(`${uid}_${day}_photo`);
    const used = await db.runTransaction(async (tx) => {
      const n = ((await tx.get(usageRef)).data()?.count as number) || 0;
      if (n >= PHOTO_DAILY_LIMIT) return n;
      tx.set(usageRef, { uid, day, count: n + 1, expiresAt: Timestamp.fromMillis(Date.now() + 3 * 86400000) });
      return n;
    });
    if (used >= PHOTO_DAILY_LIMIT) {
      throw new HttpsError("resource-exhausted", "You've made all your AI photos for today. Try again tomorrow.");
    }

    try {
      const img = await generateFoodImage(photoPrompt(title, description, ingredients));
      const ext = img.mimeType.includes("jpeg") ? "jpg" : "png";
      const imageUrl = await savePhoto(img, `recipeImages/${uid}/ai-preview-${Date.now()}.${ext}`);
      return { imageUrl, remaining: PHOTO_DAILY_LIMIT - used - 1 };
    } catch (err) {
      logger.error("Photo preview failed", { err: String(err) });
      if (String(err).includes("daily AI budget")) {
        throw new HttpsError("resource-exhausted", "GASTRO's AI kitchen is resting for today. Please try again tomorrow.");
      }
      throw new HttpsError("internal", "Couldn't create a photo right now. We'll add one when you save.");
    }
  }
);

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

    // Read the chef's recipes directly (an equality filter needs no composite
    // index; the old sum() aggregate did, and failed for everyone).
    const [mine, lessons] = await Promise.all([
      db.collection("recipes").where("userId", "==", uid).select("isPublic", "favoriteCount").get(),
      userRef.collection("progress").count().get(),
    ]);
    const stats = {
      recipes: mine.docs.filter((d) => d.get("isPublic") === true).length,
      saves: mine.docs.reduce((n, d) => n + Math.max(0, Number(d.get("favoriteCount")) || 0), 0),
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
  const isGroup = threadId.startsWith("g-");
  let recipients: string[];
  let groupName = "";
  if (isGroup) {
    const chat = (await db.collection("chats").doc(threadId).get()).data() || {};
    recipients = ((chat.participants as string[]) || []).filter((u) => u && u !== sender);
    groupName = String(chat.name || "Group");
  } else {
    recipients = threadId.split("_").filter((u) => u && u !== sender);
  }
  const name = await displayName(sender);
  const text = maskBadWords(String(data?.text || "").trim());
  const body = clip(text || "Sent you a message", 140);
  await Promise.all(
    recipients.map(async (to) => {
      if (await hasBlocked(to, sender)) return;
      await sendPush(to, {
        title: isGroup ? groupName : name,
        body: isGroup ? `${name.split(" ")[0]}: ${body}` : body,
        url: `/chat/${threadId}`,
      });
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

// --------------------------------------------------------- Unique names
// Every chef name is reserved in usernames/{key} (key = lowercase, single
// spaces), so no two people can share one. Only this code writes names.
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

function cleanName(raw: unknown) {
  const name = String(raw || "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 30) {
    throw new HttpsError("invalid-argument", "Names need 2 to 30 characters.");
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .'_-]*$/u.test(name)) {
    throw new HttpsError("invalid-argument", "Use letters, numbers, spaces, dots, dashes or apostrophes.");
  }
  if (findBadWord(name)) {
    throw new HttpsError("invalid-argument", "Let's keep GASTRO kitchen-friendly. Please choose a different name.");
  }
  return name;
}

/** Reserves `name` for `uid` (releasing their old one) and returns the name stored. */
async function reserveName(uid: string, name: string, autoSuffix: boolean) {
  const userRef = db.collection("users").doc(uid);
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = attempt === 0 ? name : `${name.slice(0, 25)} ${Math.floor(100 + Math.random() * 900)}`;
    const key = nameKey(candidate);
    const claimed = await db.runTransaction(async (tx) => {
      const ref = db.collection("usernames").doc(key);
      const [taken, user] = await Promise.all([tx.get(ref), tx.get(userRef)]);
      if (taken.exists && taken.get("uid") !== uid) return false;
      const oldKey = user.get("displayNameLower") as string | undefined;
      if (oldKey && oldKey !== key) {
        const oldRef = db.collection("usernames").doc(oldKey);
        const old = await tx.get(oldRef);
        if (old.exists && old.get("uid") === uid) tx.delete(oldRef);
      }
      tx.set(ref, { uid, name: candidate, at: Timestamp.now() });
      tx.set(
        userRef,
        { displayName: candidate, displayNameLower: key, nameNeedsUpdate: FieldValue.delete() },
        { merge: true }
      );
      return true;
    });
    if (claimed) {
      await getAuth().updateUser(uid, { displayName: candidate }).catch(() => {});
      return candidate;
    }
    if (!autoSuffix) {
      throw new HttpsError("already-exists", `"${candidate}" is taken. Try adding a last initial or a nickname.`);
    }
  }
  throw new HttpsError("resource-exhausted", "Couldn't find a free name. Please try another.");
}

export const claimDisplayName = onCall({ maxInstances: 10 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");
  const name = cleanName(req.data?.name);
  const stored = await reserveName(uid, name, req.data?.autoSuffix === true);
  return { name: stored };
});

// Nightly: reserve names chosen before this existed. The earliest member keeps
// a shared name; later ones get a number and are asked in the app to pick a new one.
const joinedAt = (d: QueryDocumentSnapshot) => {
  const v = d.get("createdAt");
  if (v?.toMillis) return v.toMillis();
  const t = Date.parse(String(v || ""));
  return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER;
};

export const reconcileNames = onSchedule(
  { schedule: "every day 03:15", timeZone: "America/Los_Angeles", timeoutSeconds: 300 },
  async () => {
    const users = await db.collection("users").get();
    const sorted = users.docs
      .filter((d) => typeof d.get("displayName") === "string" && d.get("displayName").trim())
      .sort((a, b) => joinedAt(a) - joinedAt(b));
    let renamed = 0;
    for (const d of sorted) {
      const name = String(d.get("displayName")).trim().replace(/\s+/g, " ");
      const key = nameKey(name);
      const owner = await db.collection("usernames").doc(key).get();
      if (owner.exists && owner.get("uid") === d.id) continue;
      const clean = !findBadWord(name) && name.length >= 2;
      if (!owner.exists && clean) {
        await reserveName(d.id, name, false).catch(() => {});
        continue;
      }
      // Taken by someone who joined earlier, or not kitchen-friendly.
      const base = clean ? name : "Chef";
      await reserveName(d.id, base, true)
        .then(() => d.ref.set({ nameNeedsUpdate: true }, { merge: true }))
        .then(() => renamed++)
        .catch((err) => logger.warn("Name reconcile failed", { uid: d.id, err: String(err) }));
    }
    logger.info("Names reconciled", { users: sorted.length, renamed });
  }
);

// ------------------------------------------------------ Content safety
// Public recipes with slurs or crude language are made private and flagged.
export const moderateRecipe = onDocumentWritten("recipes/{recipeId}", async (event) => {
  const after = event.data?.after.data();
  if (!after || after.isPublic !== true) return;
  const text = [
    after.title,
    after.description,
    Array.isArray(after.ingredients) ? after.ingredients.join(" ") : after.ingredients,
    after.instructions,
    after.createdBy,
  ]
    .filter(Boolean)
    .join(" \n ");
  const term = findBadWord(text);
  if (!term) return;
  logger.warn("Recipe hidden by content filter", { recipeId: event.params.recipeId, term });
  await event.data!.after.ref.update({
    isPublic: false,
    moderation: { flagged: true, reason: "language", at: Timestamp.now() },
  });
});

// Group names and profile text are cleaned the same way.
export const moderateGroupName = onDocumentWritten("chats/{threadId}", async (event) => {
  const after = event.data?.after.data();
  if (!after?.isGroup || !after.name || !findBadWord(String(after.name))) return;
  await event.data!.after.ref.update({ name: "Kitchen Crew" });
});

export const moderateProfile = onDocumentWritten("users/{uid}", async (event) => {
  const after = event.data?.after.data();
  if (!after) return;
  const fix: Record<string, any> = {};
  for (const field of ["headline", "bio", "cuisines", "location"]) {
    if (typeof after[field] === "string" && findBadWord(after[field])) fix[field] = "";
  }
  if (Object.keys(fix).length) await event.data!.after.ref.update(fix);
});

// ------------------------------------------------------------ Translation
// Translates a recipe into the reader's app language with Gemini. GASTRO
// recipes are cached in recipes/{id}/translations/{lang}; Spoonacular
// recipes are sent inline and not stored.
const TRANSLATE_DAILY_LIMIT = 40;
const TRANSLATION_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    ingredients: { type: "ARRAY", items: { type: "STRING" } },
    instructions: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["title", "ingredients", "instructions"],
};

const toLines = (v: unknown) =>
  (Array.isArray(v) ? v.map(String) : String(v || "").split("\n"))
    .map((s) => s.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 60)
    .map((s) => s.slice(0, 500));

export const translateRecipe = onCall({ maxInstances: 10, timeoutSeconds: 60 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to translate recipes.");
  const lang = String(req.data?.lang || "");
  if (!LANG_NAMES[lang]) throw new HttpsError("invalid-argument", "That language isn't supported yet.");

  // Source: a GASTRO recipe the caller can read, or recipe text sent inline.
  const recipeId = typeof req.data?.recipeId === "string" ? req.data.recipeId : "";
  let source: { title: string; ingredients: string[]; instructions: string[] };
  let cacheRef: DocumentReference | null = null;
  let version = 0;
  if (recipeId) {
    const snap = await db.collection("recipes").doc(recipeId).get();
    const r = snap.data();
    if (!r || (r.isPublic !== true && r.userId !== uid)) throw new HttpsError("not-found", "Recipe not found.");
    version = r.updatedAt?.toMillis?.() || r.createdAt?.toMillis?.() || 0;
    cacheRef = snap.ref.collection("translations").doc(lang);
    const cached = (await cacheRef.get()).data();
    if (cached && cached.version === version) {
      return { title: cached.title, ingredients: cached.ingredients, instructions: cached.instructions };
    }
    source = { title: String(r.title || ""), ingredients: toLines(r.ingredients), instructions: toLines(r.instructions) };
  } else {
    source = {
      title: String(req.data?.title || "").slice(0, 200),
      ingredients: toLines(req.data?.ingredients),
      instructions: toLines(req.data?.instructions),
    };
    if (!source.title) throw new HttpsError("invalid-argument", "Nothing to translate.");
  }

  const day = new Date().toISOString().slice(0, 10);
  const usageRef = db.collection(AI_USAGE_COLLECTION).doc(`${uid}_${day}_translate`);
  const used = await db.runTransaction(async (tx) => {
    const n = ((await tx.get(usageRef)).data()?.count as number) || 0;
    if (n < TRANSLATE_DAILY_LIMIT) {
      tx.set(usageRef, { uid, day, count: n + 1, expiresAt: Timestamp.fromMillis(Date.now() + 3 * 86400000) });
    }
    return n;
  });
  if (used >= TRANSLATE_DAILY_LIMIT) {
    throw new HttpsError("resource-exhausted", "You've reached today's translation limit. Try again tomorrow.");
  }

  await spendAiOrThrow(AI_COST.text, "translateRecipe");
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: `Translate this recipe into ${LANG_NAMES[lang]} for home cooks. Keep every quantity, unit, temperature and time exactly. Keep dish names that have no common translation (e.g. kare-kare, pozole) as they are. Return the same number of ingredients and steps.`,
          },
        ],
      },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(source) }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
        responseSchema: TRANSLATION_SCHEMA,
      },
    }),
  }).catch(() => null);
  if (!res || !res.ok) {
    logger.error("Translate failed", { status: res?.status });
    throw new HttpsError("unavailable", "Couldn't translate right now. Please try again.");
  }
  const body: any = await res.json();
  let out: { title: string; ingredients: string[]; instructions: string[] };
  try {
    out = JSON.parse(body?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "{}");
  } catch {
    throw new HttpsError("internal", "Couldn't translate right now. Please try again.");
  }
  if (!out.title || !Array.isArray(out.ingredients) || !Array.isArray(out.instructions)) {
    throw new HttpsError("internal", "Couldn't translate right now. Please try again.");
  }
  if (cacheRef) await cacheRef.set({ ...out, version, at: Timestamp.now() }).catch(() => {});
  return out;
});

// ------------------------------------------------------- App translations
// Translates every UI string (functions/src/i18nStrings.ts, generated by
// scripts/i18n-manifest.py) into each app language and stores the result in
// i18n/{lang} as two aligned arrays. Only new or changed strings are sent to
// Gemini, so re-runs are cheap. Runs every 6 hours; force-run after deploys.
const APP_LANGS = Object.keys(LANG_NAMES);

async function translateBatch(lang: string, batch: string[]): Promise<string[] | null> {
  if (!(await spendAi(AI_COST.translateBatch, "translations"))) return null;
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text:
              `You translate the interface of GASTRO, a friendly home-cooking app, into ${LANG_NAMES[lang]}. ` +
              "Return a JSON array with exactly one translation per input string, in the same order. " +
              "Keep it natural and short, as a native app would say it; use the informal 'you'. " +
              "Never translate: GASTRO, Masterclass, Spoonacular, Instagram, YouTube, Apple, Google, TestFlight. " +
              "Keep placeholders like {name} or {lang}, emoji, punctuation, numbers, units and arrows exactly. " +
              "Dish names without a common translation stay as they are.",
          },
        ],
      },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(batch) }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: { type: "ARRAY", items: { type: "STRING" } },
      },
    }),
  }).catch(() => null);
  if (!res || !res.ok) {
    if (res && (res.status === 403 || res.status === 429)) await refundAi(AI_COST.translateBatch);
    logger.warn("UI translation batch failed", { lang, status: res?.status });
    return null;
  }
  try {
    const body: any = await res.json();
    const out = JSON.parse(body?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "[]");
    return Array.isArray(out) && out.length === batch.length ? out.map(String) : null;
  } catch {
    return null;
  }
}

async function buildLanguage(lang: string) {
  const ref = db.collection("i18n").doc(lang);
  const prev = (await ref.get()).data() || {};
  const known = new Map<string, string>();
  (prev.src || []).forEach((k: string, i: number) => prev.dst?.[i] && known.set(k, prev.dst[i]));
  const missing = UI_STRINGS.filter((s) => !known.has(s));
  for (let i = 0; i < missing.length; i += 60) {
    const batch = missing.slice(i, i + 60);
    let out = await translateBatch(lang, batch);
    if (!out) out = await translateBatch(lang, batch); // one retry
    if (out) batch.forEach((s, j) => known.set(s, out![j]));
  }
  const src = UI_STRINGS.filter((s) => known.has(s));
  await ref.set({ src, dst: src.map((s) => known.get(s)), total: UI_STRINGS.length, at: Timestamp.now() });
  return { lang, translated: src.length, total: UI_STRINGS.length, added: missing.length };
}

export const buildTranslations = onSchedule(
  { schedule: "every 6 hours", timeoutSeconds: 1800, memory: "512MiB" },
  async () => {
    const results = await Promise.all(APP_LANGS.map(buildLanguage));
    logger.info("UI translations", { results });
  }
);

// Leaderboard screen: recount the viewer's points on open so they're never stale.
export const refreshMyStats = onCall({ maxInstances: 10 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");
  await recomputeStats(uid);
  return { ok: true };
});
