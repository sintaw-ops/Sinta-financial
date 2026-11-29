import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { exchangeCode, gmailProfile } from "@/lib/gmail";

export async function GET(req: NextRequest) {
  const back = (msg: string) => NextResponse.redirect(new URL("/inbox?sync=" + encodeURIComponent(msg), req.nextUrl.origin));
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back("Izin Gmail dibatalkan.");
  if (!sp.get("code") || sp.get("state") !== req.cookies.get("gmail_state")?.value) return back("Sesi hubungkan Gmail tidak valid, coba lagi.");

  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return NextResponse.redirect(new URL("/login", req.nextUrl.origin));

  try {
    const tok = await exchangeCode(sp.get("code")!, `${req.nextUrl.origin}/api/gmail/callback`);
    if (!tok.refresh_token) return back("Google tidak memberi refresh token. Cabut akses aplikasi di akun Google lalu hubungkan lagi.");
    const { emailAddress } = await gmailProfile(tok.access_token);

    const allowed = process.env.GMAIL_ALLOWED?.toLowerCase();
    if (allowed && emailAddress.toLowerCase() !== allowed) {
      return back(`Akun ${emailAddress} ditolak. Hubungkan ${allowed}.`);
    }
    const { error } = await sb.from("gmail_connections").upsert({
      user_id: u.user.id, email: emailAddress, refresh_token: tok.refresh_token,
    });
    if (error) return back("Gagal menyimpan: " + error.message);
    const res = back(`Gmail ${emailAddress} terhubung. Tekan Segarkan.`);
    res.cookies.delete("gmail_state");
    return res;
  } catch (e) {
    return back(e instanceof Error ? e.message : "Gagal menghubungkan Gmail.");
  }
}
