"use server";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

const angka = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/\D/g, "")) || 0;

export async function buatTrip(fd: FormData) {
  const sb = await supabaseServer();
  const name = String(fd.get("name") ?? "").trim();
  if (!name) redirect("/liburan?e=" + encodeURIComponent("Nama trip wajib diisi."));
  const m = (fd.get("start_on") as string) || "", s = (fd.get("end_on") as string) || "";
  if (m && s && s < m) redirect("/liburan?e=" + encodeURIComponent("Tanggal selesai harus setelah tanggal mulai."));
  const { data, error } = await sb.from("trips").insert({
    name, start_on: (fd.get("start_on") as string) || null, end_on: (fd.get("end_on") as string) || null,
  }).select("id").single();
  if (error || !data) redirect("/liburan?e=" + encodeURIComponent(error?.message ?? "Gagal membuat trip."));
  await sb.from("trip_members").insert({ trip_id: data.id, name: "Saya", is_me: true, sort: 0 });
  const POS = ["Tiket pesawat", "Hotel", "Makan", "Transport lokal", "Tiket & aktivitas", "Belanja", "Oleh-oleh", "Lain-lain"];
  await sb.from("trip_items").insert(POS.map((label, sort) => ({ trip_id: data.id, label, est_amount: 0, sort })));
  revalidatePath("/", "layout");
  redirect(`/liburan/${data.id}`);
}

export async function tambahPos(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  const label = String(fd.get("label") ?? "").trim();
  if (!label) redirect(`/liburan/${trip_id}?e=` + encodeURIComponent("Nama pos wajib diisi."));
  const { count } = await sb.from("trip_items").select("id", { count: "exact", head: true }).eq("trip_id", trip_id);
  const { error } = await sb.from("trip_items").insert({ trip_id, label, est_amount: angka(fd.get("est_amount")), sort: count ?? 0 });
  if (error) redirect(`/liburan/${trip_id}?e=` + encodeURIComponent(error.message));
  revalidatePath("/", "layout");
  redirect(`/liburan/${trip_id}`);
}

export async function ubahPos(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  const label = String(fd.get("label") ?? "").trim();
  await sb.from("trip_items").update({ ...(label ? { label } : {}), est_amount: angka(fd.get("est_amount")) }).eq("id", String(fd.get("id")));
  revalidatePath("/", "layout");
}

export async function hapusPos(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  await sb.from("trip_items").delete().eq("id", String(fd.get("id")));
  revalidatePath("/", "layout");
}

export async function ubahTrip(fd: FormData) {
  const sb = await supabaseServer();
  const id = String(fd.get("id"));
  const name = String(fd.get("name") ?? "").trim();
  await sb.from("trips").update({ ...(name ? { name } : {}), start_on: (fd.get("start_on") as string) || null, end_on: (fd.get("end_on") as string) || null, kas_per_orang: angka(fd.get("kas_per_orang")) }).eq("id", id);
  revalidatePath("/", "layout");
}

export async function hapusTrip(fd: FormData) {
  const sb = await supabaseServer();
  await sb.from("trips").delete().eq("id", String(fd.get("id")));
  revalidatePath("/", "layout");
  redirect("/liburan");
}

export async function tambahAnggota(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  const nama = String(fd.get("name") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!nama.length) redirect(`/liburan/${trip_id}?e=` + encodeURIComponent("Nama anggota wajib diisi."));
  const { count } = await sb.from("trip_members").select("id", { count: "exact", head: true }).eq("trip_id", trip_id);
  const { error } = await sb.from("trip_members").insert(nama.map((name, i) => ({ trip_id, name, is_me: false, sort: (count ?? 0) + i })));
  if (error) redirect(`/liburan/${trip_id}?e=` + encodeURIComponent(error.message));
  revalidatePath("/", "layout");
  redirect(`/liburan/${trip_id}`);
}

export async function hapusAnggota(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  await sb.from("trip_members").delete().eq("id", String(fd.get("id"))).eq("is_me", false);
  revalidatePath("/", "layout");
}

export async function tambahLedger(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  const item = String(fd.get("item") ?? "").trim();
  const amount = angka(fd.get("amount"));
  const payer = String(fd.get("payer") ?? "");
  const tanggal = String(fd.get("tanggal") ?? "");
  if (!item || !amount || !payer || !tanggal) redirect(`/liburan/${trip_id}?e=` + encodeURIComponent("Isi item, nominal, pembayar, dan tanggal."));
  const { data: ms } = await sb.from("trip_members").select("id,is_me").eq("trip_id", trip_id);
  const me = (ms ?? []).find((m) => m.is_me);
  const bagi = String(fd.get("bagi") ?? "rata");
  const split_with = bagi === "saya" ? (me ? [me.id] : []) : (ms ?? []).map((m) => m.id);
  const { error } = await sb.from("trip_ledger").insert({
    trip_id, payer_member_id: payer, occurred_on: tanggal, item, amount, split_with,
    trip_item_id: (fd.get("trip_item_id") as string) || null, note: (fd.get("note") as string) || null,
  });
  if (error) redirect(`/liburan/${trip_id}?e=` + encodeURIComponent(error.message));
  revalidatePath("/", "layout");
  redirect(`/liburan/${trip_id}`);
}

export async function hapusLedger(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  await sb.from("trip_ledger").delete().eq("id", String(fd.get("id")));
  revalidatePath("/", "layout");
  redirect(`/liburan/${trip_id}`);
}

export async function ubahLedger(fd: FormData) {
  const sb = await supabaseServer();
  const trip_id = String(fd.get("trip_id"));
  const id = String(fd.get("id"));
  const item = String(fd.get("item") ?? "").trim();
  const amount = angka(fd.get("amount"));
  const payer = String(fd.get("payer") ?? "");
  const tanggal = String(fd.get("tanggal") ?? "");
  if (!item || !amount || !payer || !tanggal) redirect(`/liburan/${trip_id}/ledger/${id}?e=` + encodeURIComponent("Isi item, nominal, pembayar, dan tanggal."), RedirectType.replace);
  const { data: ms } = await sb.from("trip_members").select("id,is_me").eq("trip_id", trip_id);
  const me = (ms ?? []).find((m) => m.is_me);
  const bagi = String(fd.get("bagi") ?? "rata");
  const split_with = bagi === "saya" ? (me ? [me.id] : []) : bagi.startsWith("m:") ? [bagi.slice(2)] : (ms ?? []).map((m) => m.id);
  const { error } = await sb.from("trip_ledger").update({
    payer_member_id: payer, occurred_on: tanggal, item, amount, split_with,
    trip_item_id: (fd.get("trip_item_id") as string) || null, note: (fd.get("note") as string) || null,
  }).eq("id", id);
  if (error) redirect(`/liburan/${trip_id}/ledger/${id}?e=` + encodeURIComponent(error.message), RedirectType.replace);
  revalidatePath("/", "layout");
  redirect(`/liburan/${trip_id}/ledger/${id}?ok=1`, RedirectType.replace);
}
