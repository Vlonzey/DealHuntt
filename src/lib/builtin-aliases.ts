/**
 * Built-in shopping aliases, nicknames and common shorthand.
 * Admin-added aliases (ProductAlias table) are layered on top at runtime.
 * Aliases only expand what a shopper means — they never create products.
 */

export interface BuiltinAlias {
  alias: string;
  canonical: string;
  kind: "PRODUCT" | "BRAND" | "SYNONYM";
  categorySlug?: string;
}

export const BUILTIN_ALIASES: BuiltinAlias[] = [
  // Signature footwear nicknames
  { alias: "kyrie", canonical: "kyrie irving sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kyries", canonical: "kyrie irving sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kyrie's", canonical: "kyrie irving sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kyrie irving", canonical: "kyrie irving sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kyrie irvings", canonical: "kyrie irving sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "lebrons", canonical: "lebron james sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "lebron's", canonical: "lebron james sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "lebron", canonical: "lebron james sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "lebron james", canonical: "lebron james sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "king james", canonical: "lebron james sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kd", canonical: "kevin durant sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kds", canonical: "kevin durant sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kobe", canonical: "kobe bryant sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "kobes", canonical: "kobe bryant sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "jordans", canonical: "air jordan sneakers", kind: "PRODUCT", categorySlug: "footwear" },
  { alias: "js", canonical: "air jordan sneakers", kind: "PRODUCT", categorySlug: "footwear" },

  // Gaming shorthand
  { alias: "ps5 controller", canonical: "dualsense controller", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "ps5 controllers", canonical: "dualsense controller", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "dualsense", canonical: "dualsense controller", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "ps5", canonical: "playstation 5", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "ps4", canonical: "playstation 4", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "xbox series x", canonical: "xbox series x", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "gpu", canonical: "graphics card", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "gpus", canonical: "graphics card", kind: "SYNONYM", categorySlug: "gaming" },
  { alias: "pc", canonical: "computer", kind: "SYNONYM", categorySlug: "technology" },

  // Food and everyday shorthand
  { alias: "takis", canonical: "takis", kind: "BRAND", categorySlug: "essentials" },
  { alias: "taki", canonical: "takis", kind: "BRAND", categorySlug: "essentials" },
  { alias: "coke", canonical: "coca cola", kind: "SYNONYM", categorySlug: "essentials" },
  { alias: "soda", canonical: "soft drink", kind: "SYNONYM", categorySlug: "essentials" },
  { alias: "chips", canonical: "chips", kind: "SYNONYM", categorySlug: "essentials" },
  { alias: "led lights", canonical: "led lights", kind: "SYNONYM", categorySlug: "home" },
  { alias: "led light", canonical: "led lights", kind: "SYNONYM", categorySlug: "home" },
  { alias: "tv", canonical: "television", kind: "SYNONYM", categorySlug: "technology" },
  { alias: "tvs", canonical: "television", kind: "SYNONYM", categorySlug: "technology" },

  // Product type spelling variants
  { alias: "tshirt", canonical: "t-shirt", kind: "SYNONYM", categorySlug: "fashion" },
  { alias: "tshirts", canonical: "t-shirt", kind: "SYNONYM", categorySlug: "fashion" },
  { alias: "sneaker", canonical: "sneakers", kind: "SYNONYM", categorySlug: "footwear" },
  { alias: "kicks", canonical: "sneakers", kind: "SYNONYM", categorySlug: "footwear" },
  { alias: "headphone", canonical: "headphones", kind: "SYNONYM", categorySlug: "technology" },
  { alias: "earphones", canonical: "earbuds", kind: "SYNONYM", categorySlug: "technology" },
  { alias: "notebook", canonical: "laptop", kind: "SYNONYM", categorySlug: "technology" },
  { alias: "cell phone", canonical: "smartphone", kind: "SYNONYM", categorySlug: "technology" },
  { alias: "mobile phone", canonical: "smartphone", kind: "SYNONYM", categorySlug: "technology" },
  { alias: "rucksack", canonical: "backpack", kind: "SYNONYM", categorySlug: "accessories" },
  { alias: "daypack", canonical: "backpack", kind: "SYNONYM", categorySlug: "accessories" },
  { alias: "sunnies", canonical: "sunglasses", kind: "SYNONYM", categorySlug: "accessories" },
  { alias: "fridge", canonical: "refrigerator", kind: "SYNONYM", categorySlug: "home" },
  { alias: "mattress", canonical: "mattress", kind: "SYNONYM", categorySlug: "home" },
  { alias: "earbud", canonical: "earbuds", kind: "SYNONYM", categorySlug: "technology" },
];

/** Common words mapped to alternate query forms (used for typo/abbreviation tolerance). */
export const QUERY_SYNONYMS: Record<string, string[]> = {
  shoes: ["shoe", "sneakers", "footwear"],
  shoe: ["shoes", "sneaker", "footwear"],
  sneakers: ["sneaker", "shoes", "kicks"],
  sneaker: ["sneakers", "shoes"],
  headphones: ["headphone", "headset", "earphones"],
  headphone: ["headphones", "headset"],
  earbuds: ["earbud", "earphones"],
  laptop: ["laptops", "notebook", "computer"],
  laptops: ["laptop", "notebook", "computers"],
  computer: ["computers", "pc", "laptop"],
  tv: ["television", "tvs"],
  television: ["tv", "televisions"],
  controller: ["controllers", "gamepad"],
  controllers: ["controller", "gamepads"],
  backpack: ["backpacks", "bag", "daypack", "rucksack"],
  backpacks: ["backpack", "bags", "daypacks", "rucksacks"],
  bag: ["bags", "backpack", "tote"],
  shoesize: ["size"],
  jersey: ["jerseys", "shirt"],
  hoodie: ["hoodies", "sweatshirt", "fleece"],
  hoodies: ["hoodie", "sweatshirts", "fleeces"],
  jacket: ["jackets", "coat", "bomber"],
  jackets: ["jacket", "coats", "bombers"],
  chair: ["chairs", "seating"],
  chairs: ["chair", "seating"],
  bed: ["beds", "mattress", "bedframe"],
  beds: ["bed", "mattresses", "bedframes"],
  light: ["lights", "lamp", "lighting"],
  lights: ["light", "lamps", "lighting"],
  shirt: ["shirts", "t-shirt", "tee", "top"],
  shirts: ["shirt", "t-shirts", "tees", "tops"],
  tshirt: ["t-shirt", "t-shirts", "tee", "tees"],
  game: ["games", "gaming"],
  games: ["game", "gaming"],
  album: ["albums", "music", "record"],
  albums: ["album", "music", "records"],
  book: ["books", "ebook", "novel"],
  books: ["book", "ebooks", "novels"],
  app: ["apps", "application"],
  apps: ["app", "applications"],
  mouse: ["mice"],
  mice: ["mouse"],
  monitor: ["monitors", "display", "screen"],
  monitors: ["monitor", "displays", "screens"],
  keyboard: ["keyboards"],
  keyboards: ["keyboard"],
  wireless: ["bluetooth", "cordless"],
  bluetooth: ["wireless"],
  refurbished: ["refurb", "renewed"],
  used: ["preowned", "pre-owned", "secondhand"],
  cheap: ["affordable", "budget"],
  gb: ["gigabyte", "gigabytes"],
  ram: ["memory"],
  ssd: ["storage"],
  rtx: ["geforce", "nvidia"],
  gtx: ["geforce", "nvidia"],
};
