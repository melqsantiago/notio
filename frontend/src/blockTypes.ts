// Catálogo de tipos de bloque disponibles en el menú "/".
// Centralizar aquí los metadatos evita duplicar etiquetas/iconos por la app.
import type { BlockType } from "./types";

export interface BlockTypeDef {
  type: BlockType;
  label: string;
  description: string;
  icon: string;
  // Palabras clave para filtrar en el menú "/" (además del label).
  keywords: string[];
}

export const BLOCK_TYPES: BlockTypeDef[] = [
  { type: "paragraph", label: "Texto", description: "Empieza a escribir texto plano.", icon: "¶", keywords: ["texto", "parrafo", "paragraph", "p"] },
  { type: "heading_1", label: "Encabezado 1", description: "Título de sección grande.", icon: "H1", keywords: ["titulo", "encabezado", "h1", "heading"] },
  { type: "heading_2", label: "Encabezado 2", description: "Título de sección mediano.", icon: "H2", keywords: ["titulo", "encabezado", "h2", "heading", "subtitulo"] },
  { type: "heading_3", label: "Encabezado 3", description: "Título de sección pequeño.", icon: "H3", keywords: ["titulo", "encabezado", "h3", "heading"] },
  { type: "bulleted_list", label: "Lista con viñetas", description: "Lista no ordenada.", icon: "•", keywords: ["lista", "vineta", "bullet", "ul"] },
  { type: "numbered_list", label: "Lista numerada", description: "Lista ordenada 1, 2, 3.", icon: "1.", keywords: ["lista", "numerada", "ordenada", "ol", "numbered"] },
  { type: "to_do", label: "Lista de tareas", description: "Casillas para marcar.", icon: "☑", keywords: ["tarea", "todo", "checkbox", "casilla", "pendiente"] },
  { type: "quote", label: "Cita", description: "Resalta una cita.", icon: "❝", keywords: ["cita", "quote", "blockquote"] },
  { type: "code", label: "Código", description: "Bloque de código monoespaciado.", icon: "</>", keywords: ["codigo", "code", "snippet"] },
  { type: "divider", label: "Divisor", description: "Línea separadora horizontal.", icon: "—", keywords: ["divisor", "linea", "separador", "divider", "hr"] },
  { type: "table", label: "Tabla", description: "Tabla simple con filas y columnas.", icon: "▦", keywords: ["tabla", "table", "cuadricula", "grid", "filas", "columnas"] },
];

// Lenguajes disponibles para los bloques de código.
export interface CodeLanguage {
  value: string;
  label: string;
}

export const CODE_LANGUAGES: CodeLanguage[] = [
  { value: "plain", label: "Texto plano" },
  { value: "bash", label: "Bash / Shell" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "json", label: "JSON" },
  { value: "yaml", label: "YAML" },
  { value: "sql", label: "SQL" },
  { value: "go", label: "Go" },
  { value: "python", label: "Python" },
  { value: "php", label: "PHP" },
  { value: "dockerfile", label: "Dockerfile" },
  { value: "nginx", label: "Nginx" },
  { value: "markdown", label: "Markdown" },
  { value: "xml", label: "XML" },
];

// Acceso rápido por tipo.
export const BLOCK_TYPE_MAP: Record<BlockType, BlockTypeDef> = BLOCK_TYPES.reduce(
  (acc, def) => {
    acc[def.type] = def;
    return acc;
  },
  {} as Record<BlockType, BlockTypeDef>,
);

// Atajos Markdown: si el texto del bloque es EXACTAMENTE una de estas claves
// (prefijo + espacio, o el símbolo completo), se convierte al tipo indicado.
const MARKDOWN_SHORTCUTS: Record<string, BlockType> = {
  "# ": "heading_1",
  "## ": "heading_2",
  "### ": "heading_3",
  "- ": "bulleted_list",
  "* ": "bulleted_list",
  "1. ": "numbered_list",
  "[] ": "to_do",
  "[ ] ": "to_do",
  "> ": "quote",
  "```": "code",
  "---": "divider",
};

// Devuelve el tipo de bloque al que convertir según el atajo Markdown, o null.
export function matchMarkdownShortcut(text: string): BlockType | null {
  return MARKDOWN_SHORTCUTS[text] ?? null;
}

// Texto de ayuda (placeholder) por tipo de bloque.
export function placeholderFor(type: BlockType): string {
  switch (type) {
    case "heading_1":
      return "Encabezado 1";
    case "heading_2":
      return "Encabezado 2";
    case "heading_3":
      return "Encabezado 3";
    case "to_do":
      return "Tarea pendiente";
    case "quote":
      return "Cita";
    case "code":
      return "Escribe código...";
    case "bulleted_list":
    case "numbered_list":
      return "Elemento de lista";
    default:
      return "Escribe '/' para comandos...";
  }
}
