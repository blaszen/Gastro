// lib/i18n.tsx
// App language. The chosen language is saved on the phone; the first time,
// GASTRO follows the phone's language when it's one we support.
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type Lang = "en" | "es" | "tl" | "vi";

export const LANGUAGES: { code: Lang; name: string; english: string }[] = [
  { code: "en", name: "English", english: "English" },
  { code: "es", name: "Español", english: "Spanish" },
  { code: "tl", name: "Tagalog", english: "Tagalog" },
  { code: "vi", name: "Tiếng Việt", english: "Vietnamese" },
];

type Dict = Record<string, string>;

const en: Dict = {
  "common.done": "Done",
  "common.cancel": "Cancel",
  "tabs.home": "Home",
  "tabs.search": "Search",
  "tabs.create": "Create",
  "tabs.videos": "Videos",
  "menu.home": "Home",
  "menu.messages": "Messages",
  "menu.notifications": "Notifications",
  "menu.profile": "My Profile",
  "menu.recipes": "My Recipes",
  "menu.favorites": "Favorites",
  "menu.community": "Community Feed",
  "menu.leaderboard": "Leaderboard",
  "menu.masterclass": "Masterclass",
  "menu.services": "Culinary Services",
  "menu.grocery": "Prep & Grocery",
  "menu.settings": "Settings",
  "menu.logout": "Log Out",
  "menu.logoutConfirm": "Log out?",
  "settings.language": "Language",
  "settings.languageHint": "Menus and buttons change right away. Recipes can be translated on each recipe page.",
  "videos.title": "Videos",
  "videos.subtitle": "Cook along with GASTRO",
  "videos.featured": "FEATURED",
  "videos.series.originals": "GASTRO Originals",
  "videos.series.masterclass": "Masterclass Minutes",
  "videos.series.creators": "Creator Kitchen",
  "videos.comingTitle": "Cooking videos are coming",
  "videos.comingBody": "GASTRO Originals and videos from cooks we love will show up here soon.",
  "videos.creatorTitle": "Make cooking videos?",
  "videos.creatorBody": "Get featured on GASTRO. Tap to send us your channel.",
  "videos.openRecipe": "Open Recipe",
  "videos.channel": "Channel",
  "videos.disclosure": "This video is part of a paid or partner placement.",
  "recipe.ingredients": "Ingredients",
  "recipe.instructions": "Instructions",
  "recipe.addGrocery": "Add to Grocery List",
  "recipe.prepDish": "Prep this dish",
  "recipe.translate": "Translate to {lang}",
  "recipe.showOriginal": "Show original",
  "recipe.translating": "Translating…",
  "grocery.grocery": "Grocery",
  "grocery.prep": "Prep",
  "grocery.groupBy": "Group by",
  "grocery.byRecipe": "Recipe",
  "grocery.byAisle": "Store aisle",
  "grocery.preppingFor": "Prepping for",
  "grocery.newDish": "New dish",
  "leaderboard.title": "Leaderboard",
  "leaderboard.subtitle": "Top contributors in the GASTRO kitchen",
  "leaderboard.yourPoints": "YOUR POINTS",
  "leaderboard.rank": "RANK",
  "leaderboard.howToEarn": "How to earn points",
  "leaderboard.shareRecipe": "Share a public recipe",
  "leaderboard.saved": "A cook saves your recipe",
  "leaderboard.lesson": "Finish a lesson",
  "leaderboard.topCooks": "Top cooks",
  "auth.welcomeBack": "Welcome back",
  "auth.orEmail": "or use email",
  "auth.newHere": "New here?",
  "auth.createFree": "Create a free account",
  "trust.title": "Your info stays yours",
  "trust.noSell": "We never sell or share your data with advertisers.",
  "trust.noTrack": "No ads, no tracking across other apps.",
  "trust.weKeep": "We only keep your name, email and what you choose to post. With Apple you can hide your email.",
  "trust.noPassword": "Social sign-in never gives us your password or contacts.",
  "trust.delete": "Delete your account and data anytime in Settings.",
};

