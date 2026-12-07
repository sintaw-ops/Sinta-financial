import type { Metadata } from "next";

export const metadata: Metadata = { title: "Kebijakan Privasi | Tracker Keuangan" };

export default function Privacy() {
  return (
    <main className="shell" style={{ paddingTop: 32, paddingBottom: 48 }}>
      <h1>Kebijakan Privasi</h1>
      <p>Tracker Keuangan adalah aplikasi pribadi untuk mencatat dan meninjau transaksi keuangan pemiliknya sendiri.</p>

      <h2>Data yang diakses</h2>
      <p>
        Dengan izin pemilik akun, aplikasi membaca Gmail (akses hanya-baca) untuk mencari email notifikasi transaksi
        dari bank. Aplikasi tidak mengirim, mengubah, atau menghapus email.
      </p>

      <h2>Data yang disimpan</h2>
      <p>
        Yang disimpan adalah rincian transaksi (tanggal, nominal, penerima, catatan, ID email), alamat Gmail yang
        terhubung, dan token akses dari Google. Data disimpan di Supabase, dan aplikasi dijalankan di Vercel.
      </p>

      <h2>Penggunaan dan pembagian data</h2>
      <p>
        Data dipakai hanya untuk menampilkan catatan keuangan kepada pemiliknya. Data tidak dijual, tidak dipakai untuk
        iklan, dan tidak dibagikan ke pihak lain di luar penyedia layanan di atas.
      </p>
      <p>
        Penggunaan data dari Google API mengikuti{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>,
        termasuk ketentuan Limited Use.
      </p>

      <h2>Mencabut akses dan menghapus data</h2>
      <p>
        Akses Gmail bisa dicabut kapan saja di{" "}
        <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>. Untuk penghapusan data,
        hubungi pemilik aplikasi lewat email dukungan yang tercantum di layar izin Google.
      </p>
    </main>
  );
}
