"use client";

import { useState } from "react";
import Link from "next/link";
import RoadEnvironment3D from "../components/RoadEnvironment3D";

export default function EnvironmentPreviewPage() {
  const [cruising, setCruising] = useState(false);
  const [cameraMode, setCameraMode] = useState<"driver" | "top">("driver");

  return (
    <main style={{ minHeight: "100vh", background: "#0b1018", color: "#e8eef5", padding: "28px clamp(16px, 4vw, 56px) 40px" }}>
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 24 }}>
          <div>
            <div style={{ color: "#80a7c8", font: "10px monospace", letterSpacing: 1.5 }}>AUTONOMY LAB / GRAPHICS ENGINE</div>
            <h1 style={{ fontSize: "clamp(25px, 4vw, 38px)", margin: "9px 0 5px", letterSpacing: -1 }}>Real-world environment prototype</h1>
            <p style={{ color: "#9aa9b9", fontSize: 13 }}>A separate 3D rendering experiment. The existing driving simulation remains unchanged.</p>
          </div>
          <Link href="/" style={{ color: "#a9c9e5", textDecoration: "none", border: "1px solid #30465b", padding: "10px 13px", borderRadius: 6, fontSize: 12, whiteSpace: "nowrap" }}>← Back to simulation</Link>
        </div>

        <section style={{ border: "1px solid #2a3a49", borderRadius: 10, overflow: "hidden", background: "#101a25" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "13px 16px", borderBottom: "1px solid #273747" }}>
            <div>
              <strong style={{ display: "block", fontSize: 12 }}>{cameraMode === "driver" ? "Driver eye-level · 3D road environment" : "Overhead · 3D road environment"}</strong>
              <span style={{ display: "block", color: "#7f91a3", font: "9px monospace", marginTop: 4 }}>3D ENVIRONMENT · REAL-TIME LIGHTING · {cameraMode === "driver" ? "DRIVER CAMERA" : "ORTHOGRAPHIC TOP VIEW"}</span>
            </div>
            <span style={{ color: "#8fc7a9", font: "9px monospace" }}>● WEBGL PREVIEW</span>
          </div>
          <div style={{ height: "min(68vh, 680px)", minHeight: 390, position: "relative", background: "#9db7c7" }}>
            <RoadEnvironment3D cruising={cruising} cameraMode={cameraMode} />
            <div style={{ position: "absolute", left: 14, bottom: 14, padding: "9px 11px", borderRadius: 6, background: "rgba(7,15,22,.72)", color: "#dce8f0", font: "10px monospace", pointerEvents: "none" }}>
              {cameraMode === "driver" ? `DRIVER CAMERA · ${cruising ? "CAMERA CRUISING" : "STATIONARY"} · DRAG TO LOOK` : "TOP-DOWN CAMERA · OVERHEAD VIEW"}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, padding: 14, borderTop: "1px solid #273747" }}>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" onClick={() => setCameraMode("driver")} aria-pressed={cameraMode === "driver"} style={{ background: cameraMode === "driver" ? "#246da7" : "#172635", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "10px 14px", cursor: "pointer", fontSize: 11 }}>Driver view</button>
              <button type="button" onClick={() => { setCameraMode("top"); setCruising(false); }} aria-pressed={cameraMode === "top"} style={{ background: cameraMode === "top" ? "#246da7" : "#172635", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "10px 14px", cursor: "pointer", fontSize: 11 }}>Top-down view</button>
            </div>
            {cameraMode === "driver" && <button type="button" onClick={() => setCruising((value) => !value)} style={{ background: cruising ? "#24394b" : "#246da7", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "10px 14px", cursor: "pointer", fontSize: 11 }}>{cruising ? "Ⅱ Pause camera cruise" : "▶ Start camera cruise"}</button>}
            <span style={{ color: "#8999a9", fontSize: 11 }}>{cameraMode === "driver" ? "Camera-only preview · not connected to vehicle physics yet" : "Fixed overhead view · camera switching only"}</span>
          </div>
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginTop: 16 }}>
          {[
            ["Road geometry", "Four lanes, shoulders, curbs, edge lines and a double-yellow divider."],
            ["Surface materials", "Procedural asphalt grain, road wear and textured roadside terrain."],
            ["Environment", "Tree rows, street lighting, distant buildings, atmospheric fog and shadows."],
            ["Camera system", "Switch between driver eye-level and a true orthographic overhead view."],
          ].map(([title, description]) => (
            <div key={title} style={{ background: "#111c28", border: "1px solid #263747", borderRadius: 8, padding: 14 }}>
              <strong style={{ display: "block", fontSize: 12, marginBottom: 6 }}>{title}</strong>
              <span style={{ color: "#91a0af", fontSize: 11, lineHeight: 1.6 }}>{description}</span>
            </div>
          ))}
        </div>
        <p style={{ color: "#687b8e", fontSize: 10, marginTop: 18, lineHeight: 1.6 }}>Prototype milestone 1: establish a dedicated 3D environment without replacing the current Canvas renderer or changing route, traffic, steering, braking, or collision logic. Real-world 3D assets and live simulation-state synchronization are the next milestones.</p>
      </div>
    </main>
  );
}
