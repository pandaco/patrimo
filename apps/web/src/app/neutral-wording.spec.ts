import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const workspace = join(__dirname, '../../../..');
const screens = ['apps/web/src', 'libs/web/data-access/src', 'libs/web/features/src', 'libs/web/ui/src', 'libs/shared/contracts/src'];

const before = '(?<![\\p{L}\\p{N}_-])';
const after = '(?![\\p{L}\\p{N}_(:.-])';
/** « tu », « vous » et « je », avec leurs possessifs ; l'apostrophe est celle des textes, pas celle du code. */
const person = new RegExp(`${before}(?:tu|toi|ton|ta|tes|vous|votre|vos|je|moi|mon|ma|mes|nous|notre|nos)${after}|${before}[tjm]’`, 'iu');
/** Les ordres les plus courants, à écrire à l'infinitif. */
const order = new RegExp(`${before}(?:Ajoute|Choisis|Donne|Essaie|Indique|Réessaie|Réessaye|Saisis|Vérifie|\\p{Lu}\\p{Ll}+ez)(?![\\p{L}\\p{N}_])`, 'u');
const comment = /^\s*(?:\/\/|\/?\*|<!--)/;

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(?:html|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

const isPersonal = (line: string): boolean => !comment.test(line) && (person.test(line) || order.test(line));

describe('Textes à la forme neutre', () => {
  it.each(['Vérifie ton compte', 'Votre compte', 'L’impôt t’est rendu', 'J’ai acheté', 'Je veux retirer', 'Vérifiez le format'])(
    'repère « %s »', text => expect(isPersonal(text)).toBe(true));

  it.each(['Vérifier le compte', 'Une vente en moins-value', 'Un PEA n’achète que des parts entières', 'Montants saisis à la main'])(
    'accepte « %s »', text => expect(isPersonal(text)).toBe(false));

  it('n’en laisse aucun à l’écran', () => {
    const files = screens.flatMap(folder => sources(join(workspace, folder)));
    expect(files.length).toBeGreaterThan(100);
    const found = files.flatMap(file => readFileSync(file, 'utf8').split('\n').flatMap((line, index) =>
      isPersonal(line) ? [`${relative(workspace, file)}:${index + 1} ${line.trim()}`] : []));
    expect(found).toEqual([]);
  });
});
