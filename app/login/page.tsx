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
        <div className="top"><span>Tracker Keuangan</span></div>
        <div className="big">Halo, Sinta</div>
      </div>
      <form action={masuk} className="login-card">
        <label className="fgroup">
          <span className="flabel">Email</span>
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label className="fgroup">
          <span className="flabel">Kata sandi</span>
          <input name="password" type="password" required minLength={8} autoComplete="current-password" />
        </label>
        {e && <p className="err">{e}</p>}
        <div className="actions">
          <button className="btn" name="mode" value="masuk" style={{ flex: 1 }}>Masuk</button>
          <button className="btn outline" name="mode" value="daftar">Daftar</button>
        </div>
        <p className="sub" style={{ margin: 0 }}>
          Daftar hanya sekali untuk akunmu sendiri. Setelah itu, pendaftaran publik dimatikan di Supabase.
        </p>
      </form>
    </main>
  );
}
