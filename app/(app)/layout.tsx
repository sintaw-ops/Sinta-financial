import { supabaseServer } from "@/lib/supabase/server";
import { Suspense } from "react";
import Nav from "./nav";
import Feedback from "./feedback";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const { count } = await sb
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return (
    <main className="shell">
      {children}
      <Suspense fallback={null}><Feedback stamp={Date.now()} /></Suspense>
      <Nav pending={count ?? 0} />
    </main>
  );
}
