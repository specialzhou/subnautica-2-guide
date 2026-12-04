import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSitemapContents } from "./sitemap-utils.mjs";
import { buildSeoMeta, applySeoMeta, corePageMeta } from "./seo-meta.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = "/subnautica-2-guide/";
const items = JSON.parse(await readFile(path.join(root, "data/wiki-items.json"), "utf8"));
const entities = JSON.parse(await readFile(path.join(root, "data/wiki-entities.json"), "utf8"));
const media = JSON.parse(await readFile(path.join(root, "data/media.json"), "utf8"));
const playerQuestions = JSON.parse(await readFile(path.join(root, "data/player-questions.json"), "utf8"));
const localizedNames = JSON.parse(await readFile(path.join(root, "data/localized-names.json"), "utf8")).names;
const imageByPage = new Map(media.images.map((image) => [image.page, image]));
for (const item of items.items) {
  if (item.media) imageByPage.set(`guide/items/${item.id}.html`, { ...item.media, title: item.title });
}
for (const entity of entities.entities) {
  if (entity.media) imageByPage.set(`guide/${entity.kind}/${entity.id}.html`, { ...entity.media, title: entity.title });
}
// 实体总览页的代表图：取该类型里第一个有图的记录，避免总览页显示「暂无图片」。
for (const kind of ["items", "resources", "creatures", "biomes", "vehicles"]) {
  if (imageByPage.has(`guide/${kind}/index.html`)) continue;
  const pool = kind === "items" ? items.items : entities.entities.filter((entity) => entity.kind === kind);
  const withImage = pool.find((entry) => entry.media);
  if (withImage) imageByPage.set(`guide/${kind}/index.html`, { ...withImage.media, title: withImage.title });
}

const guides = [
  ["Start here", "Guide", "starter-planner.html", "Starter crafting planner Scanner oxygen tank fins repair tool"],
  ["Find starter materials", "Guide", "starter-materials.html", "Copper Quartz Silver Sulfur material locations"],
  ["Blueprint checklist", "Guide", "blueprints.html", "fragments unlock blueprints"],
  ["Equipment upgrades", "Guide", "equipment-upgrades.html", "oxygen equipment upgrade"],
  ["Tadpole vehicle planner", "Guide", "vehicle-planner.html", "vehicle depth module chassis"],
  ["Key locations", "Guide", "locations.html", "biomes points of interest locations"],
  ["Base building", "Guide", "base-building.html", "Habitat Builder base modules"],
  ["Co-op reference", "Guide", "coop.html", "multiplayer players co-op"],
].map(([title, type, href, terms]) => ({ title, type, href, terms }));
const guideTitles = {
  "Start here": { "zh-cn": "开局攻略", ru: "Начало игры" },
  "Find starter materials": { "zh-cn": "寻找开局材料", ru: "Поиск начальных материалов" },
  "Blueprint checklist": { "zh-cn": "蓝图清单", ru: "Список чертежей" },
  "Equipment upgrades": { "zh-cn": "装备升级", ru: "Улучшения снаряжения" },
  "Tadpole vehicle planner": { "zh-cn": "蝌蚪号载具规划", ru: "План транспорта «Головастик»" },
  "Key locations": { "zh-cn": "关键地点", ru: "Ключевые места" },
  "Base building": { "zh-cn": "基地建造", ru: "Строительство базы" },
  "Co-op reference": { "zh-cn": "联机参考", ru: "Кооператив" },
};

const searchItems = items.items.filter((item) => item.status === "wiki-backed").map((item) => ({
  title: item.title,
  type: "Item",
  href: `guide/items/${item.id}.html`,
  terms: [item.title, ...item.recipes.flatMap((recipe) => [recipe.station, ...recipe.ingredients.map((ingredient) => ingredient.item)]), item.unlock?.source, ...(item.unlock?.biomes ?? [])].filter(Boolean).join(" "),
}));
const searchEntities = entities.entities.filter((entity) => entity.status === "wiki-backed").map((entity) => ({
  title: entity.title,
  type: entity.kind === "resources" ? "Resource" : entity.kind === "creatures" ? "Creature" : entity.kind === "vehicles" ? "Vehicle" : "Biome",
  href: `guide/${entity.kind}/${entity.id}.html`,
  terms: [entity.title, ...Object.values(entity.facts).flat()].filter(Boolean).join(" "),
}));
const imageByTitle = new Map([
  ...media.images.map((image) => [image.title, image.url]),
  ...items.items.filter((item) => item.media).map((item) => [item.title, item.media.url]),
  ...entities.entities.filter((entity) => entity.media).map((entity) => [entity.title, entity.media.url]),
]);
const nameEntries = Object.entries(localizedNames).sort(([a], [b]) => b.length - a.length);
const recordIndex = [...guides, ...searchItems, ...searchEntities].map((entry) => {
  const localizedTitles = guideTitles[entry.title] ?? {
    "zh-cn": localizedNames[entry.title]?.["zh-cn"],
    ru: localizedNames[entry.title]?.ru,
  };
  const searchable = `${entry.title} ${entry.terms}`;
  const localizedTerms = { "zh-cn": [], ru: [] };
  for (const [english, translations] of nameEntries) {
    if (!searchable.toLocaleLowerCase().includes(english.toLocaleLowerCase())) continue;
    localizedTerms["zh-cn"].push(translations["zh-cn"]);
    localizedTerms.ru.push(translations.ru);
  }
  return {
    ...entry,
    image: imageByTitle.get(entry.title) ?? null,
    localizedTitles,
    localizedTerms: { "zh-cn": localizedTerms["zh-cn"].join(" "), ru: localizedTerms.ru.join(" ") },
  };
});
const questionIndex = playerQuestions.questions.map((question) => ({
  title: question.question.en,
  type: "Question",
  href: `questions/${question.id}.html`,
  terms: `${question.searchTerms.en} ${question.answer.en} ${question.buildContext} ${question.category}`,
  image: null,
  localizedTitles: { "zh-cn": question.question["zh-cn"], ru: question.question.ru },
  localizedTerms: {
    "zh-cn": `${question.searchTerms["zh-cn"]} ${question.answer["zh-cn"]}`,
    ru: `${question.searchTerms.ru} ${question.answer.ru}`,
  },
  answer: question.answer.en,
  localizedAnswers: { "zh-cn": question.answer["zh-cn"], ru: question.answer.ru },
  resolution: question.resolution,
  featuredRank: question.featuredRank,
  attention: { upvotes: question.source.upvotes, comments: question.source.comments, approximate: question.source.approximate },
}));
const index = [...recordIndex, ...questionIndex];

