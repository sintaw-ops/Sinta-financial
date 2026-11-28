# Tracker Keuangan Sinta (v2)

Next.js 15 + Supabase. Aplikasi lama (Streamlit) ada di `legacy-streamlit/`.

## Jalankan lokal
1. `cp .env.example .env.local`
2. `npm install && npm run dev`

## Deploy ke Vercel
- Import repositori, pilih branch `v2-nextjs`.
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` (lihat `.env.example`).
- Di Supabase (Authentication > URL Configuration), tambahkan domain Vercel ke Site URL.

## Sudah ada
Login, Beranda (sisa budget per kategori), Inbox (validasi, kunci duplikat, jenis pemasukan), Tambah manual (pengeluaran/pemasukan, sumber dana).

## Belum ada
Sinkron Gmail, impor PDF, aset, evaluasi, rekonsiliasi, kualitas data.
