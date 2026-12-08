import { htmlToText } from "@/lib/email/text";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

// Hanya email dari pengirim/jenis yang parsernya sudah ada yang diambil.
export const GMAIL_QUERY =
  '{(from:noreply@jago.com subject:"telah melakukan transfer") ' +
  '(from:noreply@jago.com "menggunakan kartu debit") ' +
  '(from:noreply@jago.com "melalui Mitra Jago") ' +
  '(from:noreply@jago.com "mengirimkan uang") ' +
  '(from:jago.com "menerima sejumlah uang") ' +
  "from:noreply.care@banksinarmas.com " +
  "from:transaction@banksinarmas.com " +
  'subject:"Credit Card Transaction Notification" ' +
  'subject:"Paid Your Jenius Credit Card"}';

export function googleEnv() {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret) throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET belum diisi di Vercel.");
  return { id, secret };
}

export async function exchangeCode(code: string, redirectUri: string) {
  const { id, secret } = googleEnv();
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description ?? j.error ?? "Gagal menukar kode Google");
  return j as { access_token: string; refresh_token?: string };
}

export async function accessTokenFrom(refreshToken: string) {
  const { id, secret } = googleEnv();
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: refreshToken, client_id: id, client_secret: secret, grant_type: "refresh_token" }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description ?? j.error ?? "Token Gmail ditolak, hubungkan ulang Gmail.");
  return j.access_token as string;
}

async function gget<T>(token: string, path: string): Promise<T> {
  const r = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!r.ok) throw new Error(`Gmail ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json() as Promise<T>;
}

export const gmailProfile = (token: string) => gget<{ emailAddress: string }>(token, "/profile");

export async function listMessageIds(token: string, query: string, max = 100): Promise<string[]> {
  const ids: string[] = [];
  let page = "";
  while (ids.length < max) {
    const q = new URLSearchParams({ q: query, maxResults: "50" });
    if (page) q.set("pageToken", page);
    const j = await gget<{ messages?: { id: string }[]; nextPageToken?: string }>(token, `/messages?${q}`);
    (j.messages ?? []).forEach((m) => ids.push(m.id));
    if (!j.nextPageToken) break;
    page = j.nextPageToken;
  }
  return ids.slice(0, max);
}

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
type Msg = { id: string; internalDate: string; payload: Part & { headers?: { name: string; value: string }[] } };

const b64 = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

function collect(p: Part, out: { plain: string[]; html: string[] }) {
  if (p.mimeType === "text/plain" && p.body?.data) out.plain.push(b64(p.body.data));
  if (p.mimeType === "text/html" && p.body?.data) out.html.push(htmlToText(b64(p.body.data)));
  (p.parts ?? []).forEach((c) => collect(c, out));
}

export async function fetchMessage(token: string, id: string) {
  const m = await gget<Msg>(token, `/messages/${id}?format=full`);
  const out = { plain: [] as string[], html: [] as string[] };
  collect(m.payload, out);
  const subject = m.payload.headers?.find((h) => h.name.toLowerCase() === "subject")?.value ?? "";
  return { id: m.id, subject, texts: [...out.plain, ...out.html], internalDate: Number(m.internalDate) };
}