const es: Dict = {
  "common.done": "Listo",
  "common.cancel": "Cancelar",
  "tabs.home": "Inicio",
  "tabs.search": "Buscar",
  "tabs.create": "Crear",
  "tabs.videos": "Videos",
  "menu.home": "Inicio",
  "menu.messages": "Mensajes",
  "menu.notifications": "Notificaciones",
  "menu.profile": "Mi perfil",
  "menu.recipes": "Mis recetas",
  "menu.favorites": "Favoritos",
  "menu.community": "Comunidad",
  "menu.leaderboard": "Clasificación",
  "menu.masterclass": "Masterclass",
  "menu.services": "Servicios culinarios",
  "menu.grocery": "Preparación y compras",
  "menu.settings": "Ajustes",
  "menu.logout": "Cerrar sesión",
  "menu.logoutConfirm": "¿Cerrar sesión?",
  "settings.language": "Idioma",
  "settings.languageHint": "Los menús y botones cambian al instante. Puedes traducir cada receta desde su página.",
  "videos.title": "Videos",
  "videos.subtitle": "Cocina junto a GASTRO",
  "videos.featured": "DESTACADO",
  "videos.series.originals": "Originales de GASTRO",
  "videos.series.masterclass": "Minutos Masterclass",
  "videos.series.creators": "Cocina de creadores",
  "videos.comingTitle": "Muy pronto: videos de cocina",
  "videos.comingBody": "Aquí aparecerán los Originales de GASTRO y videos de cocineros que nos encantan.",
  "videos.creatorTitle": "¿Haces videos de cocina?",
  "videos.creatorBody": "Aparece en GASTRO. Toca para enviarnos tu canal.",
  "videos.openRecipe": "Ver receta",
  "videos.channel": "Canal",
  "videos.disclosure": "Este video es parte de una colaboración pagada o patrocinada.",
  "recipe.ingredients": "Ingredientes",
  "recipe.instructions": "Instrucciones",
  "recipe.addGrocery": "Agregar a la lista de compras",
  "recipe.prepDish": "Preparar este platillo",
  "recipe.translate": "Traducir al {lang}",
  "recipe.showOriginal": "Ver original",
  "recipe.translating": "Traduciendo…",
  "grocery.grocery": "Compras",
  "grocery.prep": "Preparación",
  "grocery.groupBy": "Agrupar por",
  "grocery.byRecipe": "Receta",
  "grocery.byAisle": "Pasillo",
  "grocery.preppingFor": "Preparando",
  "grocery.newDish": "Nuevo platillo",
  "leaderboard.title": "Clasificación",
  "leaderboard.subtitle": "Los que más aportan a la cocina de GASTRO",
  "leaderboard.yourPoints": "TUS PUNTOS",
  "leaderboard.rank": "PUESTO",
  "leaderboard.howToEarn": "Cómo ganar puntos",
  "leaderboard.shareRecipe": "Comparte una receta pública",
  "leaderboard.saved": "Alguien guarda tu receta",
  "leaderboard.lesson": "Termina una lección",
  "leaderboard.topCooks": "Mejores cocineros",
  "auth.welcomeBack": "Bienvenido de nuevo",
  "auth.orEmail": "o usa tu correo",
  "auth.newHere": "¿Eres nuevo?",
  "auth.createFree": "Crea una cuenta gratis",
  "trust.title": "Tu información es tuya",
  "trust.noSell": "Nunca vendemos ni compartimos tus datos con anunciantes.",
  "trust.noTrack": "Sin anuncios y sin rastreo en otras apps.",
  "trust.weKeep": "Solo guardamos tu nombre, tu correo y lo que decidas publicar. Con Apple puedes ocultar tu correo.",
  "trust.noPassword": "Iniciar sesión con Apple o Google nunca nos da tu contraseña ni tus contactos.",
  "trust.delete": "Borra tu cuenta y tus datos cuando quieras en Ajustes.",
};

