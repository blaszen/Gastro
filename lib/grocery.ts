import { collection, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "./firebase";

export type ListType = "grocery" | "prep";

export type GroceryItem = {
  id: string;
  name: string;
  quantity?: string;
  checked: boolean;
  list: ListType;
  aisle?: string;
  recipeId?: string | null;
  recipeTitle?: string | null;
  recipeImage?: string | null;
  order?: number;
  createdAt?: any;
};

export const GENERAL = "My items";
export const GENERAL_PREP = "General prep";

/** Label for the dish an item belongs to. */
export const dishOf = (i: GroceryItem) =>
  i.recipeTitle || (i.list === "prep" ? GENERAL_PREP : GENERAL);

export const AISLES = [
  "Produce",
  "Meat & Seafood",
  "Dairy & Eggs",
  "Bakery",
  "Pantry",
  "Spices & Seasonings",
  "Frozen",
  "Beverages",
  "Other",
] as const;

const AISLE_KEYWORDS: [string, string[]][] = [
  ["Spices & Seasonings", ["salt", "pepper", "cumin", "paprika", "oregano", "thyme", "rosemary", "cinnamon", "nutmeg", "chili powder", "garlic powder", "onion powder", "bay lea", "spice", "seasoning", "vanilla", "turmeric", "coriander", "cayenne", "curry"]],
  ["Meat & Seafood", ["chicken", "beef", "pork", "steak", "bacon", "sausage", "lamb", "turkey", "ham", "guanciale", "pancetta", "prosciutto", "carne", "fish", "salmon", "tuna", "shrimp", "prawn", "cod", "crab", "lobster", "scallop", "mince", "ground "]],
  ["Dairy & Eggs", ["milk", "cream", "butter", "cheese", "yogurt", "yoghurt", "egg", "parmesan", "pecorino", "mozzarella", "cheddar", "ricotta", "feta", "crème", "creme"]],
  ["Bakery", ["bread", "bun", "tortilla", "bagel", "pita", "baguette", "croissant", "roll"]],
  ["Frozen", ["frozen", "ice cream", "peas (frozen)"]],
  ["Beverages", ["wine", "beer", "juice", "soda", "coffee", "tea", "water", "stock", "broth"]],
  ["Produce", ["onion", "garlic", "tomato", "potato", "carrot", "celery", "lettuce", "spinach", "kale", "pepper", "chili", "chile", "jalapeño", "jalapeno", "lemon", "lime", "orange", "apple", "banana", "berr", "avocado", "cilantro", "parsley", "basil", "mint", "ginger", "mushroom", "zucchini", "cucumber", "cabbage", "broccoli", "cauliflower", "scallion", "shallot", "leek", "corn", "bean sprout", "herb", "fruit", "vegetable"]],
  ["Pantry", ["flour", "sugar", "rice", "pasta", "spaghetti", "noodle", "oil", "vinegar", "sauce", "honey", "syrup", "bean", "lentil", "chickpea", "can ", "canned", "oat", "cereal", "nut", "almond", "peanut", "baking", "yeast", "cocoa", "chocolate", "soy", "mustard", "ketchup", "mayo", "breadcrumb", "stock cube"]],
];

/** Best-guess store aisle for an ingredient name. */
export function guessAisle(name: string): string {
  const n = ` ${name.toLowerCase()} `;
  for (const [aisle, words] of AISLE_KEYWORDS) {
    if (words.some((w) => n.includes(w))) return aisle;
  }
  return "Other";
}

/** Adds several items in one batch (e.g. all ingredients of a recipe). */
export async function addItemsToList(
  uid: string,
  names: string[],
  opts: {
    list?: ListType;
    recipeId?: string | null;
    recipeTitle?: string | null;
    recipeImage?: string | null;
  } = {}
) {
  const clean = names.map((n) => n.trim()).filter(Boolean).slice(0, 100);
  if (clean.length === 0) return 0;
  const batch = writeBatch(db);
  const base = Date.now();
  clean.forEach((name, i) => {
    const ref = doc(collection(db, "groceryItems"));
    batch.set(ref, {
      name: name.slice(0, 200),
      quantity: "",
      checked: false,
      list: opts.list ?? "grocery",
      aisle: guessAisle(name),
      recipeId: opts.recipeId ?? null,
      recipeTitle: opts.recipeTitle ?? null,
      recipeImage: opts.recipeImage ?? null,
      order: base + i, // keeps the recipe's ingredient order
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return clean.length;
}

/** Plain-text version of a list for sharing, grouped like the screen. */
export function listToText(title: string, items: GroceryItem[], groupBy: "dish" | "aisle" = "dish") {
  const open = items.filter((i) => !i.checked);
  if (open.length === 0) return `${title}\n\nAll done!`;
  const groups = new Map<string, GroceryItem[]>();
  open.forEach((i) => {
    const key = groupBy === "aisle" ? i.aisle || "Other" : dishOf(i);
    groups.set(key, [...(groups.get(key) || []), i]);
  });
  const blocks = [...groups.entries()].map(
    ([k, list]) => `${k.toUpperCase()}\n${list.map((i) => `☐ ${i.quantity ? `${i.quantity} ` : ""}${i.name}`).join("\n")}`
  );
  return `${title}\n\n${blocks.join("\n\n")}`;
}

const PREP_VERBS: Record<string, string> = {
  chopped: "chop", diced: "dice", minced: "mince", sliced: "slice", grated: "grate", zested: "zest",
  juiced: "juice", peeled: "peel", crushed: "crush", shredded: "shred", julienned: "julienne",
  cubed: "cube", halved: "halve", quartered: "quarter", trimmed: "trim", softened: "soften",
  melted: "melt", beaten: "beat", rinsed: "rinse", drained: "drain", toasted: "toast", seeded: "seed",
  deveined: "devein", pitted: "pit", torn: "tear", cut: "cut",
};

/** Turns an ingredient line into a prep task, e.g. "2 onions, diced" → "Dice 2 onions". */
export function toPrepTask(ingredient: string) {
  const [item, ...rest] = ingredient.split(",");
  const how = rest.join(",").trim();
  const m = how.match(/^((?:finely|roughly|thinly|coarsely|freshly|lightly)\s+)?([a-z]+)(?:\s+and\s+([a-z]+))?(.*)$/i);
  const v1 = m && PREP_VERBS[m[2].toLowerCase()];
  if (!m || !v1) return `Measure out ${ingredient.trim()}`;
  const v2 = m[3] && PREP_VERBS[m[3].toLowerCase()];
  const phrase = `${m[1] ? m[1].trim().toLowerCase() + " " : ""}${v1}${v2 ? ` and ${v2}` : ""}`;
  const extra = (m[4] || "").trim();
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} ${item.trim()}${extra ? ` ${extra}` : ""}`;
}
