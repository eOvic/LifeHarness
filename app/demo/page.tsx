import type { Metadata } from "next";
import Demo from "@/components/Demo";
import { DEMO_TZ } from "@/src/core/demo";
import { nowIn } from "@/src/core/time";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Example week · LifeHarness" };

/** The date comes from here, not from the browser: both must draw the same week, or hydration fails. */
export default function DemoPage() {
  return <Demo today={nowIn(DEMO_TZ).date} />;
}
