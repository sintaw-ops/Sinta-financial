export default async function Segera({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f } = await searchParams;
  return (
    <>
      <h1>{f ?? "Fitur"}</h1>
      <div className="card">
        <b className="title">Segera hadir</b>
        <span className="sub">Layar ini sudah dirancang di desain dan menyusul di tahap berikutnya.</span>
      </div>
    </>
  );
}
