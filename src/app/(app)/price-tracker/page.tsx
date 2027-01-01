import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getTrackerData } from "@/lib/tracker";
import { PriceTrackerView } from "@/components/tracker/price-tracker-view";

export const metadata: Metadata = {
  title: "Price Tracker",
  description: "Track target prices and see when the lowest listed offer reaches your price.",
};

export default async function PriceTrackerPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/price-tracker");
  const data = await getTrackerData(user);
  return <PriceTrackerView initialData={data} />;
}
