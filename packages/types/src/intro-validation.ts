/**
 * Deep structural validation for intro page sections, following SPEC SCRUM-129 section 4.
 * Every rule reports a dot-separated field path so the API can answer 400 with the exact
 * location of the violation.
 */

export interface IntroValidationIssue {
  path: string;
  message: string;
}

const INTRO_SECTION_KEYS = [
  "banner",
  "history",
  "spirituality",
  "vietnam",
  "saints",
  "media",
  "links",
] as const;
const INTRO_ANCHOR_TARGETS = [
  "lich-su",
  "linh-dao",
  "viet-nam",
  "cac-thanh-tieu-bieu",
  "hoa-thieng",
] as const;
const INTRO_ICON_NAMES = [
  "mountain",
  "book",
  "church",
  "sailboat",
  "flame",
  "globe",
  "prayer",
  "poverty",
  "community",
  "friars",
  "laity",
] as const;
const INTRO_COMMUNITY_KINDS = ["nu", "nam", "dong-ba"] as const;
const INTRO_SAINT_RANKS = ["thanh", "chan-phuoc"] as const;

const ITEM_ID_PATTERN = /^[a-z0-9-]{1,64}$/;
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FEAST_PATTERN = /^(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])$/;
const HTML_PATTERN = /<\/?[a-z][^>]*>/i;
const JS_SCHEME_PATTERN = /\bjavascript\s*:/i;

type Shape = Record<string, unknown>;

function isPlainObject(value: unknown): value is Shape {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

class Collector {
  readonly issues: IntroValidationIssue[] = [];
  add(path: string, message: string) {
    if (this.issues.length < 50) this.issues.push({ path, message });
  }
}

function checkNoExtraKeys(
  collect: Collector,
  value: Shape,
  allowed: readonly string[],
  path: string,
) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key))
      collect.add(path ? `${path}.${key}` : key, "unknown property");
  }
}

function checkPlainText(collect: Collector, value: string, path: string) {
  if (HTML_PATTERN.test(value) || JS_SCHEME_PATTERN.test(value))
    collect.add(path, "must be plain text without HTML");
}

function checkString(
  collect: Collector,
  value: unknown,
  path: string,
  options: { max: number; blank?: boolean; optional?: boolean },
) {
  if (value === null && options.optional) return;
  if (typeof value !== "string") {
    collect.add(path, "must be a string");
    return;
  }
  checkPlainText(collect, value, path);
  const length = value.trim().length;
  if (options.blank !== true && length === 0)
    collect.add(path, "must not be blank");
  if (value.length > options.max)
    collect.add(path, `must be at most ${options.max} characters`);
  if (length > options.max)
    collect.add(path, `must be at most ${options.max} characters after trim`);
}

function checkBoolean(collect: Collector, value: unknown, path: string) {
  if (typeof value !== "boolean") collect.add(path, "must be a boolean");
}

function checkHttpsUrl(
  collect: Collector,
  value: unknown,
  path: string,
  max = 2048,
) {
  if (typeof value !== "string") {
    collect.add(path, "must be a string");
    return;
  }
  if (value.length > max)
    collect.add(path, `must be at most ${max} characters`);
  if ([...value].some((character) => character.charCodeAt(0) < 32)) {
    collect.add(path, "must not contain control characters");
    return;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    collect.add(path, "must be a valid URL");
    return;
  }
  if (url.protocol !== "https:" || !url.hostname)
    collect.add(path, "must be an HTTPS URL");
  if (url.username || url.password)
    collect.add(path, "must not contain credentials");
}

function checkImage(
  collect: Collector,
  value: unknown,
  path: string,
  required: boolean,
) {
  if (value === null || value === undefined) {
    if (required) collect.add(path, "image is required");
    return;
  }
  if (!isPlainObject(value)) {
    collect.add(path, "must be an object or null");
    return;
  }
  checkNoExtraKeys(collect, value, ["id", "alt"], path);
  if (typeof value.id !== "string" || !UUID_V4_PATTERN.test(value.id))
    collect.add(`${path}.id`, "must be a UUID v4");
  if (typeof value.alt !== "string")
    collect.add(`${path}.alt`, "must be a string");
  else {
    checkPlainText(collect, value.alt, `${path}.alt`);
    if (value.alt.trim().length === 0)
      collect.add(`${path}.alt`, "must not be blank");
    if (value.alt.length > 250)
      collect.add(`${path}.alt`, "must be at most 250 characters");
  }
}

