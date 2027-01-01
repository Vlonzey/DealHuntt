// One-time dev helper that downloads the licensed demo catalog photos into /public.
import fs from "node:fs/promises";
import path from "node:path";

const unsplash = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&h=900&q=80`;
const pexels = (id) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=900&h=900&fit=crop`;

const images = {
  "essential-black-cotton-tee": unsplash("1583743814966-8936f5b7be1a"),
  "everyday-fleece-hoodie": unsplash("1578681994506-b8f463449011"),
  "lightweight-bomber-jacket": unsplash("1591047139829-d91aecb6caea"),
  "court-classic-sneaker": pexels("19737601"),
  "fresh-foam-running-shoe": pexels("18202648"),
  "react-running-shoe": unsplash("1606107557195-0e29a4b5b4aa"),
  "high-grip-basketball-shoe": unsplash("1552346154-21d32810aba3"),
  "air-cushion-basketball-shoe": unsplash("1579338559194-a162d19bf842"),
  "training-gym-backpack": unsplash("1581605405669-fcdf81165afa"),
  "noise-cancelling-headphones": unsplash("1505740420928-5e560c06d30e"),
  "27-4k-ips-monitor": unsplash("1616763355548-1b606f439f86"),
  "compact-mechanical-keyboard": unsplash("1618384887929-16ec33fab9ef"),
  "240hz-gaming-monitor": unsplash("1593640408182-31c70c8268f5"),
  "wireless-gaming-headset": unsplash("1599669454699-248893623440"),
  "pro-wireless-controller": unsplash("1592840496694-26d035b52b48"),
  "dimmable-desk-lamp": unsplash("1507473885765-e6ed057f782c"),
  "nordic-pendant-light": unsplash("1513506003901-1e6a229e2d15"),
  "stoneware-coffee-mug": unsplash("1544787219-7f47ccb76574"),
  "everyday-commuter-backpack": unsplash("1547949003-9792a18a2601"),
  "polarized-sunglasses": unsplash("1572635196237-14b3f281503f"),
  "minimal-leather-wallet": unsplash("1627123424574-724758594e93"),
  "insulated-water-bottle": unsplash("1602143407151-7111542de6e8"),
  "patterned-crew-socks": unsplash("1582966772680-860e372bb558"),
  "daily-mineral-sunscreen": unsplash("1556228578-8c89e6adf883"),
};

const outDir = path.resolve("public/images/products");
await fs.mkdir(outDir, { recursive: true });

let ok = 0;
for (const [slug, url] of Object.entries(images)) {
  const file = path.join(outDir, `${slug}.jpg`);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2000) throw new Error("empty image");
    await fs.writeFile(file, buf);
    ok++;
    console.log("ok", slug, buf.length);
  } catch (err) {
    console.error("FAILED", slug, err.message);
  }
}
console.log(`Downloaded ${ok}/${Object.keys(images).length}`);
