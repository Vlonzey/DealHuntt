import "dotenv/config";

/**
 * Price check job.
 *
 * Iterates every enabled retailer and runs its adapter. In this build no live
 * retailer feeds are configured, so the job reports "not configured / demo"
 * for each retailer and leaves the clearly labelled demo catalog untouched.
 * Once a licensed feed is configured, the same job validates offers, records
 * price points and evaluates price alerts.
 *
 * Usage: npm run job:check-prices
 * Or schedule: curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/jobs/price-check
 */
async function main() {
  const { syncAllRetailers } = await import("../src/lib/integrations");
  const results = await syncAllRetailers();
  let connected = 0;
  for (const r of results) {
    if (r.status === "CONNECTED") connected++;
    console.log(`[${r.status}] ${r.retailer}: ${r.message}`);
  }
  console.log(`\nPrice check finished: ${results.length} retailers checked, ${connected} connected live feed(s).`);
  const failed = results.filter((r) => r.status === "ERROR");
  if (failed.length > 0) {
    console.error(`${failed.length} retailer sync(s) failed.`);
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    const { prisma } = await import("../src/lib/prisma");
    await prisma.$disconnect();
  });
