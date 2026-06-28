import { useEffect, useRef } from "react";
import type { Page } from "../types";

interface WikiMenuProps {
  items: Page[];
  highlight: number;
  top: number; // coordenadas de viewport (position: fixed)
  left: number;
  onSelect: (page: Page) => void;
}

// Menú flotante de autocompletado de páginas al escribir "[[".
// La navegación con teclado la gestiona el Editor (listener global).
export function WikiMenu({ items, highlight, top, left, onSelect }: WikiMenuProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${highlight}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  return (
    <div className="slash-menu" style={{ top, left }} ref={listRef}>
      <div className="slash-menu__hint">Enlazar a página</div>
      {items.length === 0 ? (
        <div className="slash-menu__empty">Sin páginas</div>
      ) : (
        items.map((item, i) => (
          <div
            key={item.id}
            data-index={i}
            className={`slash-menu__item ${i === highlight ? "slash-menu__item--active" : ""}`}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(item);
            }}
          >
            <span className="slash-menu__icon">{item.icon}</span>
            <span className="slash-menu__text">
              <span className="slash-menu__label">{item.title || "Sin título"}</span>
            </span>
          </div>
        ))
      )}
    </div>
  );
}
