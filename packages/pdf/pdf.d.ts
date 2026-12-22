// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os tipos do gerador de PDF, para o KanGest (TypeScript). O código está em pdf.js.

export interface Papel { largura: number; altura: number }
export const A4: Papel;
export const A5: Papel;
export interface Letra { tamanho?: number; negrito?: boolean; cor?: string; alinhar?: 'esquerda' | 'direita' | 'centro' }
export interface Imagem { largura: number; altura: number; cinza: boolean; filtro: string; dados: Uint8Array; alfa: Uint8Array | null }
export interface Pdf {
  formato: Papel;
  readonly paginas: number;
  novaPagina(): Pdf;
  irParaPagina(i: number): Pdf;
  largura(texto: unknown, tamanho: number, negrito?: boolean): number;
  partir(texto: unknown, largura: number, tamanho: number, negrito?: boolean): string[];
  texto(x: number, y: number, texto: string, letra?: Letra): number;
  linha(x1: number, y1: number, x2: number, y2: number, o?: { cor?: string; espessura?: number; tracejado?: number[] | null }): void;
  rectangulo(x: number, y: number, l: number, a: number, o?: { cor?: string | null; contorno?: string | null; espessura?: number; raio?: number }): void;
  caminho(desenho: string, x: number, y: number, escala: number, cor?: string): void;
  imagem(imagem: Imagem, x: number, y: number, l: number, a: number): void;
  ligacao(x: number, y: number, l: number, a: number, url: string): void;
  bytes(): Uint8Array;
}
export function codificar(texto: unknown): number[];
export function larguraDoTexto(texto: unknown, tamanho: number, negrito?: boolean): number;
export function partirTexto(texto: unknown, largura: number, tamanho: number, negrito?: boolean): string[];
export function criarPdf(o?: { formato?: Papel; titulo?: string; autor?: string; data?: Date; escala?: number }): Pdf;
export function lerImagem(origem: Uint8Array | string | null | undefined): Promise<Imagem | null>;