function checkItemId(collect: Collector, value: unknown, path: string) {
  if (typeof value !== "string" || !ITEM_ID_PATTERN.test(value))
    collect.add(path, "must match [a-z0-9-] and be 1-64 characters");
}

function checkUniqueIds(collect: Collector, items: Shape[], path: string) {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    const id = item.id;
    if (typeof id !== "string") return;
    if (seen.has(id))
      collect.add(`${path}.${index}.id`, "must be unique within the array");
    seen.add(id);
  });
}

function checkArray(
  collect: Collector,
  value: unknown,
  path: string,
  max: number,
): Shape[] {
  if (!Array.isArray(value)) {
    collect.add(path, "must be an array");
    return [];
  }
  if (value.length > max)
    collect.add(path, `must contain at most ${max} items`);
  return value.filter((item): item is Shape => {
    if (!isPlainObject(item)) {
      collect.add(path, "items must be objects");
      return false;
    }
    return true;
  });
}

function checkEnum(
  collect: Collector,
  value: unknown,
  path: string,
  allowed: readonly string[],
  label: string,
) {
  if (typeof value !== "string" || !allowed.includes(value))
    collect.add(path, `must be one of ${label}`);
}

function checkFeast(collect: Collector, value: unknown, path: string) {
  if (value === null) return;
  if (typeof value !== "string") {
    collect.add(path, "must be a string or null");
    return;
  }
  if (value.length > 5) {
    collect.add(path, "must be at most 5 characters");
    return;
  }
  const match = FEAST_PATTERN.exec(value);
  if (!match) {
    collect.add(path, "must be a real D/M or DD/MM date");
    return;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const daysInMonth =
    month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31;
  if (day > daysInMonth) collect.add(path, "must be a real calendar date");
}

function checkBanner(collect: Collector, section: Shape) {
  checkNoExtraKeys(
    collect,
    section,
    [
      "visible",
      "pageTitle",
      "badge",
      "title",
      "quote",
      "quoteSource",
      "summary",
      "image",
      "primaryAction",
      "secondaryAction",
      "milestones",
    ],
    "banner",
  );
  checkString(collect, section.pageTitle, "banner.pageTitle", { max: 200 });
  checkString(collect, section.badge, "banner.badge", { max: 160 });
  checkString(collect, section.title, "banner.title", { max: 250 });
  checkString(collect, section.quote, "banner.quote", { max: 1000 });
  checkString(collect, section.quoteSource, "banner.quoteSource", {
    max: 200,
    blank: true,
  });
  checkString(collect, section.summary, "banner.summary", { max: 2000 });
  checkImage(collect, section.image, "banner.image", false);
  for (const key of ["primaryAction", "secondaryAction"] as const) {
    const action = section[key];
    const path = `banner.${key}`;
    if (!isPlainObject(action)) {
      collect.add(path, "must be an object");
      continue;
    }
    checkNoExtraKeys(collect, action, ["label", "target"], path);
    checkString(collect, action.label, `${path}.label`, { max: 100 });
    checkEnum(
      collect,
      action.target,
      `${path}.target`,
      INTRO_ANCHOR_TARGETS,
      INTRO_ANCHOR_TARGETS.join("/"),
    );
  }
  const milestones = checkArray(
    collect,
    section.milestones,
    "banner.milestones",
    6,
  );
  milestones.forEach((item, index) => {
    const path = `banner.milestones.${index}`;
    checkNoExtraKeys(collect, item, ["id", "year", "text", "icon"], path);
    checkItemId(collect, item.id, `${path}.id`);
    checkString(collect, item.year, `${path}.year`, { max: 40 });
    checkString(collect, item.text, `${path}.text`, { max: 250 });
    checkEnum(
      collect,
      item.icon,
      `${path}.icon`,
      INTRO_ICON_NAMES,
      "a valid icon name",
    );
  });
  checkUniqueIds(collect, milestones, "banner.milestones");
}

function checkSectionBase(collect: Collector, section: Shape, key: string) {
  checkString(collect, section.title, `${key}.title`, { max: 200 });
  checkString(collect, section.subtitle, `${key}.subtitle`, {
    max: 500,
    blank: true,
  });
}

function checkHistory(collect: Collector, section: Shape) {
  checkNoExtraKeys(
    collect,
    section,
    ["visible", "title", "subtitle", "action", "periods"],
    "history",
  );
  checkSectionBase(collect, section, "history");
  const action = section.action;
  if (action !== null) {
    if (!isPlainObject(action))
      collect.add("history.action", "must be an object or null");
    else {
      checkNoExtraKeys(collect, action, ["label", "url"], "history.action");
      checkString(collect, action.label, "history.action.label", { max: 120 });
      checkHttpsUrl(collect, action.url, "history.action.url");
    }
  }
  const periods = checkArray(collect, section.periods, "history.periods", 12);
  periods.forEach((item, index) => {
    const path = `history.periods.${index}`;
    checkNoExtraKeys(
      collect,
      item,
      ["id", "period", "title", "body", "footnote", "icon"],
      path,
    );
    checkItemId(collect, item.id, `${path}.id`);
    checkString(collect, item.period, `${path}.period`, { max: 80 });
    checkString(collect, item.title, `${path}.title`, { max: 200 });
    checkString(collect, item.body, `${path}.body`, { max: 3000 });
    checkString(collect, item.footnote, `${path}.footnote`, {
      max: 300,
      blank: true,
    });
    checkEnum(
      collect,
      item.icon,
      `${path}.icon`,
      INTRO_ICON_NAMES,
      "a valid icon name",
    );
  });
  checkUniqueIds(collect, periods, "history.periods");
}

function checkSpirituality(collect: Collector, section: Shape) {
  checkNoExtraKeys(
    collect,
    section,
    ["visible", "title", "subtitle", "pillars"],
    "spirituality",
  );
  checkSectionBase(collect, section, "spirituality");
  const pillars = checkArray(
    collect,
    section.pillars,
    "spirituality.pillars",
    6,
  );
  pillars.forEach((item, index) => {
    const path = `spirituality.pillars.${index}`;
    checkNoExtraKeys(
      collect,
      item,
      ["id", "title", "body", "footnote", "icon"],
      path,
    );
    checkItemId(collect, item.id, `${path}.id`);
    checkString(collect, item.title, `${path}.title`, { max: 200 });
    checkString(collect, item.body, `${path}.body`, { max: 3000 });
    if (item.footnote !== undefined)
      checkString(collect, item.footnote, `${path}.footnote`, {
        max: 300,
        blank: true,
        optional: true,
      });
    checkEnum(
      collect,
      item.icon,
      `${path}.icon`,
      INTRO_ICON_NAMES,
      "a valid icon name",
    );
  });
  checkUniqueIds(collect, pillars, "spirituality.pillars");
}

function checkCommunity(collect: Collector, item: Shape, path: string) {
  checkNoExtraKeys(
    collect,
    item,
    [
      "id",
      "kind",
      "tag",
      "rowLabel",
      "name",
      "place",
      "body",
      "kicker",
      "image",
      "founded",
      "patron",
      "diocese",
      "history",
      "schedule",
      "address",
      "contact",
    ],
    path,
  );
  checkItemId(collect, item.id, `${path}.id`);
  checkEnum(
    collect,
    item.kind,
    `${path}.kind`,
    INTRO_COMMUNITY_KINDS,
    "nu/nam/dong-ba",
  );
  checkString(collect, item.tag, `${path}.tag`, { max: 160, blank: true });
  checkString(collect, item.rowLabel, `${path}.rowLabel`, { max: 40 });
  checkString(collect, item.name, `${path}.name`, { max: 200 });
  checkString(collect, item.place, `${path}.place`, { max: 300, blank: true });
  checkString(collect, item.body, `${path}.body`, { max: 1000 });
  checkString(collect, item.kicker, `${path}.kicker`, { max: 200 });
  checkImage(collect, item.image, `${path}.image`, false);
  checkString(collect, item.founded, `${path}.founded`, {
    max: 80,
    optional: true,
  });
  checkString(collect, item.patron, `${path}.patron`, {
    max: 200,
    optional: true,
  });
  checkString(collect, item.diocese, `${path}.diocese`, {
    max: 200,
    optional: true,
  });
  checkString(collect, item.history, `${path}.history`, {
    max: 8000,
    optional: true,
    blank: true,
  });
  checkString(collect, item.address, `${path}.address`, {
    max: 500,
    optional: true,
  });
  checkString(collect, item.contact, `${path}.contact`, {
    max: 1000,
    optional: true,
  });
  const schedule = checkArray(collect, item.schedule, `${path}.schedule`, 20);
  schedule.forEach((entry, index) => {
    const entryPath = `${path}.schedule.${index}`;
    checkNoExtraKeys(collect, entry, ["label", "value"], entryPath);
    checkString(collect, entry.label, `${entryPath}.label`, { max: 120 });
    checkString(collect, entry.value, `${entryPath}.value`, { max: 80 });
  });
}

function checkVietnam(collect: Collector, section: Shape) {
  checkNoExtraKeys(
    collect,
    section,
    ["visible", "title", "subtitle", "items"],
    "vietnam",
  );
  checkSectionBase(collect, section, "vietnam");
  const items = checkArray(collect, section.items, "vietnam.items", 100);
  items.forEach((item, index) =>
    checkCommunity(collect, item, `vietnam.items.${index}`),
  );
  checkUniqueIds(collect, items, "vietnam.items");
}

function checkSaints(collect: Collector, section: Shape) {
  checkNoExtraKeys(
    collect,
    section,
    ["visible", "title", "subtitle", "items"],
    "saints",
  );
  checkSectionBase(collect, section, "saints");
  const items = checkArray(collect, section.items, "saints.items", 150);
  let featuredCount = 0;
  items.forEach((item, index) => {
    const path = `saints.items.${index}`;
    checkNoExtraKeys(
      collect,
      item,
      [
        "id",
        "name",
        "shortName",
        "rank",
        "years",
        "feast",
        "role",
        "bio",
        "featured",
        "source",
        "image",
      ],
      path,
    );
    checkItemId(collect, item.id, `${path}.id`);
    checkString(collect, item.name, `${path}.name`, { max: 200 });
    checkString(collect, item.shortName, `${path}.shortName`, {
      max: 120,
      optional: true,
    });
    checkEnum(
      collect,
      item.rank,
      `${path}.rank`,
      INTRO_SAINT_RANKS,
      "thanh/chan-phuoc",
    );
    checkString(collect, item.years, `${path}.years`, {
      max: 80,
      optional: true,
    });
    checkFeast(collect, item.feast, `${path}.feast`);
    checkString(collect, item.role, `${path}.role`, { max: 300 });
    checkString(collect, item.bio, `${path}.bio`, { max: 5000 });
    checkBoolean(collect, item.featured, `${path}.featured`);
    if (item.featured === true) featuredCount += 1;
    checkString(collect, item.source, `${path}.source`, {
      max: 300,
      blank: true,
    });
    checkImage(collect, item.image, `${path}.image`, false);
  });
  if (featuredCount > 4)
    collect.add("saints.items", "at most four saints may be featured");
  checkUniqueIds(collect, items, "saints.items");
}

function checkMedia(collect: Collector, section: Shape) {
  checkNoExtraKeys(
    collect,
    section,
    [
      "visible",
      "title",
      "subtitle",
      "galleryEnabled",
      "flowerEnabled",
      "gallery",
      "flowerTitle",
      "flowerKicker",
      "flowers",
    ],
    "media",
  );
  checkString(collect, section.title, "media.title", { max: 200 });
  checkString(collect, section.subtitle, "media.subtitle", { max: 120 });
  checkBoolean(collect, section.galleryEnabled, "media.galleryEnabled");
  checkBoolean(collect, section.flowerEnabled, "media.flowerEnabled");
  checkString(collect, section.flowerTitle, "media.flowerTitle", { max: 120 });
  checkString(collect, section.flowerKicker, "media.flowerKicker", {
    max: 120,
  });
  if (
    section.visible === true &&
    section.galleryEnabled !== true &&
    section.flowerEnabled !== true
  )
    collect.add(
      "media.visible",
      "a visible media section requires galleryEnabled or flowerEnabled",
    );

  const gallery = checkArray(collect, section.gallery, "media.gallery", 24);
  const imageIds = new Set<string>();
  gallery.forEach((item, index) => {
    const path = `media.gallery.${index}`;
    checkNoExtraKeys(collect, item, ["id", "image", "figcaption"], path);
    checkItemId(collect, item.id, `${path}.id`);
    checkImage(collect, item.image, `${path}.image`, true);
    if (isPlainObject(item.image) && typeof item.image.id === "string") {
      if (imageIds.has(item.image.id))
        collect.add(`${path}.image.id`, "must not repeat within the gallery");
      imageIds.add(item.image.id);
    }
    checkString(collect, item.figcaption, `${path}.figcaption`, {
      max: 500,
      blank: true,
    });
  });
  checkUniqueIds(collect, gallery, "media.gallery");

  const flowers = checkArray(collect, section.flowers, "media.flowers", 100);
  flowers.forEach((item, index) => {
    const path = `media.flowers.${index}`;
    checkNoExtraKeys(
      collect,
      item,
      ["id", "saint", "quote", "years", "feast", "num"],
      path,
    );
    checkItemId(collect, item.id, `${path}.id`);
    checkString(collect, item.saint, `${path}.saint`, { max: 200 });
    checkString(collect, item.quote, `${path}.quote`, { max: 3000 });
    checkString(collect, item.years, `${path}.years`, {
      max: 60,
      optional: true,
    });
    checkFeast(collect, item.feast, `${path}.feast`);
    checkString(collect, item.num, `${path}.num`, { max: 80, optional: true });
  });
  checkUniqueIds(collect, flowers, "media.flowers");
  if (
    section.flowerEnabled === true &&
    Array.isArray(section.flowers) &&
    section.flowers.length === 0
  )
    collect.add(
      "media.flowers",
      "an enabled flower block requires at least one flower",
    );
}

function checkLinks(collect: Collector, section: Shape) {
  checkNoExtraKeys(collect, section, ["visible", "items"], "links");
  const items = checkArray(collect, section.items, "links.items", 50);
  items.forEach((item, index) => {
    const path = `links.items.${index}`;
    checkNoExtraKeys(collect, item, ["id", "label", "url"], path);
    checkItemId(collect, item.id, `${path}.id`);
    checkString(collect, item.label, `${path}.label`, { max: 160 });
    checkHttpsUrl(collect, item.url, `${path}.url`);
  });
  checkUniqueIds(collect, items, "links.items");
  if (
    section.visible === true &&
    Array.isArray(section.items) &&
    section.items.length === 0
  )
    collect.add("links.items", "visible links require at least one link");
}

export function validateIntroSections(
  sections: unknown,
): IntroValidationIssue[] {
  const collect = new Collector();
  if (!isPlainObject(sections)) {
    collect.add("sections", "must be an object");
    return collect.issues;
  }
  const keys = Object.keys(sections);
  for (const key of keys) {
    if (!(INTRO_SECTION_KEYS as readonly string[]).includes(key))
      collect.add(key, "unknown section");
  }
  for (const key of INTRO_SECTION_KEYS) {
    if (!(key in sections)) collect.add(key, "section is required");
  }
  for (const key of INTRO_SECTION_KEYS) {
    const section = sections[key];
    if (!isPlainObject(section)) {
      collect.add(key, "must be an object");
      continue;
    }
    checkBoolean(collect, section.visible, `${key}.visible`);
  }
  if (isPlainObject(sections.banner)) checkBanner(collect, sections.banner);
  if (isPlainObject(sections.history)) checkHistory(collect, sections.history);
  if (isPlainObject(sections.spirituality))
    checkSpirituality(collect, sections.spirituality);
  if (isPlainObject(sections.vietnam)) checkVietnam(collect, sections.vietnam);
  if (isPlainObject(sections.saints)) checkSaints(collect, sections.saints);
  if (isPlainObject(sections.media)) checkMedia(collect, sections.media);
  if (isPlainObject(sections.links)) checkLinks(collect, sections.links);
  const visibleCount = INTRO_SECTION_KEYS.filter(
    (key) => isPlainObject(sections[key]) && sections[key].visible === true,
  ).length;
  if (visibleCount === 0)
    collect.add("sections", "at least one section must be visible");
  return collect.issues;
}

export function isUuidV4(value: unknown): value is string {
  return typeof value === "string" && UUID_V4_PATTERN.test(value);
}
