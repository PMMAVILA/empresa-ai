// Capa de ambiente: la "vida" de fondo del sistema (blobs a la deriva,
// rejilla en perspectiva, barrido láser, scanlines, viñeta).
//
// Es puramente decorativa y no recibe eventos. Todo se anima con
// transform/opacity para que corra en el compositor; ver globals.css
// para por qué acá no hay ningún filter:blur().
export default function Ambient() {
  return (
    <div className="ambient" aria-hidden="true">
      <div className="blob blob-a" />
      <div className="blob blob-b" />
      <div className="blob blob-c" />
      <div className="grid-floor" />
      <div className="sweep" />
      <div className="scanlines" />
      <div className="vignette" />
    </div>
  );
}
