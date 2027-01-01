import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock3,
  Crown,
  LineChart,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getHomeData } from "@/lib/home";
import { getEntitlements } from "@/lib/entitlements";
import { formatPrice, pluralize } from "@/lib/format";
import { ProductCard, ProductGrid } from "@/components/product-card";
import { CategoryIcon } from "@/components/category-icon";
import { SectionHeading } from "@/components/ui/bits";
import { Stars } from "@/components/ui/bits";

export default async function HomePage() {
  const user = await getCurrentUser();
  const data = await getHomeData(user);
  const ent = getEntitlements(user?.subscription);
  const hero = data.heroDeal;

  return (
    <div className="space-y-12 lg:space-y-16">
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative overflow-hidden rounded-[28px] border border-line bg-panel">
        <div className="hero-grid-bg pointer-events-none absolute inset-0" aria-hidden />
        <div
          className="pointer-events-none absolute -left-32 -top-40 h-[420px] w-[420px] rounded-full opacity-30 blur-3xl"
          style={{ background: "radial-gradient(circle, var(--accent), transparent 65%)" }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-48 right-0 h-[380px] w-[380px] rounded-full opacity-15 blur-3xl"
          style={{ background: "radial-gradient(circle, var(--accent), transparent 65%)" }}
          aria-hidden
        />

        <div className="relative grid gap-8 p-5 sm:p-9 lg:grid-cols-[1.12fr_0.88fr] lg:items-center lg:gap-10 lg:p-12">
          <div>
            <p className="eyebrow">
              <Sparkles size={13} aria-hidden /> {ent.isPlus ? "DEAL HUNT PLUS is active" : "Smart price comparison"}
            </p>
            <h1 className="display-xl mt-4 text-[2.6rem] text-ink sm:text-6xl xl:text-[4.1rem]">
              Find the deal.
              <br />
              <span className="text-accent-gradient">Keep the savings.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[0.98rem] leading-relaxed text-muted sm:text-base">
              Compare offers across {data.stats.retailers} retailers, see how prices moved over time and get alerted the moment
              a price hits your target. Start free — no card needed.
            </p>

            <form action="/discover" method="get" className="mt-7" role="search">
              <div className="hero-search">
                <Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
                <input
                  type="search"
                  name="q"
                  placeholder="Try “wireless headphones under $150”"
                  aria-label="Search products"
                  className="input h-[52px] flex-1 border-0 bg-transparent pl-11 pr-2 text-[0.95rem] shadow-none focus:ring-0"
                />
                <button type="submit" className="btn btn-primary h-[44px] shrink-0 px-5">
                  Search
                </button>
              </div>
            </form>

            {data.trendingSearches.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-faint">Trending:</span>
                {data.trendingSearches.slice(0, 5).map((t) => (
                  <Link key={t.query} href={`/discover?q=${encodeURIComponent(t.query)}`} className="chip">
                    <TrendingUp size={12} aria-hidden /> {t.query}
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-faint">Try:</span>
                {["headphones", "running shoes", "backpack", "gaming monitor"].map((t) => (
                  <Link key={t} href={`/discover?q=${encodeURIComponent(t)}`} className="chip">
                    {t}
                  </Link>
                ))}
              </div>
            )}

            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-accent-text" aria-hidden /> Free plan with real limits, no trial timer
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-accent-text" aria-hidden /> Demo catalog clearly labelled
              </span>
            </div>

            <dl className="mt-8 grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Products", value: data.stats.products, icon: Store },
                { label: "Retailers", value: data.stats.retailers, icon: Users },
                { label: "Offers", value: data.stats.offers, icon: Wallet },
                { label: "Categories", value: data.stats.categories, icon: LineChart },
              ].map((s) => (
                <div key={s.label} className="inset px-3.5 py-3">
                  <dt className="text-[0.65rem] font-extrabold uppercase tracking-[0.13em] text-faint">{s.label}</dt>
                  <dd className="mt-0.5 font-display text-2xl font-bold tracking-tight text-ink">{s.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {hero && hero.bestOffer && (
            <div className="relative">
              <div className="card relative overflow-hidden border-[var(--line-strong)] bg-panel-2/90 p-3 backdrop-blur-xl">
                <div className="flex items-center justify-between px-1.5 pb-2.5 pt-1">
                  <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-accent-text">
                    <TrendingDown size={13} aria-hidden /> Top sample discount
                  </span>
                  <span className="badge badge-demo">Demo · sample data</span>
                </div>
                <Link href={`/products/${hero.slug}`} className="group relative block aspect-[16/10] overflow-hidden rounded-2xl bg-panel">
                  <Image
                    src={hero.imageUrl}
                    alt={hero.imageAlt}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 42vw"
                    className="object-cover transition duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                  {hero.maxDiscountPercent != null && hero.maxDiscountPercent > 0 && (
                    <span className="badge-discount absolute left-3 top-3 text-sm">−{hero.maxDiscountPercent}% sample</span>
                  )}
                  <span className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 text-white">
                    <span className="text-xs font-bold uppercase tracking-[0.14em] opacity-90">{hero.brand}</span>
                    <Stars rating={hero.rating} reviewCount={hero.reviewCount} className="!text-white/90" />
                  </span>
                </Link>
                <div className="px-1.5 pb-1 pt-3.5">
                  <h2 className="font-display text-lg font-bold leading-snug tracking-tight text-ink">
                    <Link href={`/products/${hero.slug}`} className="hover:text-accent-text">
                      {hero.name}
                    </Link>
                  </h2>
                  <div className="mt-2 flex flex-wrap items-end gap-x-2.5 gap-y-1">
                    <span className="font-display text-3xl font-bold tracking-tight text-ink">{formatPrice(hero.bestOffer.price)}</span>
                    {hero.bestOffer.originalPrice && (
                      <span className="pb-1 text-sm font-semibold text-faint line-through">{formatPrice(hero.bestOffer.originalPrice)}</span>
                    )}
                    <span className="badge badge-soft mb-1.5">at {hero.bestOffer.retailer.name}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-muted">
                    {pluralize(hero.offerCount, "offer")} across {pluralize(hero.variantCount, "product option")} · Sample price from the demo
                    catalog, not a live retailer deal.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Link href={`/products/${hero.slug}`} className="btn btn-primary">
                      Compare offers <ArrowRight size={15} aria-hidden />
                    </Link>
                    <Link href="/deal-prompt" className="btn btn-secondary">
                      <Sparkles size={15} aria-hidden /> Ask Deal Prompt
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── How it works strip ───────────────────────────────── */}
      <section aria-label="How DEAL HUNT works" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            icon: Search,
            title: "One search, every store",
            body: "See matching offers from enabled retailers side by side, sorted by the price you actually pay.",
          },
          {
            icon: LineChart,
            title: "Price history you can read",
            body: "Charts and stats built from recorded price points. Free shows 30 days; Plus unlocks up to 12 months.",
          },
          {
            icon: BellRing,
            title: "Alerts that respect your target",
            body: "Set a target price and we notify you when the lowest listed offer reaches it. No invented urgency.",
          },
          {
            icon: ShieldCheck,
            title: "Honest by design",
            body: "The seeded catalog is demo data and every sample product, price and discount is clearly labelled.",
          },
        ].map((f) => (
          <div key={f.title} className="card-flat p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/12 text-accent-text">
              <f.icon size={17} aria-hidden />
            </span>
            <h3 className="mt-3 font-display text-[0.95rem] font-bold tracking-tight text-ink">{f.title}</h3>
            <p className="mt-1 text-[0.8rem] leading-relaxed text-muted">{f.body}</p>
          </div>
        ))}
      </section>

      {/* ── Categories ───────────────────────────────────────── */}
      <section>
        <SectionHeading
          eyebrow="Browse"
          title="Shop by category"
          description="Eight curated categories from the demo catalog — each with real cross-retailer offers to compare."
          action={
            <Link href="/categories" className="btn btn-secondary btn-sm">
              All categories <ArrowRight size={14} aria-hidden />
            </Link>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {data.categories.map((c) => (
            <Link
              key={c.slug}
              href={`/categories/${c.slug}`}
              className="card-flat card-hover group flex flex-col items-center px-3 py-5 text-center"
            >
              <span
                className="flex h-12 w-12 items-center justify-center rounded-2xl transition group-hover:scale-105"
                style={{ backgroundColor: `color-mix(in srgb, ${c.color} 16%, transparent)`, color: c.color }}
              >
                <CategoryIcon name={c.icon} size={22} />
              </span>
              <span className="mt-3 font-display text-sm font-bold tracking-tight text-ink">{c.name}</span>
              <span className="mt-0.5 text-[0.7rem] font-semibold text-faint">{pluralize(c.productCount, "product")}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Featured deals ───────────────────────────────────── */}
      {data.featured.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="Hand-picked"
            title="Featured deals"
            description="Highlighted demo products with some of the largest sample discounts in the catalog."
            action={
              <Link href="/discover?sort=discount" className="btn btn-secondary btn-sm">
                See all deals <ArrowRight size={14} aria-hidden />
              </Link>
            }
          />
          <ProductGrid items={data.featured.slice(0, 4)} priorityCount={2} />
        </section>
      )}

      {/* ── Recently reduced (real recorded drops) ───────────── */}
      {data.recentlyReduced.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="From recorded price points"
            title="Recently reduced"
            description="Products whose lowest listed price dropped over the last 30 days of recorded sample price history."
          />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {data.recentlyReduced.map((d) => (
              <Link key={d.card.id} href={`/products/${d.card.slug}`} className="card-flat card-hover flex items-center gap-3 p-3">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-panel-2">
                  <Image src={d.card.imageUrl} alt={d.card.imageAlt} fill sizes="80px" className="object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.68rem] font-extrabold uppercase tracking-[0.12em] text-faint">{d.card.brand}</p>
                  <p className="line-clamp-2 font-display text-sm font-bold leading-snug text-ink">{d.card.name}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--success)]">
                      <TrendingDown size={13} aria-hidden /> {formatPrice(d.dropAmount)} ({d.dropPercent}%)
                    </span>
                    <span className="text-faint">over {d.windowDays}d</span>
                  </div>
                  {d.card.isDemo && <span className="badge badge-demo mt-1.5">Demo · sample history</span>}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Biggest discounts ────────────────────────────────── */}
      {data.biggestDiscounts.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="Compare and save"
            title="Biggest sample discounts"
            description="Ranked by discount off the listed original price. On demo products, both prices are sample data."
            action={
              <Link href="/discover?sort=discount" className="btn btn-secondary btn-sm">
                Sort by discount <ArrowRight size={14} aria-hidden />
              </Link>
            }
          />
          <ProductGrid items={data.biggestDiscounts} />
        </section>
      )}

      {/* ── Recommended / Popular ────────────────────────────── */}
      <section>
        <SectionHeading
          eyebrow={data.recommendedPersonalized ? "Personalized for you" : "Start here"}
          title="Recommended for you"
          description={
            data.recommendedPersonalized
              ? "Picked using your saved items, recent views and shopping preferences (DEAL HUNT PLUS personalization)."
              : "A balanced mix of highly rated and featured demo products. DEAL HUNT PLUS members can personalize these from Settings."
          }
          action={
            data.recommendedPersonalized ? (
              <Link href="/settings" className="btn btn-secondary btn-sm">
                Tune preferences
              </Link>
            ) : (
              <Link href="/subscription" className="btn btn-secondary btn-sm">
                <Crown size={14} className="text-[var(--warning)]" aria-hidden /> Personalize with Plus
              </Link>
            )
          }
        />
        <ProductGrid items={data.recommended} />
      </section>

      {(data.popular.length > 0 || data.recentlyAdded.length > 0) && (
        <div className="grid gap-8 xl:grid-cols-2">
          {data.popular.length > 0 && (
            <section>
              <SectionHeading eyebrow="What shoppers open" title="Popular right now" />
              <div className="grid gap-3 sm:grid-cols-2">
                {data.popular.map((card) => (
                  <ProductCard key={card.id} card={card} />
                ))}
              </div>
            </section>
          )}
          {data.recentlyAdded.length > 0 && (
            <section>
              <SectionHeading eyebrow="Fresh in the catalog" title="Recently added" />
              <div className="grid gap-3 sm:grid-cols-2">
                {data.recentlyAdded.map((card) => (
                  <ProductCard key={card.id} card={card} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ── Plus band ────────────────────────────────────────── */}
      {!ent.isPlus && (
        <section className="relative overflow-hidden rounded-[28px] border border-line bg-panel p-6 sm:p-9">
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-20 blur-3xl"
            style={{ background: "radial-gradient(circle, var(--warning), transparent 65%)" }}
            aria-hidden
          />
          <div className="relative grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <p className="eyebrow !text-[var(--warning)]">
                <Crown size={14} aria-hidden /> DEAL HUNT PLUS · $15.00/month
              </p>
              <h2 className="display-lg mt-3 text-3xl text-ink sm:text-4xl">
                Hunt without limits.
                <br />
                Cancel anytime.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
                Free stays genuinely useful. Plus removes the caps and unlocks longer history, smarter alerts and saved prompts.
                Every benefit below is live in this app today.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link href="/subscription" className="btn btn-primary">
                  See Plus · $15.00/mo <ArrowRight size={15} aria-hidden />
                </Link>
                <Link href="/deal-prompt" className="btn btn-secondary">
                  <Sparkles size={15} aria-hidden /> Try Deal Prompt free
                </Link>
              </div>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {[
                "Unlimited wishlist saves",
                "Up to 100 price alerts",
                "Any-drop alerts on tracked items",
                "12 months of price history",
                "Up to 50 Deal Prompt refinements",
                "Saved prompts & saved searches",
                "Notes on wishlist items",
                "Up to 100 collections",
                "Premium accent colors",
                "Personalized recommendations",
              ].map((b) => (
                <li key={b} className="flex items-start gap-2 rounded-xl border border-line bg-panel-2 px-3 py-2.5 text-[0.8rem] font-semibold text-ink">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden /> {b}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── Demo disclosure ──────────────────────────────────── */}
      <section className="card-flat flex flex-col gap-3 border-dashed p-5 sm:flex-row sm:items-start">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--warn-bg)] text-[var(--warn-ink)]">
          <Clock3 size={18} aria-hidden />
        </span>
        <div className="text-sm leading-relaxed text-muted">
          <p className="font-display text-base font-bold text-ink">About this catalog</p>
          <p className="mt-1 max-w-4xl">
            This deployment is seeded with a <strong className="text-ink">demo catalog</strong>: {data.stats.products} sample products and{" "}
            {data.stats.offers} sample offers across {data.stats.retailers} retailers. Prices, discounts and price history are
            generated for demonstration and are <strong className="text-ink">not live retailer offers</strong>. Outbound links on demo
            offers first open a notice page before taking you to the retailer&apos;s website. Live retailer feeds can be connected
            through the adapter framework — until then, every product stays labelled as demo.
          </p>
        </div>
      </section>
    </div>
  );
}
