/**
 * DEAL HUNT demo catalog.
 * Every product, price and offer in this file is SAMPLE DATA for testing the
 * platform. They are never presented as current real-world prices.
 */

export interface SeedOffer {
  retailer: string;
  price: number; // cents
  originalPrice?: number | null;
  shippingCost?: number | null;
  availability?: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
}

export interface SeedVariant {
  name: string;
  color?: string;
  size?: string;
  sku: string;
  offers: SeedOffer[];
}

export interface SeedProduct {
  slug: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  features: string[];
  specs: Record<string, string>;
  material?: string;
  rating: number;
  reviewCount: number;
  imageUrl: string;
  imageAlt: string;
  variants: SeedVariant[];
  addedDaysAgo: number;
  recentDropDaysAgo?: number;
  featured?: boolean;
}

export const seedCategories = [
  {
    slug: "fashion",
    name: "Fashion",
    tagline: "Everyday layers and wardrobe staples",
    description: "Tees, hoodies and jackets worth adding to your rotation — compared across retailers.",
    icon: "Shirt",
    color: "#ffb86b",
    imageUrl: "/images/products/essential-black-cotton-tee.jpg",
    sortOrder: 1,
  },
  {
    slug: "footwear",
    name: "Footwear",
    tagline: "Sneakers and runners for every stride",
    description: "Court classics, daily runners and performance shoes with retailer prices side by side.",
    icon: "Footprints",
    color: "#7dd3fc",
    imageUrl: "/images/products/react-running-shoe.jpg",
    sortOrder: 2,
  },
  {
    slug: "sports",
    name: "Basketball & Sports",
    tagline: "Built for the court and the gym",
    description: "Basketball shoes and training gear for game day, practice and everything between.",
    icon: "Dribbble",
    color: "#c8ff3d",
    imageUrl: "/images/products/high-grip-basketball-shoe.jpg",
    sortOrder: 3,
  },
  {
    slug: "technology",
    name: "Technology",
    tagline: "Audio, displays and desk gear",
    description: "Headphones, monitors and peripherals with clear price comparisons and price history.",
    icon: "Cpu",
    color: "#60a5fa",
    imageUrl: "/images/products/noise-cancelling-headphones.jpg",
    sortOrder: 4,
  },
  {
    slug: "gaming",
    name: "Gaming",
    tagline: "High-refresh screens and low-latency gear",
    description: "Monitors, headsets and controllers for a faster, sharper setup.",
    icon: "Gamepad2",
    color: "#a78bfa",
    imageUrl: "/images/products/240hz-gaming-monitor.jpg",
    sortOrder: 5,
  },
  {
    slug: "home",
    name: "Home",
    tagline: "Lighting and kitchen essentials",
    description: "Simple pieces that make everyday spaces feel considered.",
    icon: "Lamp",
    color: "#fbbf24",
    imageUrl: "/images/products/dimmable-desk-lamp.jpg",
    sortOrder: 6,
  },
  {
    slug: "accessories",
    name: "Accessories",
    tagline: "Carry, shade and keep it minimal",
    description: "Bags, eyewear and small leather goods that go with everything.",
    icon: "Backpack",
    color: "#fb7185",
    imageUrl: "/images/products/everyday-commuter-backpack.jpg",
    sortOrder: 7,
  },
  {
    slug: "essentials",
    name: "Everyday Essentials",
    tagline: "Useful things you reach for daily",
    description: "Bottles, socks and daily care — the small stuff that matters.",
    icon: "Package",
    color: "#34d399",
    imageUrl: "/images/products/insulated-water-bottle.jpg",
    sortOrder: 8,
  },
];

