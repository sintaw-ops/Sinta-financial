# Tracker Keuangan Sinta (v2)

PWA mobile-first untuk mencatat pengeluaran harian dan evaluasi bulanan.
Next.js 15 (App Router) + Supabase (Postgres, Auth, RLS) + Vercel.
Aplikasi lama (Streamlit) ada di `legacy-streamlit/`.

## Aturan inti
- Semua transaksi masuk Inbox sebagai **Pending**; hanya **Validated** yang masuk dashboard.
- Periode anggaran 25 → 24. Beranda hanya menampilkan periode berjalan.
- Kartu kredit = akun. Bayar tagihan kartu = transfer (tetap tampil sebagai uang keluar nyata di Beranda).
- Beli aset = transfer, bukan pengeluaran. Bonus dilacak lewat "Sumber dana" dan tidak mengurangi budget bulanan.
- Transaksi kembar persis (akun, arah, nominal, menit, penerima) digabung otomatis saat insert (trigger `trg_aa_merge_exact_duplicate`; baris berjam 12.00.00 WIB dikecualikan). Kemiripan lain hanya ditandai (`duplicate_state = kandidat`).
- Pajak, bea meterai, biaya bank, dan bunga tervalidasi otomatis (trigger `trg_auto_validate_bank_charges`).
- Riwayat dimigrasi via PDF; input manual mulai 29 Nov 2026. Transaksi bertanggal sampai 28 Nov tidak boleh mengubah saldo atau aset saat ini.
- Saldo akun = `opening_balance` + transaksi Validated sejak `anchor_at` akun.
- Pemasukan riil tidak menghitung `transfer_antar_akun`, `pencairan_aset`, `pengembalian_patungan`.

## Fitur
Login, Beranda (sisa budget, per kategori, "Uang masuk, ke mana?", aset), Inbox (validasi, edit, kunci duplikat), Riwayat validasi (`/riwayat`), Tambah manual, Edit semua transaksi (`/transaksi/[id]`), Evaluasi (bulanan, bonus, liburan), Liburan (pos, anggota, patungan, ledger tunai/dibayarin teman, netting per teman), Aset (jenis, riwayat, cairkan, saldo, target, insight, dana darurat), Rencana (budget berversi), Rekonsiliasi, Impor PDF mutasi, Sinkron Gmail (hanya-baca), Kualitas data.

## Struktur
- `app/(app)/` halaman dan server actions; `app/api/gmail` callback OAuth dan sinkron.
- `lib/` logika: `periode`, `budget`, `aset`, `trip`, `rekon`, `gmail*`, `email/` (parser email bank), `pdf/` (parser mutasi Jago, Sinarmas, Jenius).
- `scripts/` tes parser: `npm test`.
- Skema database dikelola langsung di Supabase (project `ziethqznohtsxfptophs`); semua tabel memakai RLS pemilik.

## Tabel utama
`transactions`, `accounts`, `categories`, `periods`, `budget_versions`, `budget_lines`, `fund_sources`, `assets`, `asset_price_history`, `asset_disposals`, `trips`, `trip_items`, `trip_members`, `trip_ledger`, `merchant_rules`, `statement_imports`, `gmail_connections`, `app_settings`.

## Jalankan lokal
1. `cp .env.example .env.local`, isi nilainya.
2. `npm install && npm run dev`
3. Cek sebelum commit: `npx tsc --noEmit` dan `npm run build`.

## Deploy ke Vercel
- Import repositori, pilih branch `v2-nextjs`.
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_ALLOWED`, `OWN_NAME`. Rahasia hanya di Vercel, jangan di repositori.
- Di Supabase (Authentication > URL Configuration), tambahkan domain Vercel ke Site URL.

## Biaya
Tidak ada layanan berbayar yang wajib. Pastikan project Google Cloud untuk Gmail tidak terhubung ke billing account, dan cek plan Vercel serta Spend Cap Supabase.

## Catatan kerja
Dokumentasi produk lengkap (PRD) ada di claude.ai; ringkasan status dan keputusan ada di folder `tracker-keuangan/` pada Project "Personal".
