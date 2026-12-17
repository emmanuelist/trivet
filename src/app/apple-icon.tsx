import { ImageResponse } from "next/og";
import { MARK_COLOURS, markDataUri } from "@/components/mark";

// The home-screen icon: the mark on its ground, with the margin iOS expects around it.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: MARK_COLOURS.ground }}>
        <img src={markDataUri()} width={132} height={132} alt="" />
      </div>
    ),
    size,
  );
}
