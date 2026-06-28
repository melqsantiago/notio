import { useEffect, useRef } from "react";
import type { BlockContent, EditorBlock } from "../types";
import { placeholderFor } from "../blockTypes";

interface BlockProps {
  block: EditorBlock;
  number?: number; // posición a mostrar en listas numeradas
  autoFocus: boolean;
  slashActive: boolean; // si el menú "/" está abierto sobre este bloque
  onChange: (key: string, content: Partial<BlockContent>) => void;
  onEnter: (key: string) => void;
  onDeleteEmpty: (key: string) => void;
  onSlash: (key: string, query: string | null, rect: DOMRect | null) => void;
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
// Se inicializa el texto una vez al montar y no se vuelve a escribir desde
// props, evitando saltos del cursor en cada pulsación.
// ---------------------------------------------------------------------------
interface EditableProps {
  initialText: string;
  placeholder: string;
  className: string;
  autoFocus: boolean;
  onInput: (text: string, rect: DOMRect) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

function Editable({ initialText, placeholder, className, autoFocus, onInput, onKeyDown }: EditableProps) {
  const ref = useRef<HTMLDivElement>(null);

  // Inicializa el texto al montar.
  useEffect(() => {
    if (ref.current) ref.current.textContent = initialText;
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
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      onInput={(e) => onInput(e.currentTarget.textContent ?? "", caretRect(e.currentTarget))}
      onKeyDown={onKeyDown}
    />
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
    if (props.slashActive) return; // el menú "/" captura las teclas de navegación
    const curText = e.currentTarget.textContent ?? "";
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      props.onEnter(block.key);
    } else if (e.key === "Backspace" && curText === "") {
      e.preventDefault();
      props.onDeleteEmpty(block.key);
    }
  };

  // Detecta "/" para abrir el menú de comandos.
  const handleInput = (t: string, rect: DOMRect) => {
    props.onChange(block.key, { text: t });
    if (t.startsWith("/")) props.onSlash(block.key, t.slice(1), rect);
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

  // --- Código: textarea ---
  if (block.type === "code") {
    return (
      <div className="block block--code">
        <textarea
          className="block__code"
          defaultValue={text}
          placeholder={placeholderFor("code")}
          autoFocus={props.autoFocus}
          onChange={(e) => props.onChange(block.key, { text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && e.currentTarget.value === "") {
              e.preventDefault();
              props.onDeleteEmpty(block.key);
            }
          }}
        />
      </div>
    );
  }

  const editable = (
    <Editable
      initialText={text}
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