const tl: Dict = {
  "common.done": "Tapos na",
  "common.cancel": "Kanselahin",
  "tabs.home": "Home",
  "tabs.search": "Hanapin",
  "tabs.create": "Gumawa",
  "tabs.videos": "Mga Video",
  "menu.home": "Home",
  "menu.messages": "Mga Mensahe",
  "menu.notifications": "Mga Abiso",
  "menu.profile": "Aking Profile",
  "menu.recipes": "Aking mga Recipe",
  "menu.favorites": "Mga Paborito",
  "menu.community": "Komunidad",
  "menu.leaderboard": "Leaderboard",
  "menu.masterclass": "Masterclass",
  "menu.services": "Culinary Services",
  "menu.grocery": "Prep at Grocery",
  "menu.settings": "Settings",
  "menu.logout": "Mag-log Out",
  "menu.logoutConfirm": "Mag-log out?",
  "settings.language": "Wika",
  "settings.languageHint": "Agad na magbabago ang mga menu at button. Maisasalin ang bawat recipe sa page nito.",
  "videos.title": "Mga Video",
  "videos.subtitle": "Magluto kasama ang GASTRO",
  "videos.featured": "TAMPOK",
  "videos.series.originals": "GASTRO Originals",
  "videos.series.masterclass": "Masterclass Minutes",
  "videos.series.creators": "Creator Kitchen",
  "videos.comingTitle": "Paparating na ang mga cooking video",
  "videos.comingBody": "Dito lalabas ang GASTRO Originals at mga video ng mga paborito naming tagaluto.",
  "videos.creatorTitle": "Gumagawa ka ba ng cooking video?",
  "videos.creatorBody": "Ma-feature sa GASTRO. I-tap para ipadala ang iyong channel.",
  "videos.openRecipe": "Buksan ang Recipe",
  "videos.channel": "Channel",
  "videos.disclosure": "Bahagi ang video na ito ng bayad o partner na promosyon.",
  "recipe.ingredients": "Mga Sangkap",
  "recipe.instructions": "Paraan ng Pagluluto",
  "recipe.addGrocery": "Idagdag sa Grocery List",
  "recipe.prepDish": "I-prep ang ulam na ito",
  "recipe.translate": "Isalin sa {lang}",
  "recipe.showOriginal": "Ipakita ang orihinal",
  "recipe.translating": "Isinasalin…",
  "grocery.grocery": "Grocery",
  "grocery.prep": "Prep",
  "grocery.groupBy": "Pangkatin ayon sa",
  "grocery.byRecipe": "Recipe",
  "grocery.byAisle": "Aisle sa tindahan",
  "grocery.preppingFor": "Inihahanda para sa",
  "grocery.newDish": "Bagong ulam",
  "leaderboard.title": "Leaderboard",
  "leaderboard.subtitle": "Mga nangungunang kontribyutor sa GASTRO",
  "leaderboard.yourPoints": "IYONG PUNTOS",
  "leaderboard.rank": "RANGGO",
  "leaderboard.howToEarn": "Paano kumita ng puntos",
  "leaderboard.shareRecipe": "Magbahagi ng public recipe",
  "leaderboard.saved": "May nag-save ng recipe mo",
  "leaderboard.lesson": "Tapusin ang isang lesson",
  "leaderboard.topCooks": "Nangungunang tagaluto",
  "auth.welcomeBack": "Maligayang pagbabalik",
  "auth.orEmail": "o gamitin ang email",
  "auth.newHere": "Bago ka rito?",
  "auth.createFree": "Gumawa ng libreng account",
  "trust.title": "Sa iyo ang impormasyon mo",
  "trust.noSell": "Hindi namin ibinebenta o ibinabahagi ang data mo sa mga advertiser.",
  "trust.noTrack": "Walang ads, walang tracking sa ibang apps.",
  "trust.weKeep": "Pangalan, email at mga pinost mo lang ang tinatago namin. Sa Apple, puwede mong itago ang email mo.",
  "trust.noPassword": "Hindi namin nakukuha ang password o contacts mo kapag nag-sign in gamit ang Apple o Google.",
  "trust.delete": "Burahin ang account at data mo anumang oras sa Settings.",
};

