import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

async function masuk(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const email = String(formData.get("email"));
  const password = String(formData.get("password"));
  const mode = String(formData.get("mode"));
  const { error } =
    mode === "daftar"
      ? await sb.auth.signUp({ email, password })
      : await sb.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?e=" + encodeURIComponent(error.message));
  redirect("/");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <main className="shell" style={{ paddingTop: 80 }}>
      <div className="hero">
        <small>Tracker Keuangan</small>
        <div className="big">Halo, Sinta</div>
      </div>
      <form action={masuk} className="card">
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label className="field">
          <span>Kata sandi</span>
          <input name="password" type="password" required minLength={8} autoComplete="current-password" />
        </label>
        {e && <p className="err">{e}</p>}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn" name="mode" value="masuk" style={{ flex: 1 }}>Masuk</button>
          <button className="btn ghost" name="mode" value="daftar">Daftar</button>
        </div>
        <p className="muted" style={{ marginTop: 12 }}>
          Daftar hanya sekali untuk akunmu sendiri. Setelah itu, pendaftaran publik dimatikan di Supabase.
        </p>
      </form>
    </main>
  );
}
