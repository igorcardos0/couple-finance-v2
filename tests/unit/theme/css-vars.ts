import { readFileSync } from 'node:fs';

type Vars = Record<string, string>;

function declarations(css: string, selector: ':root' | '.dark'): Vars {
  // Captura o bloco de nível superior "<seletor> { ... }" (sem chaves aninhadas).
  const escaped = selector.replace('.', '\\.');
  const block = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  const vars: Vars = {};
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    vars[match[1]!] = match[2]!.trim();
  }
  return vars;
}

/** Lê as variáveis de tema do CSS: claro em `:root`, escuro em `.dark` (herda o que não redefine). */
export function readThemeVars(cssPath: string): { light: Vars; dark: Vars } {
  const css = readFileSync(cssPath, 'utf8');
  const light = declarations(css, ':root');
  const dark = { ...light, ...declarations(css, '.dark') };
  return { light, dark };
}
