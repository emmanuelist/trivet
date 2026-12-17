// Fonts for generated images (link previews). The image renderer needs TrueType, so this asks the
// Google Fonts CSS API for a static instance of the page's display face, subset to the text drawn.
// If the font cannot be fetched the image is still drawn, in the renderer's default face.

export async function displayFont(text: string): Promise<{ name: string; data: ArrayBuffer; weight: 700 }[]> {
  try {
    const url = `https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@96,75,700&text=${encodeURIComponent(text)}`;
    const css = await (await fetch(url)).text();
    const src = css.match(/src: url\((.+?)\) format\('(?:truetype|opentype)'\)/)?.[1];
    if (!src) return [];
    const data = await (await fetch(src)).arrayBuffer();
    return [{ name: "Bricolage Grotesque", data, weight: 700 }];
  } catch {
    return [];
  }
}
