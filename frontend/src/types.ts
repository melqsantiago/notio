// Tipos compartidos del dominio, alineados con el JSON de la API Go.

export type BlockType =
  | "paragraph"
  | "heading_1"
  | "heading_2"
  | "heading_3"
  | "bulleted_list"
  | "numbered_list"
  | "to_do"
  | "quote"
  | "code"
  | "divider"
  | "table";

// Contenido flexible de un bloque. Cada tipo usa los campos que necesita.
export interface BlockContent {
  text?: string;
  checked?: boolean; // solo to_do
  language?: string; // solo code
  rows?: string[][]; // solo table: matriz de celdas (fila 0 = encabezado)
}

// Página tal cual la devuelve la API.
export interface Page {
  id: string;
  parentId: string | null;
  title: string;
  icon: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

// Bloque tal cual lo devuelve la API.
export interface Block {
  id: string;
  pageId: string;
  type: BlockType;
  content: BlockContent;
  position: number;
  createdAt: string;
  updatedAt: string;
}

// Página en la papelera (eliminada).
export interface TrashItem {
  id: string;
  title: string;
  icon: string;
  deletedAt: string;
}

// Resultado de búsqueda: una página coincidente con vista previa.
export interface SearchResult {
  pageId: string;
  title: string;
  icon: string;
  snippet: string;
}

// Representación local de un bloque dentro del editor.
// 'key' es un identificador estable en cliente para React (independiente del
// id del servidor, que cambia en cada guardado al reemplazar los bloques).
export interface EditorBlock {
  key: string;
  type: BlockType;
  content: BlockContent;
}
