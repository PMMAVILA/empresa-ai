/** @type {import('next').NextConfig} */
const nextConfig = {
  // node-edge-tts usa "ws" (WebSocket) con un binding nativo opcional
  // (bufferutil) para hablar con el servicio de voz de Microsoft
  // Edge — el bundler de Next lo rompe si intenta empaquetarlo
  // ("bufferUtil.mask is not a function"). Se lo marca como paquete
  // externo para que use el require de Node normal en el servidor.
  experimental: {
    serverComponentsExternalPackages: ["node-edge-tts", "ws"],
  },
};
module.exports = nextConfig;
