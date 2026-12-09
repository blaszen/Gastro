import { getFunctions, httpsCallable } from "firebase/functions";
import { app } from "./firebase";
import { getLang } from "./i18n";

export type AiRecipe = {
  title: string;
  description: string;
  ingredients: string[];
  instructions: string[];
  prepTimeMinutes: number;
  servings: number;
  remaining: number;
};

const generateFn = httpsCallable<{ prompt: string; lang?: string }, AiRecipe>(getFunctions(app), "generateRecipe", {
  timeout: 70000,
});

export async function generateRecipe(prompt: string): Promise<AiRecipe> {
  try {
    // AI recipes come back in the app's language.
    const res = await generateFn({ prompt, lang: getLang() });
    return res.data;
  } catch (err: any) {
    // Callable errors carry a user-facing message from the server.
    const code = String(err?.code || "");
    if (code.includes("resource-exhausted") || code.includes("failed-precondition") || code.includes("invalid-argument")) {
      throw new Error(err.message);
    }
    throw new Error("The recipe generator couldn't create a recipe right now. Please try again.");
  }
}

export type RecipeTranslation = { title: string; ingredients: string[]; instructions: string[] };

const translateFn = httpsCallable<
  { recipeId?: string; title?: string; ingredients?: string[] | string; instructions?: string[] | string; lang: string },
  RecipeTranslation
>(getFunctions(app), "translateRecipe", { timeout: 70000 });

/** Translates a GASTRO recipe (by id) or any recipe text into `lang`. */
export async function translateRecipe(
  input: { recipeId?: string; title?: string; ingredients?: string[] | string; instructions?: string[] | string },
  lang: string
) {
  try {
    return (await translateFn({ ...input, lang })).data;
  } catch (err: any) {
    const code = String(err?.code || "");
    if (code.includes("resource-exhausted")) throw new Error(err.message);
    throw new Error("Couldn't translate right now. Please try again.");
  }
}

const photoFn = httpsCallable<
  { title: string; ingredients: string[] },
  { imageUrl: string; remaining: number }
>(getFunctions(app), "generateRecipePhoto", { timeout: 130000 });

/** Makes a realistic AI food photo for a draft recipe. */
export async function generateRecipePhoto(title: string, ingredients: string[] = []) {
  try {
    const res = await photoFn({ title, ingredients: ingredients.slice(0, 12) });
    return res.data;
  } catch (err: any) {
    const code = String(err?.code || "");
    if (code.includes("resource-exhausted") || code.includes("invalid-argument")) throw new Error(err.message);
    throw new Error("Couldn't create a photo right now. We'll add one automatically when you save.");
  }
}

/** Turns generated steps into the Create form's instructions text. */
export const stepsToText = (steps: string[]) => steps.map((s, i) => `${i + 1}. ${s}`).join("\n");

export const PROMPT_IDEAS = [
  "Quick weeknight chicken with lemon and garlic",
  "Vegan Thai curry for 4",
  "Use up: eggs, spinach, feta",
  "Gluten-free chocolate dessert",
  "Fancy date-night pasta",
];