// --- P0-1: related internal links for entity pages (SEO internal linking) ---
// Build a resolver from pages that actually exist (wiki-backed only) so we never
// emit a dead link. Ingredient names may refer to items OR creature/resource
// entities, and may differ in casing, so we keep an exact and a lowercased map.
const pageByTitle = new Map();
const pageByTitleLower = new Map();
const registerPage = (title, href) => {
  if (!title) return;
  pageByTitle.set(title, href);
  const lower = title.toLowerCase();
  if (!pageByTitleLower.has(lower)) pageByTitleLower.set(lower, href);
};
for (const item of items.items) {
  if (item.status === "wiki-backed") registerPage(item.title, `guide/items/${item.id}.html`);
}
for (const entity of entities.entities) {
  if (entity.status === "wiki-backed") registerPage(entity.title, `guide/${entity.kind}/${entity.id}.html`);
}
const resolveHref = (title) => {
  if (!title) return null;
  return pageByTitle.get(title) ?? pageByTitleLower.get(title.toLowerCase()) ?? null;
};
const downstreamByKey = new Map();
for (const src of items.items) {
  if (src.status !== "wiki-backed") continue;
  for (const recipe of src.recipes) {
    for (const ingredient of recipe.ingredients) {
      const key = ingredient.item.toLowerCase();
      if (!downstreamByKey.has(key)) downstreamByKey.set(key, []);
      downstreamByKey.get(key).push(src);
    }
  }
}
const creaturesByBiome = new Map();
// title -> 该实体被哪些成品当作原料使用（用于资源页 description 的「能合成什么」）
const usesByTitle = new Map();
for (const src of items.items) {
  if (src.status !== "wiki-backed") continue;
  for (const recipe of src.recipes) {
    for (const ingredient of recipe.ingredients) {
      if (!usesByTitle.has(ingredient.item)) usesByTitle.set(ingredient.item, []);
      const bucket = usesByTitle.get(ingredient.item);
      if (!bucket.includes(src.title)) bucket.push(src.title);
    }
  }
}
for (const entity of entities.entities) {
  if (entity.kind === "creatures" && entity.status === "wiki-backed" && Array.isArray(entity.facts?.biomes)) {
    for (const biome of entity.facts.biomes) {
      if (!creaturesByBiome.has(biome)) creaturesByBiome.set(biome, []);
      creaturesByBiome.get(biome).push(entity);
    }
  }
}
const relatedCopy = {
  en: { heading: "Related references", browse: { items: "Browse all crafting", creatures: "Browse all creatures", vehicles: "Browse all vehicles", biomes: "Browse all biomes", resources: "Browse all resources" }, fallback: { items: ["starter-planner.html", "Start here"], creatures: ["locations.html", "Key locations"], vehicles: ["vehicle-planner.html", "Vehicle planner"], biomes: ["locations.html", "Key locations"], resources: ["starter-materials.html", "Starter materials"] } },
  "zh-cn": { heading: "相关参考", browse: { items: "查看全部合成", creatures: "查看全部生物", vehicles: "查看全部载具", biomes: "查看全部群系", resources: "查看全部资源" }, fallback: { items: ["starter-planner.html", "开始游戏"], creatures: ["locations.html", "关键地点"], vehicles: ["vehicle-planner.html", "载具规划"], biomes: ["locations.html", "关键地点"], resources: ["starter-materials.html", "开局材料"] } },
  ru: { heading: "Связанные справочники", browse: { items: "Все рецепты", creatures: "Все существа", vehicles: "Все транспорты", biomes: "Все биомы", resources: "Все ресурсы" }, fallback: { items: ["starter-planner.html", "Начать"], creatures: ["locations.html", "Ключевые места"], vehicles: ["vehicle-planner.html", "План транспорта"], biomes: ["locations.html", "Ключевые места"], resources: ["starter-materials.html", "Начальные материалы"] } },
};
const localizedName = (title, locale) => localizedNames[title]?.[locale] ?? title;
// Hub 页（首页、合成表、群系、联机等）原来没有 related-records 内链区，
// GA 显示这些页跳出率接近 100%。这里按页给一组相关链接，由 enhance 注入。
// 相关链接必须落在同一语言内：中文访客点进英文页基本直接跳出，所以
// href 先查 sitemap，目标页有对应语言版才加语言前缀，否则回落英文。
let pagePathSet = new Set();
const localizeHref = (href, locale) => (locale !== "en" && pagePathSet.has(`${locale}/${href}`) ? `${locale}/${href}` : href);
const hubLinkLabels = {
  "index.html": { en: "Home", "zh-cn": "首页", ru: "Главная" },
  "crafting.html": { en: "All crafting recipes", "zh-cn": "全部合成配方", ru: "Все рецепты" },
  "resources.html": { en: "Where to find every material", "zh-cn": "材料获取：每种资源在哪找", ru: "Где найти материалы" },
  "blueprints.html": { en: "Blueprint checklist", "zh-cn": "蓝图清单", ru: "Список чертежей" },
  "creatures.html": { en: "All creatures", "zh-cn": "全部生物", ru: "Все существа" },
  "biomes.html": { en: "All biomes", "zh-cn": "全部生物群系", ru: "Все биомы" },
  "vehicles.html": { en: "All vehicles", "zh-cn": "全部载具", ru: "Весь транспорт" },
  "questions.html": { en: "Player questions", "zh-cn": "玩家问题", ru: "Вопросы игроков" },
  "coop.html": { en: "Co-op reference", "zh-cn": "联机参考", ru: "Кооператив" },
  "starter-planner.html": { en: "Start here", "zh-cn": "开局攻略", ru: "Начало игры" },
  "starter-materials.html": { en: "Find starter materials", "zh-cn": "寻找开局材料", ru: "Поиск начальных материалов" },
  "equipment-upgrades.html": { en: "Equipment upgrades", "zh-cn": "装备升级", ru: "Улучшения снаряжения" },
  "vehicle-planner.html": { en: "Tadpole vehicle planner", "zh-cn": "蝌蚪号载具规划", ru: "План транспорта «Головастик»" },
  "locations.html": { en: "Key locations", "zh-cn": "关键地点", ru: "Ключевые места" },
  "base-building.html": { en: "Base building", "zh-cn": "基地建造", ru: "Строительство базы" },
  "guide/items/index.html": { en: "All craftable items", "zh-cn": "全部可制作物品", ru: "Все создаваемые предметы" },
  "guide/resources/index.html": { en: "All resources", "zh-cn": "全部材料", ru: "Все ресурсы" },
  "guide/creatures/index.html": { en: "All creatures", "zh-cn": "全部生物", ru: "Все существа" },
  "guide/biomes/index.html": { en: "All biomes", "zh-cn": "全部生物群系", ru: "Все биомы" },
  "guide/vehicles/index.html": { en: "All vehicles", "zh-cn": "全部载具", ru: "Весь транспорт" },
};
const hubRelated = {
  "index.html": ["crafting.html", "blueprints.html", "starter-planner.html", "questions.html", "biomes.html"],
  "crafting.html": ["guide/items/index.html", "resources.html", "starter-materials.html", "blueprints.html", "equipment-upgrades.html"],
  "resources.html": ["guide/resources/index.html", "crafting.html", "biomes.html", "starter-materials.html", "locations.html"],
  "blueprints.html": ["crafting.html", "equipment-upgrades.html", "starter-planner.html", "locations.html", "guide/items/index.html"],
  "creatures.html": ["guide/creatures/index.html", "biomes.html", "locations.html", "resources.html", "questions.html"],
  "biomes.html": ["guide/biomes/index.html", "locations.html", "creatures.html", "resources.html", "starter-materials.html"],
  "vehicles.html": ["guide/vehicles/index.html", "vehicle-planner.html", "equipment-upgrades.html", "locations.html", "base-building.html"],
  "questions.html": ["starter-planner.html", "crafting.html", "blueprints.html", "biomes.html", "coop.html"],
  "coop.html": ["base-building.html", "vehicle-planner.html", "starter-planner.html", "questions.html", "locations.html"],
  "starter-planner.html": ["starter-materials.html", "blueprints.html", "crafting.html", "questions.html", "biomes.html"],
  "starter-materials.html": ["starter-planner.html", "resources.html", "crafting.html", "biomes.html", "locations.html"],
  "equipment-upgrades.html": ["blueprints.html", "crafting.html", "vehicle-planner.html", "resources.html", "questions.html"],
  "vehicle-planner.html": ["vehicles.html", "guide/vehicles/index.html", "base-building.html", "locations.html", "equipment-upgrades.html"],
  "base-building.html": ["crafting.html", "resources.html", "locations.html", "coop.html", "vehicle-planner.html"],
  "locations.html": ["biomes.html", "creatures.html", "resources.html", "starter-materials.html", "questions.html"],
  "guide/items/index.html": ["crafting.html", "guide/resources/index.html", "blueprints.html", "starter-planner.html", "equipment-upgrades.html"],
  "guide/resources/index.html": ["resources.html", "guide/items/index.html", "crafting.html", "biomes.html", "starter-materials.html"],
  "guide/creatures/index.html": ["creatures.html", "guide/biomes/index.html", "locations.html", "resources.html", "questions.html"],
  "guide/biomes/index.html": ["biomes.html", "guide/creatures/index.html", "locations.html", "resources.html", "starter-materials.html"],
  "guide/vehicles/index.html": ["vehicles.html", "vehicle-planner.html", "base-building.html", "locations.html", "equipment-upgrades.html"],
  "story.html": ["index.html", "questions.html", "crafting.html"],
  "oxygen.html": ["starter-planner.html", "equipment-upgrades.html", "crafting.html"],
  "tools.html": ["crafting.html", "starter-planner.html", "questions.html"],
};
const buildHubRelated = (unlocalizedPath, locale) => {
  const hrefs = hubRelated[unlocalizedPath];
  if (!hrefs) return null;
  const copy = relatedCopy[locale] ?? relatedCopy.en;
  const seen = new Set();
  const items = [];
  for (const href of hrefs) {
    const localized = localizeHref(href, locale);
    if (seen.has(localized)) continue;
    seen.add(localized);
    const label = hubLinkLabels[href]?.[locale] ?? hubLinkLabels[href]?.en ?? href;
    items.push(`<li><a href="${base}${localized}">${escapeHtml(label)}</a></li>`);
  }
  if (items.length < 2) return null;
  return `<section class="related-records" aria-labelledby="related-records-title"><h2 id="related-records-title">${escapeHtml(copy.heading)}</h2><ul class="related-records__list">${items.join("")}</ul></section>`;
};
const buildRelatedRecords = (kind, id, locale) => {
  const copy = relatedCopy[locale] ?? relatedCopy.en;
  const links = [];
  const seen = new Set();
  const push = (href, text) => {
    if (!href || seen.has(href)) return;
    seen.add(href);
    links.push({ href, text });
  };
  if (kind === "items") {
    const item = items.items.find((entry) => entry.id === id);
    if (item) {
      for (const recipe of item.recipes) {
        for (const ingredient of recipe.ingredients) {
          const href = resolveHref(ingredient.item);
          if (href && href !== `guide/items/${id}.html`) push(href, localizedName(ingredient.item, locale));
        }
      }
      for (const src of downstreamByKey.get(item.title.toLowerCase()) ?? []) {
        if (src.id !== id) push(`guide/items/${src.id}.html`, localizedName(src.title, locale));
      }
    }
  } else if (kind === "creatures") {
    const entity = entities.entities.find((entry) => entry.id === id);
    for (const biome of entity?.facts?.biomes ?? []) {
      const href = resolveHref(biome);
      if (href) push(href, localizedName(biome, locale));
    }
  } else if (kind === "biomes") {
    const entity = entities.entities.find((entry) => entry.id === id);
    for (const creature of creaturesByBiome.get(entity?.title ?? "") ?? []) {
      if (creature.id !== id) push(`guide/creatures/${creature.id}.html`, localizedName(creature.title, locale));
    }
  } else if (kind === "vehicles") {
    for (const vehicle of entities.entities.filter((entry) => entry.kind === "vehicles" && entry.id !== id)) {
      push(`guide/vehicles/${vehicle.id}.html`, localizedName(vehicle.title, locale));
    }
  } else if (kind === "resources") {
    const entity = entities.entities.find((entry) => entry.id === id);
    const title = entity?.title;
    const sourceTitle = entity?.facts?.source;
    if (sourceTitle) {
      const href = resolveHref(sourceTitle);
      if (href) push(href, localizedName(sourceTitle, locale));
    }
    for (const biome of entity?.facts?.biomes ?? []) {
      const href = resolveHref(biome);
      if (href) push(href, localizedName(biome, locale));
    }
    for (const src of downstreamByKey.get((title ?? "").toLowerCase()) ?? []) {
      if (src.id !== id) push(`guide/items/${src.id}.html`, localizedName(src.title, locale));
    }
  }
  if (kind === "items") push("crafting.html", copy.browse.items);
  else push(`${kind}.html`, copy.browse[kind]);
  if (links.length <= 1) {
    const [fbHref, fbText] = copy.fallback[kind];
    push(fbHref, fbText);
  }
  const MAX_LINKS = 8;
  const listItems = links.slice(0, MAX_LINKS).map((link) => `<li><a href="${base}${localizeHref(link.href, locale)}">${escapeHtml(link.text)}</a></li>`).join("");
  return `<section class="related-records" aria-labelledby="related-records-title"><h2 id="related-records-title">${escapeHtml(copy.heading)}</h2><ul class="related-records__list">${listItems}</ul></section>`;
};