export const seedRetailers = [
  {
    slug: "amazon",
    name: "Amazon",
    color: "#ff9900",
    website: "https://www.amazon.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
  {
    slug: "walmart",
    name: "Walmart",
    color: "#47a3ff",
    website: "https://www.walmart.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
  {
    slug: "target",
    name: "Target",
    color: "#ff5a5f",
    website: "https://www.target.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
  {
    slug: "nike",
    name: "Nike",
    color: "#f4f4f5",
    website: "https://www.nike.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
  {
    slug: "adidas",
    name: "Adidas",
    color: "#e8f4ff",
    website: "https://www.adidas.com",
    capabilities: ["Product search", "Offer pricing", "Availability"],
  },
  {
    slug: "bestbuy",
    name: "Best Buy",
    color: "#ffe000",
    website: "https://www.bestbuy.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
  {
    slug: "dicks",
    name: "Dick's Sporting Goods",
    color: "#3ddc84",
    website: "https://www.dickssportinggoods.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
  {
    slug: "ebay",
    name: "eBay",
    color: "#7dd3fc",
    website: "https://www.ebay.com",
    capabilities: ["Product search", "Offer pricing", "Condition notes", "Affiliate links"],
  },
  {
    slug: "newbalance",
    name: "New Balance",
    color: "#ff5c5c",
    website: "https://www.newbalance.com",
    capabilities: ["Product search", "Offer pricing", "Availability"],
  },
  {
    slug: "footlocker",
    name: "Foot Locker",
    color: "#f4f4f5",
    website: "https://www.footlocker.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
  {
    slug: "underarmour",
    name: "Under Armour",
    color: "#ff6b6b",
    website: "https://www.underarmour.com",
    capabilities: ["Product search", "Offer pricing", "Availability", "Affiliate links"],
  },
] as const;

export const seedProducts: SeedProduct[] = [
  {
    slug: "essential-black-cotton-tee",
    name: "Essential Black Cotton Tee",
    brand: "Northloom",
    category: "fashion",
    description:
      "A midweight black cotton tee with a relaxed unisex cut. Pre-shrunk jersey that keeps its shape wash after wash, made for layering or wearing on its own.",
    features: ["Midweight 180gsm cotton jersey", "Pre-shrunk relaxed unisex fit", "Reinforced shoulder seams"],
    specs: { Fit: "Relaxed unisex", Neckline: "Crew neck", Weight: "180 gsm", Care: "Machine wash cold", Origin: "Imported" },
    material: "100% combed cotton",
    rating: 4.6,
    reviewCount: 412,
    imageUrl: "/images/products/essential-black-cotton-tee.jpg",
    imageAlt: "Black cotton t-shirt on a wooden hanger",
    addedDaysAgo: 46,
    variants: [
      {
        name: "Black / S",
        color: "Black",
        size: "S",
        sku: "NL-TEE-BLK-S",
        offers: [
          { retailer: "amazon", price: 1600, originalPrice: 2400, shippingCost: 0 },
          { retailer: "walmart", price: 1700, originalPrice: 2400, shippingCost: 0 },
          { retailer: "target", price: 1900, originalPrice: 2400, shippingCost: 599 },
        ],
      },
      {
        name: "Black / M",
        color: "Black",
        size: "M",
        sku: "NL-TEE-BLK-M",
        offers: [
          { retailer: "amazon", price: 1600, originalPrice: 2400, shippingCost: 0 },
          { retailer: "walmart", price: 1700, originalPrice: 2400, shippingCost: 0 },
          { retailer: "target", price: 1900, originalPrice: 2400, shippingCost: 599 },
        ],
      },
      {
        name: "Black / L",
        color: "Black",
        size: "L",
        sku: "NL-TEE-BLK-L",
        offers: [
          { retailer: "amazon", price: 1650, originalPrice: 2400, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "walmart", price: 1700, originalPrice: 2400, shippingCost: 0 },
          { retailer: "target", price: 1900, originalPrice: 2400, shippingCost: 599 },
        ],
      },
      {
        name: "White / M",
        color: "White",
        size: "M",
        sku: "NL-TEE-WHT-M",
        offers: [
          { retailer: "amazon", price: 1600, originalPrice: 2400, shippingCost: 0 },
          { retailer: "walmart", price: 1750, originalPrice: 2400, shippingCost: 0, availability: "OUT_OF_STOCK" },
          { retailer: "target", price: 1800, originalPrice: 2400, shippingCost: 599 },
        ],
      },
    ],
  },
  {
    slug: "everyday-fleece-hoodie",
    name: "Everyday Fleece Hoodie",
    brand: "Nike",
    category: "fashion",
    description:
      "A brushed-back fleece hoodie with a relaxed fit, ribbed cuffs and a lined hood. A comfortable midweight layer for cool mornings and late nights.",
    features: ["Brushed-back fleece interior", "Adjustable lined hood", "Ribbed cuffs and hem", "Front kangaroo pocket"],
    specs: { Fit: "Relaxed", Material: "80% cotton, 20% polyester", Hood: "Lined", Care: "Machine wash cold" },
    material: "Cotton-poly fleece",
    rating: 4.5,
    reviewCount: 238,
    imageUrl: "/images/products/everyday-fleece-hoodie.jpg",
    imageAlt: "Person wearing a black fleece hoodie",
    addedDaysAgo: 39,
    variants: [
      {
        name: "Charcoal / M",
        color: "Charcoal",
        size: "M",
        sku: "NK-HOOD-CHR-M",
        offers: [
          { retailer: "amazon", price: 3800, originalPrice: 6000, shippingCost: 0 },
          { retailer: "dicks", price: 4000, originalPrice: 6000, shippingCost: 0 },
          { retailer: "nike", price: 4400, originalPrice: 6000, shippingCost: 0 },
        ],
      },
      {
        name: "Charcoal / L",
        color: "Charcoal",
        size: "L",
        sku: "NK-HOOD-CHR-L",
        offers: [
          { retailer: "amazon", price: 3800, originalPrice: 6000, shippingCost: 0 },
          { retailer: "dicks", price: 4000, originalPrice: 6000, shippingCost: 0, availability: "OUT_OF_STOCK" },
          { retailer: "nike", price: 4400, originalPrice: 6000, shippingCost: 0 },
        ],
      },
      {
        name: "Charcoal / XL",
        color: "Charcoal",
        size: "XL",
        sku: "NK-HOOD-CHR-XL",
        offers: [
          { retailer: "amazon", price: 3950, originalPrice: 6000, shippingCost: 0 },
          { retailer: "dicks", price: 4200, originalPrice: 6000, shippingCost: 0 },
          { retailer: "nike", price: 4400, originalPrice: 6000, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "lightweight-bomber-jacket",
    name: "Lightweight Bomber Jacket",
    brand: "Adidas",
    category: "fashion",
    description:
      "A clean, lightweight bomber in recycled polyester twill. Ribbed collar and cuffs with a zip front, easy to pack for changing weather.",
    features: ["Water-repellent finish", "Two-way zip front", "Ribbed collar, cuffs and hem", "Zip side pockets"],
    specs: { Fit: "Regular", Material: "Recycled polyester twill", Closure: "Full zip", Care: "Machine wash cold" },
    material: "Recycled polyester twill",
    rating: 4.4,
    reviewCount: 176,
    imageUrl: "/images/products/lightweight-bomber-jacket.jpg",
    imageAlt: "Terracotta bomber jacket held on a hanger",
    addedDaysAgo: 52,
    variants: [
      {
        name: "Ochre / M",
        color: "Ochre",
        size: "M",
        sku: "AD-BMBR-OCH-M",
        offers: [
          { retailer: "ebay", price: 5000, originalPrice: 8000, shippingCost: 0 },
          { retailer: "adidas", price: 5200, originalPrice: 8000, shippingCost: 0 },
          { retailer: "amazon", price: 5400, originalPrice: 8000, shippingCost: 0 },
        ],
      },
      {
        name: "Ochre / L",
        color: "Ochre",
        size: "L",
        sku: "AD-BMBR-OCH-L",
        offers: [
          { retailer: "ebay", price: 5000, originalPrice: 8000, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "adidas", price: 5200, originalPrice: 8000, shippingCost: 0 },
          { retailer: "amazon", price: 5400, originalPrice: 8000, shippingCost: 0 },
        ],
      },
      {
        name: "Ochre / XL",
        color: "Ochre",
        size: "XL",
        sku: "AD-BMBR-OCH-XL",
        offers: [
          { retailer: "adidas", price: 5200, originalPrice: 8000, shippingCost: 0 },
          { retailer: "amazon", price: 5500, originalPrice: 8000, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "court-classic-sneaker",
    name: "Court Classic Sneaker",
    brand: "Adidas",
    category: "footwear",
    description:
      "A low-profile terrace classic in black suede and leather with a gum rubber outsole. Clean enough for every day, durable enough for every week.",
    features: ["Suede and leather upper", "Gum rubber cupsole", "Padded collar", "Textile lining"],
    specs: { Upper: "Suede and leather", Outsole: "Gum rubber", Closure: "Lace-up", Fit: "True to size" },
    material: "Suede and leather upper",
    rating: 4.7,
    reviewCount: 864,
    imageUrl: "/images/products/court-classic-sneaker.jpg",
    imageAlt: "Black and white low-top court sneakers with gum soles",
    addedDaysAgo: 28,
    recentDropDaysAgo: 7,
    featured: true,
    variants: [
      {
        name: "Core Black / 9",
        color: "Core Black",
        size: "9",
        sku: "AD-COURT-BLK-9",
        offers: [
          { retailer: "adidas", price: 5500, originalPrice: 7500, shippingCost: 0 },
          { retailer: "footlocker", price: 6000, originalPrice: 7500, shippingCost: 0 },
          { retailer: "amazon", price: 5800, originalPrice: 7500, shippingCost: 0 },
        ],
      },
      {
        name: "Core Black / 10",
        color: "Core Black",
        size: "10",
        sku: "AD-COURT-BLK-10",
        offers: [
          { retailer: "adidas", price: 5500, originalPrice: 7500, shippingCost: 0 },
          { retailer: "footlocker", price: 6000, originalPrice: 7500, shippingCost: 0 },
          { retailer: "amazon", price: 5800, originalPrice: 7500, shippingCost: 0 },
        ],
      },
      {
        name: "Core Black / 11",
        color: "Core Black",
        size: "11",
        sku: "AD-COURT-BLK-11",
        offers: [
          { retailer: "adidas", price: 5500, originalPrice: 7500, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "footlocker", price: 6200, originalPrice: 7500, shippingCost: 0 },
          { retailer: "amazon", price: 5900, originalPrice: 7500, shippingCost: 0, availability: "OUT_OF_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "fresh-foam-running-shoe",
    name: "Fresh Foam Running Shoe",
    brand: "New Balance",
    category: "footwear",
    description:
      "A cushioned daily running shoe with a breathable mesh upper and a soft foam midsole. Tuned for easy miles, long walks and all-day comfort.",
    features: ["Breathable engineered mesh", "Fresh Foam midsole cushioning", "Blown rubber outsole", "Molded heel collar"],
    specs: { Upper: "Engineered mesh", Midsole: "Fresh Foam", Drop: "8 mm", Use: "Daily running / walking" },
    material: "Mesh upper / foam midsole",
    rating: 4.6,
    reviewCount: 510,
    imageUrl: "/images/products/fresh-foam-running-shoe.jpg",
    imageAlt: "Cream and navy New Balance running shoe close-up",
    addedDaysAgo: 33,
    variants: [
      {
        name: "Cream / 9",
        color: "Cream",
        size: "9",
        sku: "NB-FF-CRM-9",
        offers: [
          { retailer: "newbalance", price: 7800, originalPrice: 11000, shippingCost: 0 },
          { retailer: "footlocker", price: 8200, originalPrice: 11000, shippingCost: 0 },
          { retailer: "amazon", price: 7999, originalPrice: 11000, shippingCost: 0 },
        ],
      },
      {
        name: "Cream / 10",
        color: "Cream",
        size: "10",
        sku: "NB-FF-CRM-10",
        offers: [
          { retailer: "newbalance", price: 7800, originalPrice: 11000, shippingCost: 0 },
          { retailer: "footlocker", price: 8200, originalPrice: 11000, shippingCost: 0, availability: "OUT_OF_STOCK" },
          { retailer: "amazon", price: 7999, originalPrice: 11000, shippingCost: 0 },
        ],
      },
      {
        name: "Cream / 11",
        color: "Cream",
        size: "11",
        sku: "NB-FF-CRM-11",
        offers: [
          { retailer: "newbalance", price: 7900, originalPrice: 11000, shippingCost: 0 },
          { retailer: "footlocker", price: 8400, originalPrice: 11000, shippingCost: 0 },
          { retailer: "amazon", price: 8150, originalPrice: 11000, shippingCost: 0, availability: "LOW_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "react-running-shoe",
    name: "React Running Shoe",
    brand: "Nike",
    category: "footwear",
    description:
      "A lightweight neutral running shoe with a springy foam midsole and an engineered mesh upper. Built for tempo runs, gym sessions and fast commutes.",
    features: ["Engineered mesh upper", "Responsive foam midsole", "Waffle-inspired traction outsole", "Minimal padded tongue"],
    specs: { Upper: "Engineered mesh", Midsole: "React-style foam", Drop: "10 mm", Use: "Road running / gym" },
    material: "Engineered mesh",
    rating: 4.8,
    reviewCount: 1204,
    imageUrl: "/images/products/react-running-shoe.jpg",
    imageAlt: "Neon green Nike running shoe with black swoosh",
    addedDaysAgo: 21,
    featured: true,
    variants: [
      {
        name: "Volt / 9",
        color: "Volt",
        size: "9",
        sku: "NK-REACT-VLT-9",
        offers: [
          { retailer: "ebay", price: 9200, originalPrice: 13000, shippingCost: 599 },
          { retailer: "nike", price: 9600, originalPrice: 13000, shippingCost: 0 },
          { retailer: "dicks", price: 9900, originalPrice: 13000, shippingCost: 0 },
        ],
      },
      {
        name: "Volt / 10",
        color: "Volt",
        size: "10",
        sku: "NK-REACT-VLT-10",
        offers: [
          { retailer: "ebay", price: 9200, originalPrice: 13000, shippingCost: 599 },
          { retailer: "nike", price: 9600, originalPrice: 13000, shippingCost: 0 },
          { retailer: "dicks", price: 9900, originalPrice: 13000, shippingCost: 0 },
        ],
      },
      {
        name: "Volt / 11",
        color: "Volt",
        size: "11",
        sku: "NK-REACT-VLT-11",
        offers: [
          { retailer: "nike", price: 9600, originalPrice: 13000, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "dicks", price: 9900, originalPrice: 13000, shippingCost: 0 },
          { retailer: "ebay", price: 9500, originalPrice: 13000, shippingCost: 599, availability: "OUT_OF_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "high-grip-basketball-shoe",
    name: "High-Grip Basketball Shoe",
    brand: "Nike",
    category: "sports",
    description:
      "A mid-top basketball shoe built for hard cuts and quick stops. A multi-directional rubber traction pattern grips the court while a padded collar locks in your ankle.",
    features: ["Multi-directional traction outsole", "Mid-top padded collar", "Encapsulated heel cushioning", "Leather and mesh upper"],
    specs: { Cut: "Mid-top", Outsole: "Rubber traction pattern", Support: "Ankle collar + heel cage", Use: "Indoor / outdoor courts" },
    material: "Leather and textile upper, rubber outsole",
    rating: 4.7,
    reviewCount: 693,
    imageUrl: "/images/products/high-grip-basketball-shoe.jpg",
    imageAlt: "Red and black mid-top basketball shoes on an outdoor court",
    addedDaysAgo: 18,
    featured: true,
    variants: [
      {
        name: "Black / Red / 9",
        color: "Black / Red",
        size: "9",
        sku: "NK-BBALL-BKR-9",
        offers: [
          { retailer: "ebay", price: 8999, originalPrice: 12000, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "nike", price: 9200, originalPrice: 12000, shippingCost: 0 },
          { retailer: "footlocker", price: 9500, originalPrice: 12000, shippingCost: 0 },
          { retailer: "dicks", price: 9800, originalPrice: 12000, shippingCost: 0 },
        ],
      },
      {
        name: "Black / Red / 10",
        color: "Black / Red",
        size: "10",
        sku: "NK-BBALL-BKR-10",
        offers: [
          { retailer: "ebay", price: 8999, originalPrice: 12000, shippingCost: 0 },
          { retailer: "nike", price: 9200, originalPrice: 12000, shippingCost: 0 },
          { retailer: "footlocker", price: 9500, originalPrice: 12000, shippingCost: 0 },
          { retailer: "dicks", price: 9800, originalPrice: 12000, shippingCost: 0, availability: "OUT_OF_STOCK" },
        ],
      },
      {
        name: "Black / Red / 11",
        color: "Black / Red",
        size: "11",
        sku: "NK-BBALL-BKR-11",
        offers: [
          { retailer: "nike", price: 9400, originalPrice: 12000, shippingCost: 0 },
          { retailer: "footlocker", price: 9600, originalPrice: 12000, shippingCost: 0 },
          { retailer: "dicks", price: 9900, originalPrice: 12000, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "air-cushion-basketball-shoe",
    name: "Air Cushion Basketball Shoe",
    brand: "Nike",
    category: "sports",
    description:
      "A low-top court shoe with a visible air cushioning unit and a clean white finish. Lightweight support for guards who live in the paint.",
    features: ["Visible heel air unit", "Low-top profile for mobility", "Solid rubber outsole", "Perforated toe box"],
    specs: { Cut: "Low-top", Outsole: "Solid rubber", Cushioning: "Air heel unit", Use: "Indoor courts" },
    material: "Leather upper, rubber outsole",
    rating: 4.5,
    reviewCount: 421,
    imageUrl: "/images/products/air-cushion-basketball-shoe.jpg",
    imageAlt: "White low-top Nike basketball shoe on a blue court",
    addedDaysAgo: 14,
    variants: [
      {
        name: "White / 9",
        color: "White",
        size: "9",
        sku: "NK-AIR-BB-WHT-9",
        offers: [
          { retailer: "dicks", price: 8400, originalPrice: 11000, shippingCost: 0 },
          { retailer: "amazon", price: 8600, originalPrice: 11000, shippingCost: 0 },
          { retailer: "nike", price: 8900, originalPrice: 11000, shippingCost: 0 },
        ],
      },
      {
        name: "White / 10",
        color: "White",
        size: "10",
        sku: "NK-AIR-BB-WHT-10",
        offers: [
          { retailer: "dicks", price: 8400, originalPrice: 11000, shippingCost: 0 },
          { retailer: "amazon", price: 8600, originalPrice: 11000, shippingCost: 0, availability: "OUT_OF_STOCK" },
          { retailer: "nike", price: 8900, originalPrice: 11000, shippingCost: 0 },
        ],
      },
      {
        name: "White / 11",
        color: "White",
        size: "11",
        sku: "NK-AIR-BB-WHT-11",
        offers: [
          { retailer: "dicks", price: 8500, originalPrice: 11000, shippingCost: 0 },
          { retailer: "amazon", price: 8700, originalPrice: 11000, shippingCost: 0 },
          { retailer: "footlocker", price: 9100, originalPrice: 11000, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "training-gym-backpack",
    name: "Training Gym Backpack",
    brand: "Under Armour",
    category: "sports",
    description:
      "A 30-liter training backpack with a ventilated shoe compartment, laptop sleeve and water-resistant base. Built to move from the gym to the office without missing a beat.",
    features: ["Ventilated shoe compartment", "Padded 15-inch laptop sleeve", "Water-resistant bottom panel", "Adjustable sternum strap"],
    specs: { Capacity: "30 L", Laptop: "Up to 15 inches", Material: "Water-resistant polyester", Straps: "Padded adjustable" },
    material: "Water-resistant polyester",
    rating: 4.6,
    reviewCount: 317,
    imageUrl: "/images/products/training-gym-backpack.jpg",
    imageAlt: "Black training backpack held by its top handle",
    addedDaysAgo: 27,
    variants: [
      {
        name: "Black / 30L",
        color: "Black",
        size: "30L",
        sku: "UA-BAG-BLK-30",
        offers: [
          { retailer: "underarmour", price: 3800, originalPrice: 5500, shippingCost: 0 },
          { retailer: "dicks", price: 4000, originalPrice: 5500, shippingCost: 0 },
          { retailer: "amazon", price: 4200, originalPrice: 5500, shippingCost: 0 },
        ],
      },
      {
        name: "Graphite / 30L",
        color: "Graphite",
        size: "30L",
        sku: "UA-BAG-GRP-30",
        offers: [
          { retailer: "underarmour", price: 3800, originalPrice: 5500, shippingCost: 0 },
          { retailer: "dicks", price: 4100, originalPrice: 5500, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "amazon", price: 4300, originalPrice: 5500, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "noise-cancelling-headphones",
    name: "Active Noise Cancelling Wireless Headphones",
    brand: "Auralis",
    category: "technology",
    description:
      "Over-ear wireless headphones with adaptive noise cancellation, a 40-hour battery and memory-foam cushions. Switch between devices quickly and stay in your own bubble.",
    features: ["Adaptive hybrid noise cancellation", "40-hour battery life (ANC on: 32h)", "Bluetooth 5.3 multipoint", "USB-C fast charge — 10 min for 5 hours"],
    specs: { Type: "Over-ear", Battery: "40 hours (ANC off)", Connectivity: "Bluetooth 5.3 / 3.5 mm", Charging: "USB-C", Weight: "254 g", Drivers: "40 mm" },
    material: "Memory foam / vegan leather",
    rating: 4.7,
    reviewCount: 2140,
    imageUrl: "/images/products/noise-cancelling-headphones.jpg",
    imageAlt: "Black over-ear wireless headphones on a yellow background",
    addedDaysAgo: 60,
    recentDropDaysAgo: 9,
    featured: true,
    variants: [
      {
        name: "Midnight Black",
        color: "Midnight Black",
        sku: "AU-ANC-BLK",
        offers: [
          { retailer: "amazon", price: 8900, originalPrice: 14900, shippingCost: 0 },
          { retailer: "bestbuy", price: 9200, originalPrice: 14900, shippingCost: 0 },
          { retailer: "walmart", price: 9400, originalPrice: 14900, shippingCost: 0 },
        ],
      },
      {
        name: "Sandstone",
        color: "Sandstone",
        sku: "AU-ANC-SND",
        offers: [
          { retailer: "amazon", price: 8900, originalPrice: 14900, shippingCost: 0 },
          { retailer: "bestbuy", price: 9200, originalPrice: 14900, shippingCost: 0, availability: "OUT_OF_STOCK" },
          { retailer: "walmart", price: 9600, originalPrice: 14900, shippingCost: 0, availability: "LOW_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "27-4k-ips-monitor",
    name: '27" 4K IPS Monitor',
    brand: "Vantabyte",
    category: "technology",
    description:
      "A 27-inch 4K IPS display with 98% DCI-P3 coverage and a slim three-sided bezel. One USB-C cable delivers video, data and 65W charging for a cleaner desk.",
    features: ["3840 × 2160 IPS panel", "98% DCI-P3 / 100% sRGB", "USB-C 65W power delivery", "Height and tilt adjustable stand"],
    specs: { Size: '27"', Resolution: "3840 × 2160", Panel: "IPS", Refresh: "60 Hz", Ports: "USB-C 65W, 2× HDMI 2.1, DP 1.4", Brightness: "400 nits" },
    material: "Aluminum stand / matte panel",
    rating: 4.5,
    reviewCount: 388,
    imageUrl: "/images/products/27-4k-ips-monitor.jpg",
    imageAlt: "Ultrawide-style desk setup with a 4K monitor and keyboard",
    addedDaysAgo: 24,
    variants: [
      {
        name: '27" / 4K',
        color: "Silver",
        size: '27"',
        sku: "VB-27-4K",
        offers: [
          { retailer: "bestbuy", price: 24900, originalPrice: 31900, shippingCost: 0 },
          { retailer: "amazon", price: 25900, originalPrice: 31900, shippingCost: 0 },
          { retailer: "target", price: 26900, originalPrice: 31900, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "compact-mechanical-keyboard",
    name: "Compact Mechanical Keyboard",
    brand: "Keyframe",
    category: "technology",
    description:
      "A 75% hot-swappable mechanical keyboard with gasket mounting and a solid aluminum top plate. Compact enough for any desk, satisfying enough for all-day typing.",
    features: ["75% layout with rotary knob", "Hot-swappable 5-pin switches", "Gasket-mounted plate", "USB-C detachable cable"],
    specs: { Layout: "75% (82 keys)", Mount: "Gasket", Connection: "USB-C wired", Keycaps: "PBT double-shot", Switch: "Brown or Red" },
    material: "Aluminum plate / PBT keycaps",
    rating: 4.6,
    reviewCount: 742,
    imageUrl: "/images/products/compact-mechanical-keyboard.jpg",
    imageAlt: "Compact black mechanical keyboard on a marble desk",
    addedDaysAgo: 31,
    variants: [
      {
        name: "Graphite / Brown switches",
        color: "Graphite",
        size: "75%",
        sku: "KF-KB-GRY-BRN",
        offers: [
          { retailer: "amazon", price: 5900, originalPrice: 7900, shippingCost: 0 },
          { retailer: "bestbuy", price: 6200, originalPrice: 7900, shippingCost: 0 },
          { retailer: "walmart", price: 6400, shippingCost: 0 },
        ],
      },
      {
        name: "Graphite / Red switches",
        color: "Graphite",
        size: "75%",
        sku: "KF-KB-GRY-RED",
        offers: [
          { retailer: "amazon", price: 5900, originalPrice: 7900, shippingCost: 0 },
          { retailer: "bestbuy", price: 6200, originalPrice: 7900, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "walmart", price: 6400, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "240hz-gaming-monitor",
    name: '27" 240Hz Gaming Monitor',
    brand: "Vantabyte",
    category: "gaming",
    description:
      "A 27-inch QHD gaming monitor with a 240Hz refresh rate, 1ms response and AMD FreeSync Premium. Fast, smooth and sharp enough to spot every detail.",
    features: ["240Hz refresh rate", "1ms gray-to-gray response", "QHD 2560 × 1440 panel", "AMD FreeSync Premium", "DisplayHDR 400"],
    specs: { Size: '27"', Resolution: "2560 × 1440", Refresh: "240 Hz", Response: "1 ms (GtG)", Panel: "Fast IPS", Ports: "2× HDMI 2.0, DP 1.4, USB hub" },
    material: "Matte panel / metal stand",
    rating: 4.8,
    reviewCount: 529,
    imageUrl: "/images/products/240hz-gaming-monitor.jpg",
    imageAlt: "Gaming desk with a high-refresh monitor, RGB keyboard and PC tower",
    addedDaysAgo: 16,
    recentDropDaysAgo: 8,
    featured: true,
    variants: [
      {
        name: '27" QHD / 240Hz',
        color: "Black",
        size: '27"',
        sku: "VB-27-240",
        offers: [
          { retailer: "bestbuy", price: 27900, originalPrice: 37900, shippingCost: 0 },
          { retailer: "amazon", price: 28900, originalPrice: 37900, shippingCost: 0 },
          { retailer: "walmart", price: 29900, originalPrice: 37900, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "wireless-gaming-headset",
    name: "Low-Latency Wireless Gaming Headset",
    brand: "Auralis",
    category: "gaming",
    description:
      "A lightweight wireless gaming headset with 2.4GHz low-latency audio, a flip-to-mute boom mic and 30 hours of battery. Comfortable for marathon sessions.",
    features: ["2.4GHz wireless + Bluetooth", "Flip-to-mute noise-cancelling mic", "30-hour battery", "Breathable memory-foam earcups"],
    specs: { Connection: "2.4GHz dongle / Bluetooth / USB-C", Battery: "30 hours", Drivers: "50 mm", Mic: "Flip-to-mute", Weight: "268 g" },
    material: "Memory foam / mesh fabric",
    rating: 4.5,
    reviewCount: 905,
    imageUrl: "/images/products/wireless-gaming-headset.jpg",
    imageAlt: "Black wireless over-ear gaming headset on a dark background",
    addedDaysAgo: 13,
    variants: [
      {
        name: "Black",
        color: "Black",
        sku: "AU-GAME-BLK",
        offers: [
          { retailer: "bestbuy", price: 6900, originalPrice: 9900, shippingCost: 0 },
          { retailer: "amazon", price: 7200, originalPrice: 9900, shippingCost: 0 },
          { retailer: "target", price: 7400, originalPrice: 9900, shippingCost: 599 },
        ],
      },
      {
        name: "White",
        color: "White",
        sku: "AU-GAME-WHT",
        offers: [
          { retailer: "bestbuy", price: 6900, originalPrice: 9900, shippingCost: 0 },
          { retailer: "amazon", price: 7200, originalPrice: 9900, shippingCost: 0 },
          { retailer: "target", price: 7400, originalPrice: 9900, shippingCost: 599, availability: "LOW_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "pro-wireless-controller",
    name: "Pro Wireless Controller",
    brand: "Keyframe",
    category: "gaming",
    description:
      "A responsive wireless controller with drift-resistant Hall-effect sticks, remappable back buttons and a 20-hour rechargeable battery.",
    features: ["Hall-effect thumbsticks", "Two remappable back buttons", "20-hour battery", "USB-C and 2.4GHz wireless"],
    specs: { Connection: "2.4GHz / USB-C / Bluetooth", Battery: "20 hours", Sticks: "Hall-effect", Compatibility: "PC, Android, Switch (demo)" },
    material: "ABS polycarbonate",
    rating: 4.4,
    reviewCount: 1123,
    imageUrl: "/images/products/pro-wireless-controller.jpg",
    imageAlt: "Black wireless game controller on a white background",
    addedDaysAgo: 11,
    variants: [
      {
        name: "Midnight Black",
        color: "Midnight Black",
        sku: "KF-PAD-BLK",
        offers: [
          { retailer: "walmart", price: 4900, originalPrice: 6900, shippingCost: 0 },
          { retailer: "amazon", price: 5200, originalPrice: 6900, shippingCost: 0 },
          { retailer: "bestbuy", price: 5400, originalPrice: 6900, shippingCost: 0 },
        ],
      },
      {
        name: "Arctic White",
        color: "Arctic White",
        sku: "KF-PAD-WHT",
        offers: [
          { retailer: "walmart", price: 4900, originalPrice: 6900, shippingCost: 0 },
          { retailer: "amazon", price: 5200, originalPrice: 6900, shippingCost: 0 },
          { retailer: "bestbuy", price: 5400, originalPrice: 6900, shippingCost: 0, availability: "OUT_OF_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "dimmable-desk-lamp",
    name: "Dimmable Arc Desk Lamp",
    brand: "Hearthwell",
    category: "home",
    description:
      "A clean metal desk lamp with a curved silhouette and three brightness levels. Warm, focused light for reading, working and late-night winding down.",
    features: ["3 brightness levels", "Warm 3000K LED light", "Powder-coated metal shade", "Weighted anti-slip base"],
    specs: { Height: "18 in", Light: "3000K LED (included)", Brightness: "3 levels", Finish: "Matte black", Cord: "6 ft" },
    material: "Powder-coated steel",
    rating: 4.5,
    reviewCount: 286,
    imageUrl: "/images/products/dimmable-desk-lamp.jpg",
    imageAlt: "Matte black arc desk lamp on a white surface",
    addedDaysAgo: 36,
    variants: [
      {
        name: "Matte Black",
        color: "Matte Black",
        sku: "HW-LAMP-BLK",
        offers: [
          { retailer: "target", price: 3400, originalPrice: 4900, shippingCost: 0 },
          { retailer: "walmart", price: 3500, originalPrice: 4900, shippingCost: 0 },
          { retailer: "amazon", price: 3600, originalPrice: 4900, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "nordic-pendant-light",
    name: "Nordic Pendant Light",
    brand: "Hearthwell",
    category: "home",
    description:
      "A minimal dome pendant light that casts a soft downward glow over a dining table, kitchen island or reading corner. Adjustable braided cord included.",
    features: ["Dome metal shade", "Adjustable 5 ft braided cord", "E26 socket (bulb not included)", "Satin powder-coat finish"],
    specs: { Diameter: "12 in", Cord: "5 ft adjustable", Socket: "E26", Finish: "Satin white", Mount: "Ceiling canopy" },
    material: "Powder-coated steel",
    rating: 4.4,
    reviewCount: 154,
    imageUrl: "/images/products/nordic-pendant-light.jpg",
    imageAlt: "White dome pendant light hanging against a teal wall",
    addedDaysAgo: 44,
    variants: [
      {
        name: "Warm White",
        color: "Warm White",
        sku: "HW-PEND-WHT",
        offers: [
          { retailer: "amazon", price: 4200, originalPrice: 5900, shippingCost: 0 },
          { retailer: "walmart", price: 4300, shippingCost: 0 },
          { retailer: "target", price: 4500, originalPrice: 5900, shippingCost: 0 },
        ],
      },
      {
        name: "Slate Grey",
        color: "Slate Grey",
        sku: "HW-PEND-SLT",
        offers: [
          { retailer: "amazon", price: 4200, originalPrice: 5900, shippingCost: 0 },
          { retailer: "walmart", price: 4350, originalPrice: 5900, shippingCost: 0 },
          { retailer: "target", price: 4500, originalPrice: 5900, shippingCost: 0, availability: "LOW_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "stoneware-coffee-mug",
    name: "Stoneware Coffee Mug",
    brand: "Hearthwell",
    category: "home",
    description:
      "A 12oz stoneware mug with a comfortable handle and a soft matte glaze. Thick walls keep drinks warmer for longer, and it's dishwasher and microwave safe.",
    features: ["12oz capacity", "Reactive matte glaze", "Dishwasher and microwave safe", "Comfort-grip handle"],
    specs: { Capacity: "12 oz", Material: "Stoneware", Glaze: "Reactive matte", Care: "Dishwasher / microwave safe" },
    material: "Stoneware ceramic",
    rating: 4.6,
    reviewCount: 198,
    imageUrl: "/images/products/stoneware-coffee-mug.jpg",
    imageAlt: "White stoneware mug with coffee and cookies on a light surface",
    addedDaysAgo: 49,
    variants: [
      {
        name: "Oat / 12oz",
        color: "Oat",
        size: "12oz",
        sku: "HW-MUG-OAT",
        offers: [
          { retailer: "target", price: 2200, originalPrice: 3200, shippingCost: 0 },
          { retailer: "walmart", price: 2300, originalPrice: 3200, shippingCost: 0 },
          { retailer: "amazon", price: 2400, originalPrice: 3200, shippingCost: 0 },
        ],
      },
      {
        name: "Charcoal / 12oz",
        color: "Charcoal",
        size: "12oz",
        sku: "HW-MUG-CHR",
        offers: [
          { retailer: "target", price: 2200, originalPrice: 3200, shippingCost: 0 },
          { retailer: "walmart", price: 2300, originalPrice: 3200, shippingCost: 0 },
          { retailer: "amazon", price: 2400, originalPrice: 3200, shippingCost: 0, availability: "LOW_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "everyday-commuter-backpack",
    name: "Everyday Commuter Backpack",
    brand: "Roamgoods",
    category: "accessories",
    description:
      "A structured 22-liter commuter backpack with a padded laptop sleeve, quick-access top pocket and water-resistant waxed canvas. Smart organization without the bulk.",
    features: ["Padded 16-inch laptop sleeve", "Water-resistant waxed canvas", "Quick-access top pocket", "Luggage pass-through strap"],
    specs: { Capacity: "22 L", Laptop: "Up to 16 inches", Material: "Waxed canvas / leather trim", Weight: "2.1 lb" },
    material: "Waxed canvas, leather trim",
    rating: 4.7,
    reviewCount: 632,
    imageUrl: "/images/products/everyday-commuter-backpack.jpg",
    imageAlt: "Structured grey commuter backpack resting on a rock",
    addedDaysAgo: 19,
    recentDropDaysAgo: 11,
    featured: true,
    variants: [
      {
        name: "Slate / 22L",
        color: "Slate",
        size: "22L",
        sku: "RG-BAG-SLT-22",
        offers: [
          { retailer: "amazon", price: 4200, originalPrice: 6500, shippingCost: 0 },
          { retailer: "walmart", price: 4400, originalPrice: 6500, shippingCost: 0 },
          { retailer: "target", price: 4600, originalPrice: 6500, shippingCost: 0, availability: "LOW_STOCK" },
        ],
      },
      {
        name: "Olive / 22L",
        color: "Olive",
        size: "22L",
        sku: "RG-BAG-OLV-22",
        offers: [
          { retailer: "amazon", price: 4200, originalPrice: 6500, shippingCost: 0 },
          { retailer: "walmart", price: 4450, originalPrice: 6500, shippingCost: 0 },
          { retailer: "target", price: 4600, originalPrice: 6500, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "polarized-sunglasses",
    name: "Polarized Sunglasses",
    brand: "Fieldnote",
    category: "accessories",
    description:
      "Classic wayfarer-style sunglasses with polarized lenses and a lightweight acetate frame. Full UV400 protection with a comfortable all-day fit.",
    features: ["Polarized UV400 lenses", "Lightweight acetate frame", "5-barrel metal hinges", "Includes microfiber pouch"],
    specs: { Lens: "Polarized UV400", Frame: "Acetate", Shape: "Wayfarer", Width: "146 mm" },
    material: "Acetate frame / polarized lenses",
    rating: 4.5,
    reviewCount: 341,
    imageUrl: "/images/products/polarized-sunglasses.jpg",
    imageAlt: "Black polarized wayfarer sunglasses on a light surface",
    addedDaysAgo: 26,
    variants: [
      {
        name: "Matte Black",
        color: "Matte Black",
        sku: "FN-SUN-BLK",
        offers: [
          { retailer: "ebay", price: 2700, originalPrice: 4500, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "amazon", price: 2900, originalPrice: 4500, shippingCost: 0 },
          { retailer: "walmart", price: 3100, originalPrice: 4500, shippingCost: 0 },
        ],
      },
      {
        name: "Tortoise",
        color: "Tortoise",
        sku: "FN-SUN-TRT",
        offers: [
          { retailer: "ebay", price: 2700, originalPrice: 4500, shippingCost: 0 },
          { retailer: "amazon", price: 2900, originalPrice: 4500, shippingCost: 0 },
          { retailer: "walmart", price: 3100, originalPrice: 4500, shippingCost: 0, availability: "OUT_OF_STOCK" },
        ],
      },
    ],
  },
  {
    slug: "minimal-leather-wallet",
    name: "Minimal Leather Wallet",
    brand: "Roamgoods",
    category: "accessories",
    description:
      "A slim bifold wallet cut from full-grain leather that develops a rich patina over time. Six card slots and a full-length bill compartment, without the bulk.",
    features: ["Full-grain leather", "6 card slots + 2 slip pockets", "Full-length bill compartment", "RFID-blocking lining"],
    specs: { Dimensions: '4.3" × 3.2" × 0.4"', Material: "Full-grain leather", Slots: "6 card + 2 slip", Lining: "RFID-blocking" },
    material: "Full-grain leather",
    rating: 4.6,
    reviewCount: 289,
    imageUrl: "/images/products/minimal-leather-wallet.jpg",
    imageAlt: "Brown leather bifold wallet floating on a dark background",
    addedDaysAgo: 41,
    variants: [
      {
        name: "Cognac",
        color: "Cognac",
        sku: "RG-WLT-COG",
        offers: [
          { retailer: "amazon", price: 2200, originalPrice: 3400, shippingCost: 0 },
          { retailer: "ebay", price: 2400, originalPrice: 3400, shippingCost: 0 },
          { retailer: "target", price: 2500, originalPrice: 3400, shippingCost: 0 },
        ],
      },
      {
        name: "Black",
        color: "Black",
        sku: "RG-WLT-BLK",
        offers: [
          { retailer: "amazon", price: 2200, originalPrice: 3400, shippingCost: 0 },
          { retailer: "ebay", price: 2400, originalPrice: 3400, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "target", price: 2500, originalPrice: 3400, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "insulated-water-bottle",
    name: "Insulated Stainless Water Bottle",
    brand: "Trailform",
    category: "essentials",
    description:
      "A double-wall vacuum-insulated 32oz bottle that keeps drinks cold for 24 hours or hot for 12. Leakproof lid with a sturdy carry loop.",
    features: ["Double-wall vacuum insulation", "Cold 24h / hot 12h", "Leakproof chug lid", "Powder-coated sweat-free finish"],
    specs: { Capacity: "32 oz", Material: "18/8 stainless steel", Insulation: "Double-wall vacuum", Lid: "Leakproof chug cap", Weight: "14 oz" },
    material: "18/8 stainless steel",
    rating: 4.7,
    reviewCount: 1408,
    imageUrl: "/images/products/insulated-water-bottle.jpg",
    imageAlt: "Matte green insulated stainless steel water bottle",
    addedDaysAgo: 22,
    recentDropDaysAgo: 6,
    variants: [
      {
        name: "Sage / 32oz",
        color: "Sage",
        size: "32oz",
        sku: "TF-BTL-SGE-32",
        offers: [
          { retailer: "amazon", price: 2100, originalPrice: 3200, shippingCost: 0 },
          { retailer: "walmart", price: 2200, originalPrice: 3200, shippingCost: 0 },
          { retailer: "target", price: 2300, originalPrice: 3200, shippingCost: 0 },
        ],
      },
      {
        name: "Matte Black / 32oz",
        color: "Matte Black",
        size: "32oz",
        sku: "TF-BTL-BLK-32",
        offers: [
          { retailer: "amazon", price: 2100, originalPrice: 3200, shippingCost: 0 },
          { retailer: "walmart", price: 2200, originalPrice: 3200, shippingCost: 0, availability: "LOW_STOCK" },
          { retailer: "target", price: 2350, originalPrice: 3200, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "patterned-crew-socks",
    name: "Patterned Crew Socks 3-Pack",
    brand: "Fieldnote",
    category: "essentials",
    description:
      "A three-pack of combed cotton crew socks with geometric patterns and a cushioned footbed. Ribbed cuffs stay up without squeezing.",
    features: ["3 pairs per pack", "Combed cotton blend", "Cushioned footbed", "Reinforced heel and toe"],
    specs: { Pack: "3 pairs", Material: "72% combed cotton, 25% polyester, 3% elastane", Height: "Crew", Care: "Machine wash warm" },
    material: "Combed cotton blend",
    rating: 4.4,
    reviewCount: 207,
    imageUrl: "/images/products/patterned-crew-socks.jpg",
    imageAlt: "Pair of patterned crew socks on a teal background",
    addedDaysAgo: 29,
    variants: [
      {
        name: "Earth Pack / M",
        color: "Earth Pack",
        size: "M",
        sku: "FN-SOCK-M",
        offers: [
          { retailer: "amazon", price: 1800, originalPrice: 2600, shippingCost: 0 },
          { retailer: "target", price: 1900, originalPrice: 2600, shippingCost: 0 },
          { retailer: "walmart", price: 1950, originalPrice: 2600, shippingCost: 0 },
        ],
      },
      {
        name: "Earth Pack / L",
        color: "Earth Pack",
        size: "L",
        sku: "FN-SOCK-L",
        offers: [
          { retailer: "amazon", price: 1800, originalPrice: 2600, shippingCost: 0 },
          { retailer: "target", price: 1900, originalPrice: 2600, shippingCost: 0, availability: "OUT_OF_STOCK" },
          { retailer: "walmart", price: 1950, originalPrice: 2600, shippingCost: 0 },
        ],
      },
    ],
  },
  {
    slug: "daily-mineral-sunscreen",
    name: "Daily Mineral Sunscreen SPF 50",
    brand: "Solace",
    category: "essentials",
    description:
      "A lightweight mineral sunscreen with broad-spectrum SPF 50 and a sheer, non-greasy finish. Fragrance-free and gentle enough for everyday wear.",
    features: ["Broad-spectrum SPF 50", "Zinc oxide mineral formula", "Fragrance-free", "Reef-friendly and vegan"],
    specs: { SPF: "50", Size: "50 ml / 1.7 fl oz", Formula: "Mineral (zinc oxide)", Skin: "All skin types", Finish: "Sheer" },
    material: "Mineral sunscreen",
    rating: 4.6,
    reviewCount: 522,
    imageUrl: "/images/products/daily-mineral-sunscreen.jpg",
    imageAlt: "White mineral sunscreen tube resting on sand",
    addedDaysAgo: 9,
    variants: [
      {
        name: "SPF 50 / 50ml",
        color: "White",
        size: "50ml",
        sku: "SO-SUN-50",
        offers: [
          { retailer: "target", price: 1200, originalPrice: 1700, shippingCost: 0 },
          { retailer: "walmart", price: 1250, originalPrice: 1700, shippingCost: 0 },
          { retailer: "amazon", price: 1300, originalPrice: 1700, shippingCost: 0 },
        ],
      },
    ],
  },
];

/** Optional curated ordering for homepage featured deals (fallbacks are computed). */
export const featuredSlugs = [
  "noise-cancelling-headphones",
  "high-grip-basketball-shoe",
  "court-classic-sneaker",
  "everyday-commuter-backpack",
  "240hz-gaming-monitor",
  "react-running-shoe",
];
