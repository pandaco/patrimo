import { BadRequestException } from '@nestjs/common';
import { unzipSync } from 'fflate';

export interface StatementFile {
  name: string;
  data: Buffer;
}

const MAX_UNZIPPED_BYTES = 5_000_000;

const isZip = (data: Uint8Array): boolean => data[0] === 0x50 && data[1] === 0x4b;
const isPdf = (data: Uint8Array): boolean => Buffer.from(data.subarray(0, 5)).toString() === '%PDF-';

/** UTF-8 quand le fichier l'est, latin-1 sinon (Fortuneo). */
function decode(data: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return Buffer.from(data).toString('latin1');
  }
}

/** Remet le texte d'un PDF en lignes, de haut en bas puis de gauche à droite. */
async function pdfText(data: Uint8Array): Promise<string> {
  const { getDocumentProxy } = await import('unpdf');
  const document = await getDocumentProxy(new Uint8Array(data));
  const lines: string[] = [];
  for (let number = 1; number <= Math.min(document.numPages, 50); number++) {
    const content = await (await document.getPage(number)).getTextContent();
    const rows = new Map<number, { x: number; text: string }[]>();
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Math.round(item.transform[5]);
      rows.set(y, [...(rows.get(y) ?? []), { x: item.transform[4], text: item.str }]);
    }
    for (const [, cells] of [...rows].sort(([first], [second]) => second - first)) {
      lines.push(cells.sort((first, second) => first.x - second.x).map(cell => cell.text).join(''));
    }
  }
  return lines.join('\n');
}

/** Texte de chaque fichier déposé, archives et PDF compris. */
export async function readStatementFiles(files: readonly StatementFile[]): Promise<{ name: string; text: string }[]> {
  const texts: { name: string; text: string }[] = [];
  for (const { name, data } of files) {
    try {
      if (isPdf(data)) {
        texts.push({ name, text: await pdfText(data) });
      } else if (isZip(data)) {
        let total = 0;
        const entries = unzipSync(data, {
          // Une archive piégée annonce bien plus qu'un relevé ne pèse.
          filter: entry => (total += entry.originalSize) <= MAX_UNZIPPED_BYTES && /\.csv$/i.test(entry.name),
        });
        for (const [entry, bytes] of Object.entries(entries)) texts.push({ name: entry, text: decode(bytes) });
      } else {
        texts.push({ name, text: decode(data) });
      }
    } catch {
      throw new BadRequestException(`Fichier illisible : ${name}`);
    }
  }
  return texts;
}