// --- P0-2: entity JSON-LD (SEO structured data) ---
// All entity pages use Article (carries dateModified freshness signal + rich
// result eligibility). The in-game entity itself is nested as mainEntity
// (Product for craftable items, Thing otherwise) with sameAs -> wiki for
// entity disambiguation / E-E-A-T. dateModified uses the real wiki revision
// timestamp when available (stronger freshness than the build date).
const SITE_URL = "https://specialzhou.github.io/subnautica-2-guide/";
// datePublished 表示「本页首次发布」，必须稳定；Wiki revision 时间戳每天同步都会前移，
// 用它当 datePublished 会让 Google 看到全站假更新。这里改为首次落盘即锁定。
const publishedDatesPath = path.join(root, "data", "published-dates.json");
const publishedDates = await readFile(publishedDatesPath, "utf8").then((text) => JSON.parse(text)).catch(() => ({ schemaVersion: "1.0.0", dates: {} }));
if (!publishedDates.dates) publishedDates.dates = {};
// 首次落盘时的种子：用该页在 sitemap 里已有的 lastmod（代表本站已发布日期），
// 而不是 Wiki 的 revisionTimestamp——后者每天同步都会前移，会让 datePublished 一起漂移。
const pageHashes = await readFile(path.join(root, "data", "page-hashes.json"), "utf8").then((text) => JSON.parse(text)).catch(() => ({ pages: {} }));
const seedDateFor = (relPath) => {
  const loc = `${SITE_URL}${relPath}`;
  const lastmod = pageHashes.pages?.[loc]?.lastmod ?? pageHashes.pages?.[`${SITE_URL}${relPath.replace("index.html", "")}`]?.lastmod;
  return lastmod ? `${lastmod}T00:00:00Z` : new Date().toISOString();
};
const firstSeenAt = new Date().toISOString();
const publishedDateFor = (key) => {
  if (!publishedDates.dates[key]) publishedDates.dates[key] = seedDateFor(key);
  return publishedDates.dates[key];
};
const publisherNode = { "@type": "Organization", "name": "Subnautica 2 Evidence Guide", "url": SITE_URL };
const descTemplates = {
  en: {
    items: (t) => `How to get ${t} in Subnautica 2: crafting stations, ingredients, and where to find it.`,
    creatures: (t) => `${t} in Subnautica 2: where it lives, how it behaves, and how to deal with it.`,
    vehicles: (t) => `${t} in Subnautica 2: modules, depth rating, and how to unlock it.`,
    biomes: (t) => `${t} in Subnautica 2: location, resources, and the creatures that live there.`,
    resources: (t) => `How to get ${t} in Subnautica 2: where it drops, what it's used for, and how to farm it.`,
  },
  "zh-cn": {
    items: (t) => `Subnautica 2 中如何获取${t}：制造站、材料与获取位置。`,
    creatures: (t) => `Subnautica 2 中的${t}：出没地点、行为特征与应对方法。`,
    vehicles: (t) => `Subnautica 2 中的${t}：模块、下潜深度与解锁方式。`,
    biomes: (t) => `Subnautica 2 中的${t}：位置、资源与栖息生物。`,
    resources: (t) => `Subnautica 2 中如何获取${t}：掉落来源、用途与采集方式。`,
  },
  ru: {
    items: (t) => `Как получить ${t} в Subnautica 2: верстаки, ингредиенты и где найти.`,
    creatures: (t) => `${t} в Subnautica 2: где обитает, как ведёт себя и как с ним справиться.`,
    vehicles: (t) => `${t} в Subnautica 2: модули, глубина и как открыть.`,
    biomes: (t) => `${t} в Subnautica 2: расположение, ресурсы и обитающие там существа.`,
    resources: (t) => `Как получить ${t} в Subnautica 2: где падает, для чего нужен и как добывать.`,
  },
};
const buildEntityJsonLd = (kind, id, locale, pagePath) => {
  const l = locale === "zh-cn" || locale === "ru" ? locale : "en";
  const dataObj = kind === "items"
    ? items.items.find((x) => x.id === id)
    : entities.entities.find((x) => x.kind === kind && x.id === id);
  if (!dataObj) return null;
  const title = dataObj.title;
  const name = localizedName(title, locale);
  const wikiUrl = dataObj.source?.pageUrl ?? null;
  const dateModified = dataObj.source?.revisionTimestamp ?? generatedAt;
  const image = imageByPage.get(`guide/${kind}/${id}.html`)?.url ?? null;
  const description = (descTemplates[l]?.[kind] ?? descTemplates.en[kind])(name);
  const mainEntity = {
    "@type": kind === "items" ? "Product" : "Thing",
    "name": name,
    ...(image ? { "image": image } : {}),
    ...(wikiUrl ? { "sameAs": wikiUrl } : {}),
    "description": description,
  };
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": name,
    "description": description,
    ...(image ? { "image": image } : {}),
    "datePublished": publishedDateFor(`guide/${kind}/${id}.html`),
    "dateModified": dateModified,
    "author": publisherNode,
    "publisher": publisherNode,
    ...(wikiUrl ? { "sameAs": wikiUrl } : {}),
    "mainEntity": mainEntity,
    "breadcrumb": {
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Subnautica 2 Guide", "item": SITE_URL },
        { "@type": "ListItem", "position": 2, "name": name, "item": `${SITE_URL}${pagePath}` },
      ],
    },
  };
};

