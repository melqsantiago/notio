import { useEffect, useRef } from "react";
import type { BlockContent, BlockType, EditorBlock } from "../types";
import { placeholderFor, CODE_LANGUAGES, matchMarkdownShortcut } from "../blockTypes";
import { sanitizeInlineHtml } from "../sanitize";
import { TableBlock } from "./TableBlock";

interface BlockProps {
  block: EditorBlock;
  number?: number; // posición a mostrar en listas numeradas
  autoFocus: boolean;
  slashActive: boolean; // si el menú "/" está abierto sobre este bloque
  onChange: (key: string, content: Partial<BlockContent>) => void;
  onEnter: (key: string) => void;
  onDeleteEmpty: (key: string) => void;
  onSlash: (key: string, query: string | null, rect: DOMRect | null) => void;
  onConvert: (key: string, type: BlockType) => void;
  onWikiLink: (key: string, query: string | null, rect: DOMRect | null) => void;
  wikiActive: boolean; // si el menú de wiki-links está abierto sobre este bloque
}

// Detecta si el cursor está dentro de un "[[query" sin cerrar (para wiki-links).
// Devuelve la query escrita tras "[[", o null.
function detectWikiQuery(): string | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const node = sel.getRangeAt(0).startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const before = (node.textContent ?? "").slice(0, sel.getRangeAt(0).startOffset);
  const idx = before.lastIndexOf("[[");
  if (idx === -1) return null;
  const after = before.slice(idx + 2);
  // Query inválida si contiene corchetes o salto de línea (ya cerrada o ambigua).
  if (/[[\]\n]/.test(after)) return null;
  return after;
}

// Coloca el cursor al final del contenido de un elemento editable.
function focusEnd(el: HTMLElement) {
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

// Devuelve la posición del cursor (para anclar el menú "/").
function caretRect(el: HTMLElement): DOMRect {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const r = sel.getRangeAt(0).cloneRange();
    const rects = r.getClientRects();
    if (rects.length > 0) return rects[0] as DOMRect;
  }
  return el.getBoundingClientRect();
}

// ---------------------------------------------------------------------------
// Editable: div contentEditable NO controlado por React.
// El contenido se inicializa una vez al montar (innerHTML saneado) y no se
// reescribe desde props, evitando saltos del cursor al teclear. Soporta
// formato inline (negrita, cursiva, enlaces…) almacenado como HTML.
// ---------------------------------------------------------------------------
interface EditableProps {
  dataKey: string;
  initialHtml: string;
  placeholder: string;
  className: string;
  autoFocus: boolean;
  // html = innerHTML saneado (para guardar); plain = texto plano (para "/" y vacío).
  onInput: (html: string, plain: string, rect: DOMRect) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

function Editable({ dataKey, initialHtml, placeholder, className, autoFocus, onInput, onKeyDown }: EditableProps) {
  const ref = useRef<HTMLDivElement>(null);

  // Inicializa el contenido al montar (saneado por seguridad).
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = sanitizeInlineHtml(initialHtml);
    // Solo al montar; el contenido posterior lo gestiona el DOM directamente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Toma el foco cuando el editor lo solicita (bloque nuevo o tras borrar).
  useEffect(() => {
    if (autoFocus && ref.current) focusEnd(ref.current);
  }, [autoFocus]);

  return (
    <div
      ref={ref}
      className={className}
      data-key={dataKey}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      onInput={(e) =>
        onInput(
          sanitizeInlineHtml(e.currentTarget.innerHTML),
          e.currentTarget.textContent ?? "",
          caretRect(e.currentTarget),
        )
      }
      onKeyDown={onKeyDown}
    />
  );
}

// ---------------------------------------------------------------------------
// CodeBlock: textarea de código que crece en altura según su contenido
// (sin scroll interno), de modo que la nota se adapta al tamaño del código.
// ---------------------------------------------------------------------------
interface CodeBlockProps {
  block: EditorBlock;
  autoFocus: boolean;
  onChange: (key: string, content: Partial<BlockContent>) => void;
  onDeleteEmpty: (key: string) => void;
}

function CodeBlock({ block, autoFocus, onChange, onDeleteEmpty }: CodeBlockProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const language = block.content.language ?? "plain";

  // Ajusta la altura del textarea a su contenido.
  const autoResize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };

