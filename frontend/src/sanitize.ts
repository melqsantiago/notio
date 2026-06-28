// Sanitización de HTML inline para el contenido de los bloques.
// El editor permite formato (negrita, cursiva, enlaces…) almacenado como HTML.
// Como ese HTML se reinyecta en el DOM al cargar, debe limpiarse para evitar
// XSS: se permite solo un conjunto reducido de etiquetas y atributos seguros.

// Etiquetas de formato inline permitidas.
const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "CODE", "A", "BR"]);

// Esquemas de URL seguros para enlaces.
const SAFE_HREF = /^(https?:|mailto:|\/|#)/i;

// Formato de UUID (para validar el id de los wiki-links internos).
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// Limpia recursivamente los nodos hijos de un contenedor.
function cleanNode(node: Node): void {
  // Copia la lista: la vamos a mutar mientras iteramos.
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) continue;

    if (child.nodeType !== Node.ELEMENT_NODE) {
      child.parentNode?.removeChild(child);
      continue;
    }

    const el = child as Element;

    // Etiqueta no permitida: la "desenvolvemos" conservando su texto/hijos.
    if (!ALLOWED_TAGS.has(el.tagName)) {
      // Limpia primero el subárbol para que los hijos promovidos ya sean
      // seguros (p. ej. un <script> anidado queda reducido a texto inerte).
      cleanNode(el);
      const parent = el.parentNode;
      if (parent) {
        while (el.firstChild) parent.insertBefore(el.firstChild, el);
        parent.removeChild(el);
      }
      continue;
    }

    // Enlaces: dos tipos.
    //  - Internos (wiki-link): atributo data-page con un UUID -> navegan dentro de la app.
    //  - Externos: href con esquema seguro -> abren en pestaña nueva.
    if (el.tagName === "A") {
      const pageRef = el.getAttribute("data-page") ?? "";
      const href = el.getAttribute("href") ?? "";
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name);
      if (UUID_RE.test(pageRef)) {
        el.setAttribute("data-page", pageRef);
        el.setAttribute("class", "wikilink");
      } else if (SAFE_HREF.test(href)) {
        el.setAttribute("href", href);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
    } else {
      // Resto de etiquetas: sin atributos (elimina on*, style, etc.).
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name);
    }

    cleanNode(el);
  }
}

// Devuelve una versión saneada del HTML inline recibido.
export function sanitizeInlineHtml(html: string): string {
  if (!html) return "";
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  cleanNode(tpl.content);
  return tpl.innerHTML;
}