// --- P1-2: entity FAQ sections (FAQPage schema + long-tail capture) ---
// Genuine, source-linked Q&A derived from wiki facts (where to find/get,
// behaviour, depth, uses). Targets the dominant game-guide search intent
// ("where to find X", "how to get X") and is eligible for FAQ rich results.
// Every entity yields >=2 Q&A (overview fallback) so pages never ship thin FAQ.
const faqHeading = { en: "Frequently asked questions", "zh-cn": "常见问题", ru: "Часто задаваемые вопросы" };
const FAQ = {
  en: {
    craft: (n, s, i) => ({ q: `How do I craft ${n}?`, a: `Use the ${s} with ${i}.` }),
    usedIn: (n, t) => ({ q: `What is ${n} used for?`, a: `It's an ingredient in: ${t}.` }),
    whereRes: (n, src, b) => ({ q: `Where do I get ${n}?`, a: [src ? `Dropped by ${src}.` : null, b ? `Found in ${b}.` : null].filter(Boolean).join(" ") }),
    whereCreature: (n, b) => ({ q: `Where can I find ${n}?`, a: `In ${b}.` }),
    danger: (n, a) => ({ q: `Is ${n} dangerous?`, a: `It's ${a}.` }),
    depthBiome: (n, d) => ({ q: `What depth is ${n}?`, a: `Between ${d}.` }),
    findBiome: (n, p) => ({ q: `What can I find in ${n}?`, a: `Key points of interest: ${p}.` }),
    getVehicle: (n, s, f) => ({ q: `How do I get the ${n}?`, a: `Built at the ${s} from ${f} fragments.` }),
    depthVehicle: (n, d) => ({ q: `How deep can ${n} go?`, a: `Up to ${d}.` }),
    overview: (n, d) => ({ q: `What is ${n} in Subnautica 2?`, a: d }),
  },
  "zh-cn": {
    craft: (n, s, i) => ({ q: `如何制造${n}？`, a: `在${s}中使用：${i}。` }),
    usedIn: (n, t) => ({ q: `${n}有什么用？`, a: `它是以下物品的制造材料：${t}。` }),
    whereRes: (n, src, b) => ({ q: `在哪里获取${n}？`, a: [src ? `${src}掉落。` : null, b ? `可在${b}找到。` : null].filter(Boolean).join("") }),
    whereCreature: (n, b) => ({ q: `在哪里可以找到${n}？`, a: `出没于${b}。` }),
    danger: (n, a) => ({ q: `${n}危险吗？`, a: `它的性情为${a}。` }),
    depthBiome: (n, d) => ({ q: `${n}的深度是多少？`, a: `深度约为${d}。` }),
    findBiome: (n, p) => ({ q: `${n}里有什么？`, a: `主要地点：${p}。` }),
    getVehicle: (n, s, f) => ({ q: `如何获得${n}？`, a: `在${s}用${f}个碎片制造。` }),
    depthVehicle: (n, d) => ({ q: `${n}能下潜多深？`, a: `最大下潜深度${d}。` }),
    overview: (n, d) => ({ q: `Subnautica 2 中的${n}是什么？`, a: d }),
  },
  ru: {
    craft: (n, s, i) => ({ q: `Как создать ${n}?`, a: `Используйте ${s} с: ${i}.` }),
    usedIn: (n, t) => ({ q: `Для чего нужен ${n}?`, a: `Используется как ингредиент в: ${t}.` }),
    whereRes: (n, src, b) => ({ q: `Где получить ${n}?`, a: [src ? `Падает с ${src}.` : null, b ? `Находится в ${b}.` : null].filter(Boolean).join(" ") }),
    whereCreature: (n, b) => ({ q: `Где найти ${n}?`, a: `В биоме: ${b}.` }),
    danger: (n, a) => ({ q: `${n} опасен?`, a: `Он ${a}.` }),
    depthBiome: (n, d) => ({ q: `На какой глубине ${n}?`, a: `Глубина: ${d}.` }),
    findBiome: (n, p) => ({ q: `Что можно найти в ${n}?`, a: `Ключевые точки: ${p}.` }),
    getVehicle: (n, s, f) => ({ q: `Как получить ${n}?`, a: `Собирается на ${s} из ${f} фрагментов.` }),
    depthVehicle: (n, d) => ({ q: `На какую глубину может ${n}?`, a: `До ${d}.` }),
    overview: (n, d) => ({ q: `Что такое ${n} в Subnautica 2?`, a: d }),
  },
};
// FAQ 兜底答案：复用按数据生成的 SEO 描述，避免出现「问题自指」式非答案。
const seoSummary = (kind, id, locale, dataObj) => {
  const meta = buildSeoMeta({
    pagePath: `guide/${kind}/${id}.html`,
    locale,
    items: items.items,
    entities: entities.entities,
    playerQuestions: playerQuestions.questions,
    localizedNames,
    usesByTitle,
  });
  return meta?.description ?? null;
};
const buildEntityFaq = (kind, id, locale) => {
  const l = locale === "zh-cn" || locale === "ru" ? locale : "en";
  const t = FAQ[l];
  const dataObj = kind === "items"
    ? items.items.find((x) => x.id === id)
    : entities.entities.find((x) => x.kind === kind && x.id === id);
  if (!dataObj) return null;
  const name = localizedName(dataObj.title, locale);
  const desc = (descTemplates[l]?.[kind] ?? descTemplates.en[kind])(name);
  const pairs = [];
  if (kind === "items") {
    const item = dataObj;
    if (item.recipes?.length) {
      const r = item.recipes[0];
      const ings = r.ingredients.map((i) => i.item).join(", ");
      pairs.push(t.craft(name, r.station, ings));
    }
    const used = (downstreamByKey.get((dataObj.title || "").toLowerCase()) ?? []).map((s) => localizedName(s.title, locale));
    if (used.length) pairs.push(t.usedIn(name, used.join(", ")));
  } else if (kind === "resources") {
    const f = dataObj.facts ?? {};
    if (f.source || (f.biomes && f.biomes.length)) pairs.push(t.whereRes(name, f.source, f.biomes?.join(", ")));
    const used = (downstreamByKey.get((dataObj.title || "").toLowerCase()) ?? []).map((s) => localizedName(s.title, locale));
    if (used.length) pairs.push(t.usedIn(name, used.join(", ")));
  } else if (kind === "creatures") {
    const f = dataObj.facts ?? {};
    if (f.biomes?.length) pairs.push(t.whereCreature(name, f.biomes.join(", ")));
    if (f.attitude) pairs.push(t.danger(name, f.attitude));
  } else if (kind === "biomes") {
    const f = dataObj.facts ?? {};
    if (f.depth) pairs.push(t.depthBiome(name, f.depth));
    if (f.pointsOfInterest?.length) pairs.push(t.findBiome(name, f.pointsOfInterest.join(", ")));
  } else if (kind === "vehicles") {
    const f = dataObj.facts ?? {};
    if (f.source && f.fragments) pairs.push(t.getVehicle(name, f.source, f.fragments));
    if (f.depth) pairs.push(t.depthVehicle(name, f.depth));
  }
  while (pairs.length < 2) pairs.push(t.overview(name, seoSummary(kind, id, locale, dataObj) ?? desc));
  const chosen = pairs.slice(0, 4);
  const itemsHtml = chosen.map((p) => `<div class="faq__item"><h3 class="faq__q">${escapeHtml(p.q)}</h3><p class="faq__a">${escapeHtml(p.a)}</p></div>`).join("");
  const html = `<section class="entity-faq" aria-labelledby="entity-faq-title"><h2 id="entity-faq-title">${escapeHtml(faqHeading[l])}</h2>${itemsHtml}</section>`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": chosen.map((p) => ({
      "@type": "Question",
      "name": p.q,
      "acceptedAnswer": { "@type": "Answer", "text": p.a },
    })),
  };
  return { html, jsonLd };
};