const vi: Dict = {
  "common.done": "Xong",
  "common.cancel": "Hủy",
  "tabs.home": "Trang chủ",
  "tabs.search": "Tìm kiếm",
  "tabs.create": "Tạo món",
  "tabs.videos": "Video",
  "menu.home": "Trang chủ",
  "menu.messages": "Tin nhắn",
  "menu.notifications": "Thông báo",
  "menu.profile": "Hồ sơ của tôi",
  "menu.recipes": "Công thức của tôi",
  "menu.favorites": "Yêu thích",
  "menu.community": "Cộng đồng",
  "menu.leaderboard": "Bảng xếp hạng",
  "menu.masterclass": "Masterclass",
  "menu.services": "Dịch vụ ẩm thực",
  "menu.grocery": "Sơ chế & Đi chợ",
  "menu.settings": "Cài đặt",
  "menu.logout": "Đăng xuất",
  "menu.logoutConfirm": "Đăng xuất?",
  "settings.language": "Ngôn ngữ",
  "settings.languageHint": "Menu và nút đổi ngay. Có thể dịch từng công thức trên trang của nó.",
  "videos.title": "Video",
  "videos.subtitle": "Nấu cùng GASTRO",
  "videos.featured": "NỔI BẬT",
  "videos.series.originals": "GASTRO Originals",
  "videos.series.masterclass": "Masterclass Minutes",
  "videos.series.creators": "Bếp của nhà sáng tạo",
  "videos.comingTitle": "Video nấu ăn sắp ra mắt",
  "videos.comingBody": "GASTRO Originals và video của những đầu bếp chúng tôi yêu thích sẽ sớm có ở đây.",
  "videos.creatorTitle": "Bạn làm video nấu ăn?",
  "videos.creatorBody": "Được giới thiệu trên GASTRO. Chạm để gửi kênh của bạn.",
  "videos.openRecipe": "Mở công thức",
  "videos.channel": "Kênh",
  "videos.disclosure": "Video này thuộc chương trình quảng bá có trả phí hoặc hợp tác.",
  "recipe.ingredients": "Nguyên liệu",
  "recipe.instructions": "Cách làm",
  "recipe.addGrocery": "Thêm vào danh sách đi chợ",
  "recipe.prepDish": "Sơ chế món này",
  "recipe.translate": "Dịch sang {lang}",
  "recipe.showOriginal": "Xem bản gốc",
  "recipe.translating": "Đang dịch…",
  "grocery.grocery": "Đi chợ",
  "grocery.prep": "Sơ chế",
  "grocery.groupBy": "Nhóm theo",
  "grocery.byRecipe": "Công thức",
  "grocery.byAisle": "Quầy hàng",
  "grocery.preppingFor": "Đang sơ chế cho",
  "grocery.newDish": "Món mới",
  "leaderboard.title": "Bảng xếp hạng",
  "leaderboard.subtitle": "Những người đóng góp nhiều nhất cho GASTRO",
  "leaderboard.yourPoints": "ĐIỂM CỦA BẠN",
  "leaderboard.rank": "HẠNG",
  "leaderboard.howToEarn": "Cách kiếm điểm",
  "leaderboard.shareRecipe": "Chia sẻ công thức công khai",
  "leaderboard.saved": "Có người lưu công thức của bạn",
  "leaderboard.lesson": "Hoàn thành một bài học",
  "leaderboard.topCooks": "Đầu bếp hàng đầu",
  "auth.welcomeBack": "Chào mừng trở lại",
  "auth.orEmail": "hoặc dùng email",
  "auth.newHere": "Bạn mới đến?",
  "auth.createFree": "Tạo tài khoản miễn phí",
  "trust.title": "Thông tin của bạn là của bạn",
  "trust.noSell": "Chúng tôi không bao giờ bán hay chia sẻ dữ liệu của bạn cho nhà quảng cáo.",
  "trust.noTrack": "Không quảng cáo, không theo dõi bạn trên ứng dụng khác.",
  "trust.weKeep": "Chúng tôi chỉ lưu tên, email và những gì bạn chọn đăng. Với Apple, bạn có thể ẩn email.",
  "trust.noPassword": "Đăng nhập bằng Apple hoặc Google không bao giờ cho chúng tôi mật khẩu hay danh bạ của bạn.",
  "trust.delete": "Xóa tài khoản và dữ liệu bất cứ lúc nào trong Cài đặt.",
};

