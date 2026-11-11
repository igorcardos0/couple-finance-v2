import { getDocumentProxy } from 'unpdf';
import {
  type AnonymizeOptions,
  anonymizeText,
  createContext,
  ENDS_WITH_TRANSFER_KEYWORD,
  type ReplacementKind,
  thirdPartyLabel,
} from './core';

/** Um pedaço de texto do PDF com a posição na página (os parsers de fatura usam a posição). */
export interface PdfTextItem {
  page: number;
  x: number;
  y: number;
  str: string;
}

/** Extrai o texto do PDF com posição. Lança erro com name "PasswordException" se faltar senha. */
export async function extractPdfTextItems(
  bytes: Uint8Array,
  password?: string,
): Promise<PdfTextItem[]> {
  // pdf.js pode transferir o buffer; trabalhamos numa cópia
  const pdf = await getDocumentProxy(new Uint8Array(bytes), password ? { password } : {});
  const items: PdfTextItem[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if (!('str' in item) || item.str.trim() === '') continue;
      items.push({
        page: pageNumber,
        x: Math.round(item.transform[4] * 100) / 100,
        y: Math.round(item.transform[5] * 100) / 100,
        str: item.str,
      });
    }
  }
  return items;
}

/**
 * Anonimiza cada pedaço de texto do PDF, mantendo página e posição.
 * - TERCEIRO n é consistente no documento inteiro (contexto compartilhado);
 * - um pedaço que vem logo depois de "Pix enviado para", "TED -" etc. e tem cara de nome é
 *   tratado como contraparte (no PDF o nome costuma ser um pedaço separado).
 */
export function anonymizePdfItems(
  items: PdfTextItem[],
  opts: AnonymizeOptions,
): { items: PdfTextItem[]; counts: Record<ReplacementKind, number> } {
  const ctx = createContext();
  const total = {} as Record<ReplacementKind, number>;
  let previous: PdfTextItem | undefined;
  const out = items.map((item) => {
    const { output, counts } = anonymizeText(item.str, 'txt', opts, ctx);
    for (const [kind, n] of Object.entries(counts) as [ReplacementKind, number][]) {
      total[kind] = (total[kind] ?? 0) + n;
    }
    let str = output;
    if (previous?.page === item.page && ENDS_WITH_TRANSFER_KEYWORD.test(previous.str)) {
      const label = thirdPartyLabel(output, ctx);
      if (label) {
        str = label;
        total.third_party = (total.third_party ?? 0) + 1;
      }
    }
    previous = item;
    return { ...item, str };
  });
  return { items: out, counts: total };
}
