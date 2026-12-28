/**
 * Lecture minimale d'une page HTML par attribut `data-testid`, seule chose dont le
 * scraping JustETF a besoin (évite une bibliothèque de DOM complète et ses dépendances).
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? match;
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

/** Contenu HTML de chaque élément portant ce `data-testid`, dans l'ordre du document. */
export function elementsByTestId(html: string, testId: string): string[] {
  const source = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
  const opening = new RegExp(`<([a-zA-Z][\\w-]*)\\b[^<>]*?\\sdata-testid=["']${testId}["'][^<>]*>`, 'g');
  const found: string[] = [];

  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    // On compte les balises de même nom pour trouver la fermeture correspondante.
    const tags = new RegExp(`<(/?)${match[1]}(?=[\\s/>])[^<>]*>`, 'gi');
    tags.lastIndex = opening.lastIndex;
    let depth = 1;
    for (let tag = tags.exec(source); tag; tag = tags.exec(source)) {
      depth += tag[1] ? -1 : tag[0].endsWith('/>') ? 0 : 1;
      if (depth === 0) {
        found.push(source.slice(opening.lastIndex, tag.index));
        break;
      }
    }
  }
  return found;
}

/** Texte, sans balises, des éléments portant ce `data-testid` (chaîne vide si absent). */
export function textByTestId(html: string, testId: string): string {
  return elementsByTestId(html, testId)
    .map(inner => decodeEntities(inner.replace(/<[^<>]*>/g, ' ')))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
