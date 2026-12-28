import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface EnvGlyphData { glyph: string; code: string }

function codeToChar(code: string): string {
  switch (code) {
    case 'PEA-PME':  return 'P+';
    case 'Livret A': return '₳';
    case 'LDDS':     return 'ⓁD';
    case 'SCPI':     return 'Sc';
    case 'Or':       return 'Au';
    case 'Crypto':   return '₿';
    default:         return code.charAt(0);
  }
}

@Component({
  selector: 'ui-env-glyph',
  standalone: true,
  template: `
    <div
      [class]="'env-glyph ' + env().glyph"
      [style]="sizeStyle()"
    >{{ char() }}</div>
  `,
  styles: `
    .env-glyph {
      width: 32px; height: 32px; border-radius: 9px;
      display: grid; place-items: center;
      font-weight: 700; font-size: 12px; color: #fff;
      background: var(--ink); flex-shrink: 0; letter-spacing: -0.02em;
      &.pea    { background: #5558E8; }
      &.peapme { background: #7A5AE0; }
      &.cto    { background: #C2541E; }
      &.av     { background: #00839B; }
      &.per    { background: #5B5F7A; }
      &.pee    { background: #0F6CBD; }
      &.livret { background: #8A5AC8; }
      &.crypto { background: #34375A; }
      &.immo   { background: #B4472E; }
      &.metal  { background: #A86F00; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvGlyphComponent {
  env  = input.required<EnvGlyphData>();
  size = input<number | null>(null);

  protected char      = computed(() => codeToChar(this.env().code));
  protected sizeStyle = computed(() => {
    const s = this.size();
    return s ? `width:${s}px;height:${s}px;font-size:${Math.round(s * 0.5)}px` : null;
  });
}