const generatedAt = new Date(Math.max(new Date(items.generatedAt).getTime(), new Date(entities.generatedAt).getTime(), new Date(playerQuestions.collectedAt).getTime())).toISOString();
const coverage = {
  total: items.publishedCount + entities.publishedCount,
  crafting: items.publishedCount,
  resources: entities.counts.resources,
  creatures: entities.counts.creatures,
  biomes: entities.counts.biomes,
};
await writeFile(path.join(root, "data/search-index.json"), `${JSON.stringify({ generatedAt, count: index.length, entries: index }, null, 2)}\n`);

const questionCopy = {
  en: { kicker: "Live player problems", title: "Answers players need right now", all: "Browse all player questions", solved: "Solved", partial: "Partial", open: "Open", comments: "comments", placeholder: "Where is the blueprint? Why won't it craft? Ask a player problem…" },
  "zh-cn": { kicker: "实时玩家痛点", title: "玩家现在最需要的答案", all: "查看全部玩家问题", solved: "已解决", partial: "部分解决", open: "仍待解决", comments: "条评论", placeholder: "蓝图在哪里？为什么无法制造？直接搜索玩家问题…" },
  ru: { kicker: "Проблемы игроков", title: "Ответы, которые нужны игрокам сейчас", all: "Все вопросы игроков", solved: "Решено", partial: "Частично", open: "Открыто", comments: "комментариев", placeholder: "Где чертёж? Почему не создаётся? Найдите проблему…" },
};
const escapeHtml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const featuredQuestions = playerQuestions.questions.filter((question) => Number.isInteger(question.featuredRank)).sort((a, b) => a.featuredRank - b.featuredRank);
const questionStatus = (question, locale) => questionCopy[locale][question.resolution];
const questionMetrics = (question, locale) => `↑ ${question.source.upvotes} · ${question.source.comments} ${questionCopy[locale].comments}`;
const homepageQuestionSection = (locale) => {
  const copy = questionCopy[locale];
  const [lead, ...rest] = featuredQuestions;
  return `<section class="player-pain-section" aria-labelledby="player-pain-title"><div class="player-pain__heading"><div><p class="eyebrow">${copy.kicker} · ${playerQuestions.questions.length}</p><h2 id="player-pain-title">${copy.title}</h2></div><a href="questions.html">${copy.all} →</a></div><div class="player-pain__grid"><a class="pain-feature" href="questions/${lead.id}.html" data-track="question-card" data-question-id="${lead.id}"><span class="pain-status pain-status--${lead.resolution}">${questionStatus(lead, locale)}</span><div><h3>${escapeHtml(lead.question[locale])}</h3><p class="pain-feature__answer">${escapeHtml(lead.answer[locale])}</p></div><span class="pain-meta"><span>Reddit</span><span>${questionMetrics(lead, locale)}</span><span>${lead.buildContext}</span></span></a><div class="pain-stack">${rest.map((question) => `<a class="pain-row" href="questions/${question.id}.html" data-track="question-card" data-question-id="${question.id}"><div><span class="pain-status pain-status--${question.resolution}">${questionStatus(question, locale)}</span><h3>${escapeHtml(question.question[locale])}</h3></div><p>${escapeHtml(question.answer[locale])}</p><span class="pain-row__arrow" aria-hidden="true">→</span><span class="pain-meta"><span>${questionMetrics(question, locale)}</span><span>${question.buildContext}</span></span></a>`).join("")}</div></div></section>`;
};
const homepageQuickLinks = (locale) => `<div class="quick-links">${featuredQuestions.slice(0, 3).map((question) => `<a href="questions/${question.id}.html" data-track="question-card" data-question-id="${question.id}">${escapeHtml(question.question[locale])} <span>→</span></a>`).join("")}</div>`;

