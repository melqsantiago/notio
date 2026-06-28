// Barra flotante de formato que aparece sobre el texto seleccionado.
interface InlineToolbarProps {
  top: number; // coordenadas de viewport (position: fixed)
  left: number;
  onCommand: (command: "bold" | "italic" | "underline") => void;
  onCode: () => void;
  onLink: () => void;
}

export function InlineToolbar({ top, left, onCommand, onCode, onLink }: InlineToolbarProps) {
  // onMouseDown con preventDefault: evita que el editor pierda la selección
  // al pulsar un botón (de lo contrario el comando no tendría sobre qué actuar).
  const press = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    fn();
  };

  return (
    <div className="inline-toolbar" style={{ top, left }}>
      <button className="inline-toolbar__btn" title="Negrita (Ctrl+B)" onMouseDown={press(() => onCommand("bold"))}>
        <b>B</b>
      </button>
      <button className="inline-toolbar__btn" title="Cursiva (Ctrl+I)" onMouseDown={press(() => onCommand("italic"))}>
        <i>I</i>
      </button>
      <button
        className="inline-toolbar__btn"
        title="Subrayado (Ctrl+U)"
        onMouseDown={press(() => onCommand("underline"))}
      >
        <u>U</u>
      </button>
      <button className="inline-toolbar__btn" title="Código" onMouseDown={press(onCode)}>
        {"</>"}
      </button>
      <button className="inline-toolbar__btn" title="Enlace" onMouseDown={press(onLink)}>
        🔗
      </button>
    </div>
  );
}
