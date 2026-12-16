/**
 * AI models like to write chemistry as \ce{2H2 + O2 -> 2H2O}. KaTeX needs a big
 * add-on for that, so we rewrite it into normal LaTeX it already understands.
 */
export function plainChemistry(latex: string): string {
  return latex.replace(/\\ce\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, body: string) => {
    const inner = body
      .replace(/<=>|<->/g, " \\rightleftharpoons ")
      .replace(/->/g, " \\rightarrow ")
      .replace(/\^\{?(\d*[+-])\}?/g, "^{$1}")
      .replace(/([A-Za-z)\]])(\d+)/g, "$1_{$2}");
    return `\\mathrm{${inner}}`;
  });
}