const sitemap = await readSitemapContents(root);
const pagePaths = [...sitemap.matchAll(/<loc>https:\/\/specialzhou\.github\.io\/subnautica-2-guide\/([^<]*)<\/loc>/g)].map((match) => {
  const value = match[1];
  if (!value) return "index.html";
  return value.endsWith("/") ? `${value}index.html` : value;
});
pagePathSet = new Set(pagePaths);
const mediaFigure = (image, locale) => {
  const text = locale === "zh-cn"
    ? { alt: `${image.title} 的 Subnautica 2 Wiki 图片`, image: "Wiki 图片", source: "原始文件", boundary: "非实机验证截图" }
    : locale === "ru"
      ? { alt: `${image.title}: изображение из Subnautica 2 Wiki`, image: "Изображение Wiki", source: "исходный файл", boundary: "не снимок игровой проверки" }
      : { alt: `${image.title} image from the Subnautica 2 Wiki`, image: "Wiki image", source: "source file", boundary: "not an in-game verification capture" };
  return `<figure class="record-media"><a href="${image.filePage}" rel="noopener noreferrer"><img src="${image.url}" width="${image.width}" height="${image.height}" loading="lazy" alt="${text.alt}"></a><figcaption>${text.image} · <a href="${image.filePage}" rel="noopener noreferrer">${text.source}</a> · <a href="${media.license.url}" rel="license">${media.license.name}</a> · ${text.boundary}</figcaption></figure>`;
};
const mediaUnavailable = (locale) => {
  const text = locale === "zh-cn" ? "暂无可用的 Wiki 图片" : locale === "ru" ? "В Wiki нет доступного изображения" : "No Wiki image is available";
  return `<div class="record-media record-media--empty" data-image-status="unavailable"><span>${text}</span></div>`;
};

