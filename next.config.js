/** @type {import('next').NextConfig} */
const nextConfig = {
  // node-edge-tts usa "ws" (WebSocket) con un binding nativo opcional
  // (bufferutil) para hablar con el servicio de voz de Microsoft
  // Edge — el bundler de Next lo rompe si intenta empaquetarlo
  // ("bufferUtil.mask is not a function"). Se lo marca como paquete
  // externo para que use el require de Node normal en el servidor.
  //
  // isomorphic-dompurify/jsdom: mismo tipo de problema, encontrado en
  // vivo en producción (Vercel, Linux) — no se reproducía en Windows
  // local. Turbopack empaquetaba una dependencia transitiva de jsdom
  // (html-encoding-sniffer → @exodus/bytes) de forma que un require()
  // terminaba apuntando a un módulo ESM ("ERR_REQUIRE_ESM"), tirando
  // abajo toda la página /dashboard/integrations apenas se cargaba
  // (el import estaba al tope de actions.ts). Con esto, Node maneja
  // jsdom directo sin que Turbopack lo reempaquete mal.
  serverExternalPackages: ["node-edge-tts", "ws", "isomorphic-dompurify", "jsdom"],
};
module.exports = nextConfig;