const DICTS: Record<Lang, Dict> = { en, es, tl, vi };
const KEY = "gastro.lang";
const CHOSEN_KEY = "gastro.langChosen";

// Every other piece of app text is written in English and wrapped in tr().
// The server translates all of it once per language (Cloud Function
// buildTranslations → Firestore i18n/{lang}); the app caches it on the phone.
let remote: Record<string, string> = {};
const remoteCacheKey = (l: Lang) => `gastro.i18n.${l}`;

async function loadRemote(lang: Lang) {
  if (lang === "en") {
    remote = {};
    return;
  }
  try {
    const cached = await AsyncStorage.getItem(remoteCacheKey(lang));
    if (cached && lang === current) {
      remote = JSON.parse(cached);
      listeners.forEach((fn) => fn(current));
    }
  } catch {}
  try {
    // Imported lazily so this file stays usable before Firebase starts.
    const [{ doc, getDoc }, { db }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    const snap = await getDoc(doc(db, "i18n", lang));
    const src: string[] = snap.get("src") || [];
    const dst: string[] = snap.get("dst") || [];
    if (!src.length || lang !== current) return;
    const map: Record<string, string> = {};
    src.forEach((k, i) => {
      if (dst[i]) map[k] = dst[i];
    });
    remote = map;
    listeners.forEach((fn) => fn(current));
    AsyncStorage.setItem(remoteCacheKey(lang), JSON.stringify(map)).catch(() => {});
  } catch (e) {
    console.warn("Translations unavailable:", e);
  }
}

/**
 * Translates an English UI string. `{name}` placeholders are filled from
 * `vars` after translating, so translators keep them in place.
 */
export function tr(english: string, vars?: Record<string, string | number>) {
  let s = (current !== "en" && remote[english]) || english;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

function deviceLang(): Lang {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    if (tag.startsWith("es")) return "es";
    if (tag.startsWith("tl") || tag.startsWith("fil")) return "tl";
    if (tag.startsWith("vi")) return "vi";
  } catch {}
  return "en";
}

let current: Lang = deviceLang();
const listeners = new Set<(l: Lang) => void>();

// Load the saved choice once at startup, then its translations.
export const languageReady: Promise<void> = AsyncStorage.getItem(KEY)
  .then((v) => {
    if (v && v in DICTS && v !== current) {
      current = v as Lang;
      listeners.forEach((fn) => fn(current));
    }
  })
  .catch(() => {})
  .then(() => {
    loadRemote(current);
  });

/** True once the person has picked a language (first-launch screen). */
export async function hasChosenLanguage() {
  return (await AsyncStorage.getItem(CHOSEN_KEY).catch(() => null)) === "1";
}

export const getLang = () => current;

export async function setLang(lang: Lang) {
  current = lang;
  remote = {};
  listeners.forEach((fn) => fn(lang));
  await AsyncStorage.multiSet([
    [KEY, lang],
    [CHOSEN_KEY, "1"],
  ]).catch(() => {});
  await loadRemote(lang);
}

export const langName = (code: Lang) => LANGUAGES.find((l) => l.code === code)?.name || "English";

/** Translate a key; `{name}` placeholders are filled from `vars`. Falls back to English. */
export function translate(key: string, vars?: Record<string, string>, lang: Lang = current) {
  let s = DICTS[lang][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}

/** Re-renders the component when the language changes. */
export function useLang() {
  const [lang, set] = useState<Lang>(current);
  useEffect(() => {
    listeners.add(set);
    set(current);
    return () => {
      listeners.delete(set);
    };
  }, []);
  return lang;
}

export function useT() {
  const lang = useLang();
  return (key: string, vars?: Record<string, string>) => translate(key, vars, lang);
}
