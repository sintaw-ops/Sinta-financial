import type { SupabaseClient } from "@supabase/supabase-js";
import { terapkanTrip } from "./budget";

export type Periode = { id: string; start_on: string; end_on: string; status: string; closed_at?: string | null; note?: string | null };

export const wibTgl = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
const MS = 86_400_000;
export const hariAntara = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / MS);

type Tx = { amount: number; category_id: string | null; occurred_at: string; fund_sources: { kind: string } | null };

/** Angka ringkas satu periode: hanya transaksi tervalidasi. */
export async function ringkas(sb: SupabaseClient, p: Periode) {
  const awal = p.start_on + "T00:00:00+07:00";
  const akhir = p.end_on + "T23:59:59+07:00";
  const [{ data: ver }, { data: keluar }, { data: masuk }] = await Promise.all([
    sb.from("budget_versions").select("id").lte("effective_from", p.start_on).order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    sb.from("transactions").select("amount,category_id,occurred_at,fund_sources(kind)")
      .eq("status", "validated").eq("direction", "keluar").gte("occurred_at", awal).lte("occurred_at", akhir),
    sb.from("transactions").select("amount,income_type,occurred_at")
      .eq("status", "validated").eq("direction", "masuk").gte("occurred_at", awal).lte("occurred_at", akhir),
  ]);
  const { data: linesRaw } = ver
    ? await sb.from("budget_lines").select("category_id,amount,trip_id").eq("version_id", ver.id).eq("kind", "pengeluaran")
    : { data: [] as { category_id: string; amount: number; trip_id: string | null }[] };
  const lines = await terapkanTrip(sb, linesRaw ?? []);

  const semua = (keluar ?? []) as unknown as Tx[];
  const dariGaji = semua.filter((t) => !t.fund_sources || t.fund_sources.kind === "gaji");
  const dariLuar = semua.filter((t) => t.fund_sources && t.fund_sources.kind !== "gaji");
  const pakai = new Map<string, number>();
  dariGaji.forEach((t) => t.category_id && pakai.set(t.category_id, (pakai.get(t.category_id) ?? 0) + Number(t.amount)));
  const budget = new Map((lines ?? []).map((l) => [l.category_id as string, Number(l.amount)]));
  const jml = (a: { amount: number }[]) => a.reduce((s, x) => s + Number(x.amount), 0);

  const m = masuk ?? [];
  const pemasukan = jml(m.filter((x) => ["gaji_bulanan", "thr_hadiah", "hasil_investasi", "lainnya"].includes(x.income_type ?? "")));
  const bonus = jml(m.filter((x) => x.income_type === "bonus"));
  const pengeluaran = jml(dariGaji);
  return {
    pemasukan, bonus, pengeluaran, cashflow: pemasukan - pengeluaran,
    bonusDipakai: jml(dariLuar),
    totalBudget: [...budget.values()].reduce((a, b) => a + b, 0),
    budget, pakai, adaData: semua.length + m.length > 0,
  };
}

export const juta = (n: number) => (Math.abs(n) >= 1_000_000 ? (n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " jt" : Math.round(n / 1000).toLocaleString("id-ID") + " rb");
