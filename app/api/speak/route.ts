import { EdgeTTS } from "node-edge-tts";
import { mkdtemp, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

// TTS gratis vía el servicio de voz online de Microsoft Edge (no
// requiere API key ni tarjeta) — reemplaza a ElevenLabs, que se quedó
// sin créditos. El paquete solo puede escribir a un archivo, no
// devolver los bytes directo, así que se escribe a un directorio
// temporal, se lee el buffer, y se borra.
export async function POST(req: Request) {
  const { text } = await req.json();

  if (!text || typeof text !== "string") {
    return new Response("Falta el texto a sintetizar.", { status: 400 });
  }

  const dir = await mkdtemp(join(tmpdir(), "empresa-ai-tts-"));
  const filePath = join(dir, "speech.mp3");

  try {
    const tts = new EdgeTTS({
      voice: "es-US-PalomaNeural",
      lang: "es-US",
    });
    await tts.ttsPromise(text, filePath);
    const audioBuffer = await readFile(filePath);
    return new Response(audioBuffer, {
      headers: { "Content-Type": "audio/mpeg" },
    });
  } catch (err) {
    return new Response(`Error de Edge TTS: ${(err as Error).message}`, { status: 502 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
