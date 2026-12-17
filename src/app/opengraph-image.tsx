import { ImageResponse } from "next/og";
import { MARK_COLOURS, markDataUri } from "@/components/mark";
import { displayFont } from "@/lib/og-font";
import site from "@/lib/site.json";

// The link preview on X, Discord and Telegram: the mark, and the claim as the home page sets it,
// with its two outcomes in their state colours.
export const alt = `${site.name}: ${site.thesis}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const COLOUR = { text: "#f5f6f0", muted: "#c9cbc0", agreed: MARK_COLOURS.bubble, wide: "#f992d9" };

export default async function Image() {
  const claim = site.thesis.toUpperCase();
  const fonts = await displayFont(`${claim}${site.name.toUpperCase()}`);
  const words = claim.split(" ");
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: MARK_COLOURS.ground,
          color: COLOUR.text,
          fontFamily: fonts.length ? "Bricolage Grotesque" : undefined,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <img src={markDataUri()} width={64} height={64} alt="" />
          <div style={{ fontSize: 48, fontWeight: 700, letterSpacing: 1 }}>{site.name.toUpperCase()}</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", fontSize: 76, fontWeight: 700, lineHeight: 0.98, maxWidth: 1000 }}>
          {words.map((w, i) => {
            const [, core, tail] = w.match(/^(.*?)([,.]*)$/) ?? [w, w, ""];
            const colour = core === "AGREE" ? COLOUR.agreed : core === "REFUSES" ? COLOUR.wide : COLOUR.text;
            return (
              <span key={i} style={{ display: "flex", marginRight: 18 }}>
                <span style={{ color: colour }}>{core}</span>
                {tail}
              </span>
            );
          })}
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
