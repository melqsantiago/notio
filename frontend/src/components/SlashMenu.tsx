import { useEffect, useRef } from "react";
import type { BlockTypeDef } from "../blockTypes";
import type { BlockType } from "../types";

interface SlashMenuProps {
  items: BlockTypeDef[];
  highlight: number;
  top: number; // coordenadas de viewport (position: fixed)
  left: number;
  onSelect: (type: BlockType) => void;
}

// Menú flotante que aparece al escribir "/". La navegación con teclado
// (flechas/Enter/Escape) la gestiona el Editor mediante un listener global.
export function SlashMenu({ items, highlight, top, left, onSelect }: SlashMenuProps) {
  const listRef = useRef<HTMLDivElement>(null);

  // Mantiene visible el elemento resaltado al navegar con el teclado.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${highlight}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  if (items.length === 0) {
    return (
      <div className="slash-menu" style={{ top, left }}>
        <div className="slash-menu__empty">Sin resultados</div>
      </div>
    );
  }

  return (
    <div className="slash-menu" style={{ top, left }} ref={listRef}>
      {items.map((item, i) => (
        <div
          key={item.type}
          data-index={i}
          className={`slash-menu__item ${i === highlight ? "slash-menu__item--active" : ""}`}
          // onMouseDown (no onClick) para no perder el foco del editor antes de seleccionar.
          onMouseDown={(e) => {
            e.preventDefault();
            onSelect(item.type);
          }}
        >
          <span className="slash-menu__icon">{item.icon}</span>
          <span className="slash-menu__text">
            <span className="slash-menu__label">{item.label}</span>
            <span className="slash-menu__desc">{item.description}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
