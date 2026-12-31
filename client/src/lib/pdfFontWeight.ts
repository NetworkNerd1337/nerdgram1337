/**
 * The PDF library knows only normal and bold Helvetica. Any other weight, such
 * as 600, falls back to Times. This rounds each weight on the drawing, and in
 * its own styles, to the nearer of the two. Call it just before svg2pdf.
 */
export function plainFontWeights(svg: SVGSVGElement): void {
  for (const element of [svg, ...svg.querySelectorAll("*")]) {
    const weight = element.getAttribute("font-weight");
    if (weight) element.setAttribute("font-weight", plainWeight(weight));
    const style = element.getAttribute("style");
    if (style) element.setAttribute("style", plainWeightsIn(style));
    if (element.tagName.toLowerCase() === "style" && element.textContent) {
      element.textContent = plainWeightsIn(element.textContent);
    }
  }
}

function plainWeightsIn(css: string): string {
  return css.replace(/(font-weight\s*:\s*)(\d{1,4})\b/gi, (_match, name: string, weight: string) => name + plainWeight(weight));
}

function plainWeight(weight: string): string {
  const value = Number(weight);
  return Number.isFinite(value) ? (value >= 600 ? "bold" : "normal") : weight;
}