  // Ajusta al montar (para contenido ya existente al cargar la página).
  useEffect(() => {
    autoResize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="block block--code">
      <div className="block__code-header">
        <select
          className="block__code-lang"
          value={language}
          onChange={(e) => onChange(block.key, { language: e.target.value })}
        >
          {CODE_LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      <textarea
        ref={ref}
        className="block__code"
        defaultValue={block.content.text ?? ""}
        placeholder={placeholderFor("code")}
        autoFocus={autoFocus}
        spellCheck={false}
        rows={1}
        onChange={(e) => {
          onChange(block.key, { text: e.target.value });
          autoResize();
        }}
        onKeyDown={(e) => {
          if (e.key === "Backspace" && e.currentTarget.value === "") {
            e.preventDefault();
            onDeleteEmpty(block.key);
          }
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Block: renderiza un bloque según su tipo.
// ---------------------------------------------------------------------------
export function Block(props: BlockProps) {
  const { block } = props;
  const text = block.content.text ?? "";

  // Manejo común de teclas para bloques de texto.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Los menús flotantes ("/" y wiki-links) capturan las teclas de navegación.
    if (props.slashActive || props.wikiActive) return;

    // Atajos de formato inline (Ctrl/Cmd + B/I/U).
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b" || k === "i" || k === "u") {
        e.preventDefault();
        document.execCommand("styleWithCSS", false, "false");
        document.execCommand(k === "b" ? "bold" : k === "i" ? "italic" : "underline");
        return;
      }
    }

    const plain = e.currentTarget.textContent ?? "";
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      props.onEnter(block.key);
    } else if (e.key === "Backspace" && plain === "") {
      e.preventDefault();
      props.onDeleteEmpty(block.key);
    }
  };

  // Procesa la entrada: atajos Markdown, comando "/" y guardado del texto.
  const handleInput = (html: string, plain: string, rect: DOMRect) => {
    // Atajo Markdown: si el texto es exactamente un disparador, convierte el bloque.
    const mdType = matchMarkdownShortcut(plain);
    if (mdType) {
      props.onConvert(block.key, mdType);
      return; // no guardamos el texto del disparador
    }
    props.onChange(block.key, { text: html });

    // Wiki-link: si el cursor está dentro de un "[[query", abre su menú.
    const wikiQuery = detectWikiQuery();
    if (wikiQuery !== null) {
      props.onWikiLink(block.key, wikiQuery, rect);
      props.onSlash(block.key, null, null);
      return;
    }
    props.onWikiLink(block.key, null, null);

    if (plain.startsWith("/")) props.onSlash(block.key, plain.slice(1), rect);
    else props.onSlash(block.key, null, null);
  };

  // --- Divisor: no editable ---
  if (block.type === "divider") {
    return (
      <div className="block block--divider">
        <hr />
      </div>
    );
  }

  // --- Tabla ---
  if (block.type === "table") {
    return (
      <div className="block block--table">
        <TableBlock
          rows={block.content.rows ?? [["", ""], ["", ""]]}
          onChange={(rows) => props.onChange(block.key, { rows })}
        />
      </div>
    );
  }

  // --- Código: textarea auto-expandible con selector de lenguaje ---
  if (block.type === "code") {
    return (
      <CodeBlock
        block={block}
        autoFocus={props.autoFocus}
        onChange={props.onChange}
        onDeleteEmpty={props.onDeleteEmpty}
      />
    );
  }

  const editable = (
    <Editable
      dataKey={block.key}
      initialHtml={text}
      placeholder={placeholderFor(block.type)}
      className={`block__text block__text--${block.type}`}
      autoFocus={props.autoFocus}
      onInput={handleInput}
      onKeyDown={handleKeyDown}
    />
  );

  // --- Lista de tareas ---
  if (block.type === "to_do") {
    const done = block.content.checked ?? false;
    return (
      <div className="block block--todo">
        <input
          type="checkbox"
          checked={done}
          onChange={(e) => props.onChange(block.key, { checked: e.target.checked })}
        />
        <div className={`block__todo-text ${done ? "block__todo-text--done" : ""}`}>{editable}</div>
      </div>
    );
  }

  // --- Listas con viñeta / numeradas ---
  if (block.type === "bulleted_list") {
    return (
      <div className="block block--list">
        <span className="block__marker">•</span>
        {editable}
      </div>
    );
  }
  if (block.type === "numbered_list") {
    return (
      <div className="block block--list">
        <span className="block__marker">{props.number ?? 1}.</span>
        {editable}
      </div>
    );
  }

  // --- Cita ---
  if (block.type === "quote") {
    return <div className="block block--quote">{editable}</div>;
  }

  // --- Encabezados y párrafo ---
  return <div className={`block block--${block.type}`}>{editable}</div>;
}
