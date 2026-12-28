import { elementsByTestId, textByTestId } from './html-by-test-id';

describe('lecture HTML par data-testid', () => {
  const html = `
    <!-- <td data-testid="name">commentaire</td> -->
    <script>const x = '<td data-testid="name">script</td>';</script>
    <table>
      <tr class="a" data-testid="row"><td data-testid="name"> France </td><td data-testid="pct">12,5&nbsp;%</td></tr>
      <tr data-testid="row"><td data-testid="name">C&amp;A</td><td data-testid="pct">3%</td></tr>
    </table>
    <div data-testid="size">Fund size <div><br/>EUR 1,351 m</div></div>`;

  it('isole chaque ligne pour y relire ses cellules', () => {
    const rows = elementsByTestId(html, 'row');
    expect(rows.map(row => [textByTestId(row, 'name'), textByTestId(row, 'pct')])).toEqual([
      ['France', '12,5 %'],
      ['C&A', '3%'],
    ]);
  });

  it('suit les balises imbriquées de même nom', () => {
    expect(textByTestId(html, 'size')).toBe('Fund size EUR 1,351 m');
  });

  it('rend une chaîne vide quand le repère est absent', () => {
    expect(textByTestId(html, 'inconnu')).toBe('');
  });
});