// --- hub 页结构化数据 ---
// 原先 57 个核心页完全没有 JSON-LD，而 912 个实体页挂着拿不到富结果的 FAQPage。
// 这里给首页补 WebSite+SearchAction 与 VideoGame，给列表页补 ItemList，全部带面包屑。
const SITE_NAME = "Subnautica 2 Evidence Guide";
const breadcrumbFor = (pagePath, name) => ({
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Subnautica 2 Guide", "item": SITE_URL },
    { "@type": "ListItem", "position": 2, "name": name, "item": `${SITE_URL}${pagePath}` },
  ],
});
const guidehubLabels = { items: "Craftable items", resources: "Resources", creatures: "Creatures", biomes: "Biomes", vehicles: "Vehicles" };
function buildHubJsonLd(unlocalizedPath, locale, pagePath) {
  if (unlocalizedPath === "index.html") {
    const node = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          "name": SITE_NAME,
          "url": SITE_URL,
          "inLanguage": locale === "zh-cn" ? "zh-CN" : locale === "ru" ? "ru" : "en",
          "publisher": publisherNode,
        },
        {
          "@type": "VideoGame",
          "name": "Subnautica 2",
          "url": `${SITE_URL}index.html`,
          "genre": ["Survival", "Open world", "Underwater"],
          "gamePlatform": ["Microsoft Windows", "PlayStation 5", "Xbox Series X|S"],
          "publisher": { "@type": "Organization", "name": "Unknown Worlds Entertainment" },
        },
      ],
    };
    return node;
  }
  const hubMatch = unlocalizedPath.match(/^guide\/(items|resources|creatures|biomes|vehicles)\/index\.html$/);
  if (hubMatch) {
    const kind = hubMatch[1];
    const source = kind === "items" ? items.items.filter((item) => item.status === "wiki-backed").map((item) => ({ title: item.title, id: item.id })) : entities.entities.filter((entity) => entity.kind === kind && entity.status === "wiki-backed").map((entity) => ({ title: entity.title, id: entity.id }));
    const name = localizedName(guidehubLabels[kind], locale) ?? guidehubLabels[kind];
    return {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "name": `${name} — Subnautica 2`,
      "numberOfItems": source.length,
      "itemListElement": source.slice(0, 200).map((entry, index) => ({ "@type": "ListItem", "position": index + 1, "name": localizedName(entry.title, locale), "url": `${SITE_URL}guide/${kind}/${entry.id}.html` })),
      "breadcrumb": breadcrumbFor(pagePath, name),
    };
  }
  if (corePageMeta[unlocalizedPath]) {
    const meta = corePageMeta[unlocalizedPath][locale] ?? corePageMeta[unlocalizedPath].en;
    return {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "name": meta.title,
      "description": meta.description,
      "url": `${SITE_URL}${pagePath.replace("index.html", "")}`,
      "inLanguage": locale === "zh-cn" ? "zh-CN" : locale === "ru" ? "ru" : "en",
      "isPartOf": { "@type": "WebSite", "name": SITE_NAME, "url": SITE_URL },
      "breadcrumb": breadcrumbFor(pagePath, meta.title),
    };
  }
  return null;
}

