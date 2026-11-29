"use client";

import { useState } from "react";
import Link from "next/link";
import RoadEnvironment3D from "../components/RoadEnvironment3D";
import RoadSimulation, { DESTINATION_LABELS, SPEED_LIMIT_MPH, type Destination, type SimulationTelemetry } from "../components/RoadSimulation";

type Controller = "baseline" | "safety" | "steering" | "intelligent";
type Scenario = "clear" | "center" | "edge" | "outside" | "multiple";
const initialTelemetry: SimulationTelemetry = {
  speed: 0, progress: 0, elapsed: 0, lane: 2, signal: "GREEN", collisions: 0,
  mode: "CRUISE", distance: 0, traffic: [], hazards: [], signals: [],
};

export default function EnvironmentPreviewPage() {
  const [cameraMode, setCameraMode] = useState<"driver" | "surround">("driver");
  const [controller, setController] = useState<Controller>("intelligent");
  const [scenario, setScenario] = useState<Scenario>("center");
  const [destination, setDestination] = useState<Destination>("utsa-rec");
  const [running, setRunning] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [telemetry, setTelemetry] = useState<SimulationTelemetry>(initialTelemetry);

  function resetSimulation() {
    setRunning(false);
    setTelemetry(initialTelemetry);
    setResetToken((value) => value + 1);
  }

  return (
    <main style={{ minHeight: "100vh", background: "#0b1018", color: "#e8eef5", padding: "28px clamp(16px, 4vw, 56px) 40px" }}>
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 24 }}>
          <div>
            <div style={{ color: "#80a7c8", font: "10px monospace", letterSpacing: 1.5 }}>AUTONOMY LAB / GRAPHICS ENGINE</div>
            <h1 style={{ fontSize: "clamp(25px, 4vw, 38px)", margin: "9px 0 5px", letterSpacing: -1 }}>Real-world environment prototype</h1>
            <p style={{ color: "#9aa9b9", fontSize: 13 }}>A shared 3D driving simulation with a first-person windshield camera and an outside surround camera.</p>
          </div>
          <Link href="/" style={{ color: "#a9c9e5", textDecoration: "none", border: "1px solid #30465b", padding: "10px 13px", borderRadius: 6, fontSize: 12, whiteSpace: "nowrap" }}>← Back to simulation</Link>
        </div>

        <section style={{ border: "1px solid #2a3a49", borderRadius: 10, overflow: "hidden", background: "#101a25" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "13px 16px", borderBottom: "1px solid #273747" }}>
            <div>
              <strong style={{ display: "block", fontSize: 12 }}>{cameraMode === "driver" ? "First-person driver · windshield view" : "Surround view · outside vehicle camera"}</strong>
              <span style={{ display: "block", color: "#7f91a3", font: "9px monospace", marginTop: 4 }}>3D ENVIRONMENT · REAL-TIME LIGHTING · {cameraMode === "driver" ? "FIRST-PERSON DRIVER CAMERA" : "SURROUND FOLLOW CAMERA"}</span>
            </div>
            <span style={{ color: "#8fc7a9", font: "9px monospace" }}>● WEBGL PREVIEW</span>
          </div>
          <div style={{ height: "min(68vh, 680px)", minHeight: 390, position: "relative", background: "#9db7c7" }}>
            <RoadEnvironment3D cameraMode={cameraMode} snapshot={telemetry} destination={destination} />
            <div style={{ position: "absolute", left: 14, bottom: 14, padding: "9px 11px", borderRadius: 6, background: "rgba(7,15,22,.72)", color: "#dce8f0", font: "10px monospace", pointerEvents: "none" }}>
              {cameraMode === "driver" ? "WINDSHIELD VIEW · APPROACHING TRAFFIC & OBSTACLES" : "SURROUND VIEW · OUTSIDE VEHICLE FOLLOW · DRAG TO LOOK"}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, padding: 14, borderTop: "1px solid #273747" }}>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" onClick={() => setCameraMode("driver")} aria-pressed={cameraMode === "driver"} style={{ background: cameraMode === "driver" ? "#246da7" : "#172635", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "10px 14px", cursor: "pointer", fontSize: 11 }}>Driver view</button>
              <button type="button" onClick={() => setCameraMode("surround")} aria-pressed={cameraMode === "surround"} style={{ background: cameraMode === "surround" ? "#246da7" : "#172635", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "10px 14px", cursor: "pointer", fontSize: 11 }}>Surround view</button>
            </div>
            <button type="button" onClick={() => { if (telemetry.progress >= 100) resetSimulation(); setRunning((value) => !value); }} style={{ background: running ? "#29404c" : "#246da7", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "10px 14px", cursor: "pointer", fontSize: 11 }}>{running ? "Ⅱ Pause driving" : telemetry.progress >= 100 ? "↻ Run again" : "▶ Start driving"}</button>
            <button type="button" onClick={resetSimulation} style={{ background: "#172635", color: "#dce8f0", border: "1px solid #405366", borderRadius: 5, padding: "10px 14px", cursor: "pointer", fontSize: 11 }}>↺ Reset</button>
            <label style={{ color: "#91a0af", fontSize: 10 }}>DESTINATION <select value={destination} onChange={(event) => { setDestination(event.target.value as Destination); resetSimulation(); }} style={{ display: "block", marginTop: 5, background: "#101a25", color: "#e8eef5", border: "1px solid #405366", borderRadius: 4, padding: "7px" }}><option value="utsa-rec">UTSA Recreation Center</option><option value="utsa-downtown">UTSA Downtown Campus</option></select></label>
            <label style={{ color: "#91a0af", fontSize: 10 }}>CONTROLLER <select value={controller} onChange={(event) => { setController(event.target.value as Controller); resetSimulation(); }} style={{ display: "block", marginTop: 5, background: "#101a25", color: "#e8eef5", border: "1px solid #405366", borderRadius: 4, padding: "7px" }}><option value="baseline">Baseline</option><option value="safety">Safety</option><option value="steering">Steering</option><option value="intelligent">Intelligent</option></select></label>
            <label style={{ color: "#91a0af", fontSize: 10 }}>SCENARIO <select value={scenario} onChange={(event) => { setScenario(event.target.value as Scenario); resetSimulation(); }} style={{ display: "block", marginTop: 5, background: "#101a25", color: "#e8eef5", border: "1px solid #405366", borderRadius: 4, padding: "7px" }}><option value="clear">Clear road</option><option value="center">Center obstacle</option><option value="edge">Lane-edge obstacle</option><option value="outside">Outside-lane obstacle</option><option value="multiple">Multiple obstacles</option></select></label>
            <span style={{ color: "#8999a9", fontSize: 11 }}>{telemetry.progress.toFixed(1)}% · {(telemetry.speed * 2.236936).toFixed(1)} mph · LIMIT {SPEED_LIMIT_MPH} MPH · {telemetry.mode}</span>
          </div>
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginTop: 16 }}>
          {[
            ["Road geometry", "Four lanes, shoulders, curbs, edge lines and a double-yellow divider."],
            ["Surface materials", "Procedural asphalt grain, road wear and textured roadside terrain."],
            ["Environment", "Tree rows, street lighting, distant buildings, atmospheric fog and shadows."],
            ["Camera system", "Switch between a first-person windshield view and the outside surround follow camera."],
            ["Shared simulation", "Uses the existing 2D simulation engine for speed, route progress, traffic, hazards and signal timing."],
          ].map(([title, description]) => (
            <div key={title} style={{ background: "#111c28", border: "1px solid #263747", borderRadius: 8, padding: 14 }}>
              <strong style={{ display: "block", fontSize: 12, marginBottom: 6 }}>{title}</strong>
              <span style={{ color: "#91a0af", fontSize: 11, lineHeight: 1.6 }}>{description}</span>
            </div>
          ))}
        </div>
        <section style={{ marginTop: 16, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
          {[
            ["SPEED", (telemetry.speed * 2.236936).toFixed(1) + " mph"],
            ["SPEED LIMIT", SPEED_LIMIT_MPH + " mph"],
            ["ROUTE", telemetry.progress.toFixed(1) + "%"],
            ["SIM TIME", telemetry.elapsed.toFixed(1) + " s"],
            ["LANE", (Math.round(telemetry.lane) + 1) + " / 4"],
            ["SIGNAL", telemetry.signal],
            ["DECISION", telemetry.mode],
          ].map(([label, value]) => <div key={label} style={{ background: "#111c28", border: "1px solid #263747", borderRadius: 7, padding: 12 }}><div style={{ color: "#7f91a3", font: "9px monospace" }}>{label}</div><strong style={{ display: "block", marginTop: 6, fontSize: 16 }}>{value}</strong></div>)}
        </section>
        <div style={{ position: "fixed", left: -10, bottom: 0, width: 1, height: 1, overflow: "hidden", opacity: 0, pointerEvents: "none" }} aria-hidden="true">
          <RoadSimulation headless running={running} controller={controller} scenario={scenario} destination={destination} resetToken={resetToken} onTelemetry={(value) => { setTelemetry(value); if (value.progress >= 100) setRunning(false); }} />
        </div>
        <p style={{ color: "#687b8e", fontSize: 10, marginTop: 18, lineHeight: 1.6 }}>START: UTSA MAIN CAMPUS · DESTINATION: {DESTINATION_LABELS[destination]}. The 3D page uses the same browser simulation engine as the original 2D dashboard. Physics, controller decisions, route progress, traffic and hazards remain shared; the two camera modes only change how the live scene is viewed.</p>
      </div>
    </main>
  );
}
