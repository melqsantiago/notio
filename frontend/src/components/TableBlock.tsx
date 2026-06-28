import { useEffect, useRef } from "react";

interface TableBlockProps {
  rows: string[][]; // matriz de celdas; la fila 0 es el encabezado
  onChange: (rows: string[][]) => void;
}

// Celda editable (contentEditable NO controlado). El texto se fija una vez al
// montar; no se reescribe desde props para no provocar saltos del cursor.
// Solo texto plano (sin HTML) -> sin riesgo de XSS en las tablas.
interface CellProps {
  value: string;
  header: boolean;
  onInput: (value: string) => void;
}

function Cell({ value, header, onInput }: CellProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.textContent = value;
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={ref}
      className={`ntable__cell ${header ? "ntable__cell--head" : ""}`}
      contentEditable
      suppressContentEditableWarning
      onInput={(e) => onInput(e.currentTarget.textContent ?? "")}
    />
  );
}

export function TableBlock({ rows, onChange }: TableBlockProps) {
  const numCols = rows[0]?.length ?? 0;

  // Clave de remontaje: cambia con las dimensiones. Al añadir/eliminar fila o
  // columna fuerza recrear las celdas para que reflejen la nueva matriz; al
  // teclear (dimensiones intactas) NO remonta, preservando el cursor.
  const dims = `${rows.length}x${numCols}`;

  const setCell = (r: number, c: number, value: string) => {
    const next = rows.map((row) => [...row]);
    next[r][c] = value;
    onChange(next);
  };

  const addRow = () => onChange([...rows, Array(numCols).fill("")]);
  const addCol = () => onChange(rows.map((row) => [...row, ""]));

  const deleteRow = (r: number) => {
    if (rows.length <= 2) return; // conserva encabezado + al menos una fila
    onChange(rows.filter((_, i) => i !== r));
  };

  const deleteCol = (c: number) => {
    if (numCols <= 1) return;
    onChange(rows.map((row) => row.filter((_, i) => i !== c)));
  };

  const header = rows[0] ?? [];
  const body = rows.slice(1);

  return (
    <div className="table-block">
      <div className="table-scroll">
        <table className="ntable">
          <thead>
            <tr>
              {header.map((cell, c) => (
                <th key={`${dims}-h-${c}`}>
                  <div className="ntable__th">
                    <Cell value={cell} header onInput={(v) => setCell(0, c, v)} />
                    {numCols > 1 && (
                      <button
                        className="ntable__del"
                        title="Eliminar columna"
                        onClick={() => deleteCol(c)}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </th>
              ))}
              {/* Columna de control para eliminar filas. */}
              <th className="ntable__ctl" aria-hidden />
            </tr>
          </thead>
          <tbody>
            {body.map((row, ri) => {
              const r = ri + 1;
              return (
                <tr key={`${dims}-r-${r}`}>
                  {row.map((cell, c) => (
                    <td key={`${dims}-c-${r}-${c}`}>
                      <Cell value={cell} header={false} onInput={(v) => setCell(r, c, v)} />
                    </td>
                  ))}
                  <td className="ntable__ctl">
                    {rows.length > 2 && (
                      <button className="ntable__del" title="Eliminar fila" onClick={() => deleteRow(r)}>
                        ×
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="table-actions">
        <button onClick={addRow}>+ Fila</button>
        <button onClick={addCol}>+ Columna</button>
      </div>
    </div>
  );
}
