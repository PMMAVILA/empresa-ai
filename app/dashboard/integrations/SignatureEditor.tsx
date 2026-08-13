"use client";

import { useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import Image from "@tiptap/extension-image";
import FontFamily from "@tiptap/extension-font-family";
import { createClient } from "@/lib/supabase/client";
import { FontSize } from "./font-size-extension";

const COLOR_SWATCHES = [
  { label: "Ámbar", value: "#FFB020" },
  { label: "Naranja", value: "#FF7A1A" },
  { label: "Rojo", value: "#FF3D1F" },
  { label: "Azul", value: "#2E5A88" },
];

// Fuentes "web-safe" — se ven igual en casi cualquier cliente de
// correo, sin depender de que el destinatario tenga instalada una
// fuente rara.
const FONT_FAMILIES = [
  { label: "Por defecto", value: "" },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: "'Times New Roman', serif" },
  { label: "Courier New", value: "'Courier New', monospace" },
  { label: "Verdana", value: "Verdana, sans-serif" },
];

const FONT_SIZES = [
  { label: "Chico", value: "12px" },
  { label: "Normal", value: "" },
  { label: "Grande", value: "18px" },
  { label: "Muy grande", value: "24px" },
];

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export default function SignatureEditor({
  userId,
  initialValue,
  action,
}: {
  userId: string;
  initialValue: string;
  action: (formData: FormData) => void;
}) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const htmlFileInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      TextStyle,
      Color,
      // allowBase64: por defecto Tiptap descarta cualquier <img> con
      // src="data:..." — necesario para firmas con imagen incrustada
      // (ej. exportadas de Outlook/Gmail como un solo archivo .html).
      Image.configure({ allowBase64: true }),
      FontFamily,
      FontSize,
    ],
    content: initialValue || "<p></p>",
    editorProps: {
      attributes: {
        class: "border rounded px-2 py-1 min-h-[100px] text-sm focus:outline-none",
      },
    },
  });

  async function handleImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editor) return;

    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError("La imagen no puede pesar más de 2MB.");
      return;
    }

    setUploadError(null);
    setUploading(true);

    const supabase = createClient();
    const path = `${userId}/${crypto.randomUUID()}-${file.name}`;
    const { error } = await supabase.storage
      .from("signature-images")
      .upload(path, file);

    if (error) {
      setUploadError(error.message);
      setUploading(false);
      return;
    }

    const { data } = supabase.storage.from("signature-images").getPublicUrl(path);
    editor.chain().focus().setImage({ src: data.publicUrl }).run();
    setUploading(false);
  }

  async function handleHtmlFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editor) return;

    if (!/\.html?$/i.test(file.name)) {
      setImportError("Elegí un archivo .html.");
      return;
    }

    setImportError(null);
    const text = await file.text();
    // Tiptap ignora las etiquetas/atributos que no reconoce al
    // parsear el archivo — igual se vuelve a sanear server-side
    // (DOMPurify) antes de guardar, así que cargar un .html de otro
    // lado es seguro.
    editor.commands.setContent(text);
  }

  function handleSubmit(formData: FormData) {
    formData.set("signature", editor?.getHTML() ?? "");
    action(formData);
  }

  return (
    <form
      action={handleSubmit}
      className="w-full max-w-md border rounded px-4 py-3 flex flex-col gap-2 text-sm"
    >
      <p className="font-medium">Firma de correo</p>
      <p className="text-gray-500">
        Se agrega automáticamente al final de los correos que mande el
        asistente en tu nombre.
      </p>

      <div className="flex items-center gap-1 flex-wrap border-b pb-2">
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={`border rounded px-2 py-1 font-bold ${
            editor?.isActive("bold") ? "bg-black text-white" : ""
          }`}
        >
          N
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={`border rounded px-2 py-1 italic ${
            editor?.isActive("italic") ? "bg-black text-white" : ""
          }`}
        >
          I
        </button>
        {COLOR_SWATCHES.map((c) => (
          <button
            key={c.value}
            type="button"
            title={c.label}
            onClick={() => editor?.chain().focus().setColor(c.value).run()}
            className="w-6 h-6 rounded border"
            style={{ backgroundColor: c.value }}
          />
        ))}
        <button
          type="button"
          onClick={() => editor?.chain().focus().unsetColor().run()}
          className="border rounded px-2 py-1 text-xs"
        >
          Sin color
        </button>

        <select
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              editor?.chain().focus().setFontFamily(e.target.value).run();
            } else {
              editor?.chain().focus().unsetFontFamily().run();
            }
          }}
          className="border rounded px-1 py-1 text-xs"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.label} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        <select
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              editor?.chain().focus().setFontSize(e.target.value).run();
            } else {
              editor?.chain().focus().unsetFontSize().run();
            }
          }}
          className="border rounded px-1 py-1 text-xs"
        >
          {FONT_SIZES.map((f) => (
            <option key={f.label} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="border rounded px-2 py-1 text-xs"
        >
          {uploading ? "Subiendo..." : "+ Imagen"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImagePick}
        />

        <button
          type="button"
          onClick={() => htmlFileInputRef.current?.click()}
          className="border rounded px-2 py-1 text-xs"
        >
          Importar HTML
        </button>
        <input
          ref={htmlFileInputRef}
          type="file"
          accept=".html,.htm,text/html"
          className="hidden"
          onChange={handleHtmlFilePick}
        />
      </div>

      {importError && <p className="text-red-600 text-xs">{importError}</p>}
      {uploadError && <p className="text-red-600 text-xs">{uploadError}</p>}

      <EditorContent editor={editor} />

      <button
        type="submit"
        className="self-end bg-black text-white rounded px-3 py-2 text-sm"
      >
        Guardar
      </button>
    </form>
  );
}