for (const pagePath of [...new Set(pagePaths)]) {
  const filePath = path.join(root, pagePath);
  let html = await readFile(filePath, "utf8");
  html = html
    .replace(new RegExp(`<link rel="stylesheet" href="${base}search\\.css(?:\\?v=\\d+)?">`, "g"), "")
    .replace(new RegExp(`<link rel="stylesheet" href="${base}questions\\.css(?:\\?v=\\d+)?">`, "g"), "")
    .replace(new RegExp(`<script defer src="${base}search\\.js(?:\\?v=\\d+)?"></script>`, "g"), "")
    .replace(new RegExp(`<script defer src="${base}analytics\\.js(?:\\?v=\\d+)?"></script>`, "g"), "")
    .replace(/<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-7R7JWG7M2S"><\/script><script>window\.dataLayer=[\s\S]*?gtag\('config','G-7R7JWG7M2S'\);<\/script>/g, "")
    .replace(/<button class="global-search-trigger"[^>]*>.*?<\/button>/, "")
    .replace(/<section class="player-pain-section"[\s\S]*?<\/section>/, "")
    .replace(/<(figure|div) class="record-media[^"]*"[^>]*>.*?<\/\1>/s, "");
  const locale = pagePath.match(/^(en|zh-cn|ru)\//)?.[1] ?? "en";
  const seoMeta = buildSeoMeta({
    pagePath,
    locale,
    items: items.items,
    entities: entities.entities,
    playerQuestions: playerQuestions.questions,
    localizedNames,
    usesByTitle,
  });
  html = applySeoMeta(html, seoMeta, pagePath);
  const searchCopy = locale === "zh-cn" ? "搜索" : locale === "ru" ? "Поиск" : "Search";
  html = html.replace("</head>", `<link rel="stylesheet" href="${base}questions.css?v=2"><link rel="stylesheet" href="${base}search.css?v=4"></head>`);
  html = html.replace("</nav>", `<button class="global-search-trigger" type="button" aria-label="${searchCopy}"><span aria-hidden="true">⌕</span><span>${searchCopy}</span><kbd>/</kbd></button></nav>`);
  const unlocalizedPath = pagePath.replace(/^(en|zh-cn|ru)\//, "");
  if (unlocalizedPath === "index.html") {
    html = html.replace(/<div class="quick-links">[\s\S]*?<\/div>/, homepageQuickLinks(locale));
    html = html.replace(/(<input data-global-search type="search" placeholder=")[^"]+(" autocomplete="off">)/, `$1${questionCopy[locale].placeholder}$2`);
    html = html.replace(/(<section class="guide-hero"[\s\S]*?<\/section>)/, `$1${homepageQuestionSection(locale)}`);
    html = html.replace(/(<div class="notice"[^>]*><div class="shell notice__inner"><span[^>]*><\/span>)\d+/, `$1${coverage.total}`);
    html = html.replace(/(<dd id="wiki-count">)\d+/, `$1${coverage.total}`);
    for (const [href, count] of [["crafting.html", coverage.crafting], ["resources.html", coverage.resources], ["creatures.html", coverage.creatures], ["biomes.html", coverage.biomes]]) {
      html = html.replace(new RegExp(`(<a href="${href}"><span>)\\d+`), `$1${count}`);
    }
  }
  const image = imageByPage.get(unlocalizedPath);
  if (/<article class="entity-hero">/.test(html)) html = html.replace(/(<article class="entity-hero">.*?<p class="lede">.*?<\/p>)/s, `$1${image ? mediaFigure(image, locale) : mediaUnavailable(locale)}`);
  const entityMatch = pagePath.match(/^(?:(?:en|zh-cn|ru)\/)?guide\/(items|creatures|vehicles|biomes|resources)\/(?!index\.html$)([^/]+)\.html$/);
  if (entityMatch) {
    const [, kind, id] = entityMatch;
    html = html.replace(/<section class="related-records"[^>]*>[\s\S]*?<\/section>/, "");
    html = html.replace(/<section class="entity-faq"[^>]*>[\s\S]*?<\/section>/, "");
    const faq = buildEntityFaq(kind, id, locale);
    let injection = buildRelatedRecords(kind, id, locale);
    if (faq) injection += faq.html;
    html = html.replace("</main>", `${injection}</main>`);
    const jsonLd = buildEntityJsonLd(kind, id, locale, pagePath);
    if (jsonLd) {
      const jsonString = JSON.stringify(jsonLd).replace(/</g, "\\u003c");
      html = html.replace(/<!-- entity-jsonld -->[\s\S]*?<!-- \/entity-jsonld -->/, "");
      html = html.replace("</body>", `<!-- entity-jsonld --><script type="application/ld+json">${jsonString}</script><!-- /entity-jsonld -->\n</body>`);
    }
    if (faq) {
      const faqString = JSON.stringify(faq.jsonLd).replace(/</g, "\\u003c");
      html = html.replace(/<!-- faq-jsonld -->[\s\S]*?<!-- \/faq-jsonld -->/, "");
      html = html.replace("</body>", `<!-- faq-jsonld --><script type="application/ld+json">${faqString}</script><!-- /faq-jsonld -->\n</body>`);
    }
  } else {
    const hubJsonLd = buildHubJsonLd(unlocalizedPath, locale, pagePath);
    html = html.replace(/<!-- hub-jsonld -->[\s\S]*?<!-- \/hub-jsonld -->/, "");
    if (hubJsonLd) {
      const hubString = JSON.stringify(hubJsonLd).replace(/</g, "\\u003c");
      html = html.replace("</body>", `<!-- hub-jsonld --><script type="application/ld+json">${hubString}</script><!-- /hub-jsonld -->\n</body>`);
    }
    const hubRelatedSection = buildHubRelated(unlocalizedPath, locale);
    if (hubRelatedSection) {
      html = html.replace(/<section class="related-records"[^>]*>[\s\S]*?<\/section>/, "");
      html = html.replace("</main>", () => `${hubRelatedSection}</main>`);
    }
  }
  // 全站页脚挂上 5 个实体总览页，给它们可被抓取的内链入口（否则新页只存在于 sitemap 里）。
  html = html.replace(/<!-- index-links -->[\s\S]*?<!-- \/index-links -->/, "");
  const indexLinkCopy = {
    en: { heading: "Full indexes", labels: { items: "All items", resources: "All resources", creatures: "All creatures", biomes: "All biomes", vehicles: "All vehicles" } },
    "zh-cn": { heading: "完整索引", labels: { items: "全部物品", resources: "全部材料", creatures: "全部生物", biomes: "全部生物群系", vehicles: "全部载具" } },
    ru: { heading: "Полные списки", labels: { items: "Все предметы", resources: "Все ресурсы", creatures: "Все существ", biomes: "Все биомы", vehicles: "Весь транспорт" } },
  };
  const copy = indexLinkCopy[locale] ?? indexLinkCopy.en;
  const indexLinksHtml = `<!-- index-links --><nav class="index-links" aria-label="${copy.heading}"><p class="eyebrow">${copy.heading}</p><ul>${["items", "resources", "creatures", "biomes", "vehicles"].map((kind) => `<li><a href="${base}${localizeHref(`guide/${kind}/index.html`, locale)}">${copy.labels[kind]}</a></li>`).join("")}</ul></nav><!-- /index-links -->`;
  html = html.replace(/<\/footer>/, `${indexLinksHtml}</footer>`);
  html = html.replace("</body>", `<script defer src="${base}analytics.js?v=1"></script><script defer src="${base}search.js?v=5"></script></body>`);
  await writeFile(filePath, html);
}

await writeFile(publishedDatesPath, `${JSON.stringify({ schemaVersion: "1.0.0", dates: publishedDates.dates }, null, 2)}\n`);
process.stdout.write(`Enhanced ${new Set(pagePaths).size} pages and indexed ${index.length} records.\n`);
