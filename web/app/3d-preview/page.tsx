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

const panelStyle: React.CSSProperties = {
  background: "rgba(7, 15, 23, .78)",
  border: "1px solid rgba(164, 195, 218, .22)",
  borderRadius: 9,
  backdropFilter: "blur(12px)",
  boxShadow: "0 8px 28px rgba(0,0,0,.22)",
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

  const arrived = telemetry.progress >= 100;
  const signalColor = telemetry.signal === "RED" ? "#ff7772" : telemetry.signal === "YELLOW" ? "#f5c76b" : "#75dfaa";
  const status = arrived ? "DESTINATION REACHED" : running ? "AUTONOMOUS DRIVE ACTIVE" : telemetry.progress > 0 ? "SIMULATION PAUSED" : "READY TO DRIVE";

  return (
    <main style={{ minHeight: "100vh", background: "#080e15", color: "#e8eef5", padding: "22px clamp(12px, 3vw, 38px) 36px" }}>
      <div style={{ maxWidth: 1700, margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 16 }}>
          <div>
            <div style={{ color: "#80a7c8", font: "10px monospace", letterSpacing: 1.7 }}>AUTONOMY LAB / LIVE SIMULATION</div>
            <h1 style={{ fontSize: "clamp(23px, 3vw, 34px)", margin: "7px 0 4px", letterSpacing: -1 }}>Autonomous Driving <span style={{ color: "#82bce8" }}>3D</span></h1>
            <p style={{ color: "#9aa9b9", fontSize: 12, margin: 0 }}>First-person driving environment · shared simulation engine · 45 MPH speed limit</p>
          </div>
          <Link href="/" style={{ color: "#a9c9e5", textDecoration: "none", border: "1px solid #30465b", padding: "10px 13px", borderRadius: 6, fontSize: 11, whiteSpace: "nowrap" }}>← Research dashboard</Link>
        </header>

        <section style={{ ...panelStyle, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, padding: "11px 15px", borderBottom: "1px solid #273747", background: "#101a25" }}>
            <div>
              <strong style={{ display: "block", fontSize: 12 }}>{cameraMode === "driver" ? "Driver view · first-person windshield" : "Surround view · exterior follow camera"}</strong>
              <span style={{ display: "block", color: "#8297aa", font: "9px monospace", marginTop: 4 }}>UTSA MAIN CAMPUS <span style={{ color: "#54728c" }}>→</span> {DESTINATION_LABELS[destination].toUpperCase()}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#8fc7a9", font: "9px monospace" }}><span style={{ width: 7, height: 7, borderRadius: 99, background: running ? "#53d79e" : "#7893a7", boxShadow: running ? "0 0 10px #53d79e" : "none" }} /> WEBGL {running ? "LIVE" : "READY"}</div>
          </div>

          <div style={{ height: "min(76vh, 820px)", minHeight: 470, position: "relative", background: "#9db7c7" }}>
            <RoadEnvironment3D cameraMode={cameraMode} snapshot={telemetry} destination={destination} />

            <div style={{ position: "absolute", top: 14, left: 14, right: 14, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, pointerEvents: "none" }}>
              <div style={{ ...panelStyle, padding: "11px 13px", minWidth: 170 }}>
                <div style={{ color: "#8fa7ba", font: "8px monospace", letterSpacing: 1 }}>DRIVE STATUS</div>
                <strong style={{ display: "block", marginTop: 5, color: arrived ? "#85e0b2" : running ? "#a8d8ff" : "#e8eef5", font: "600 11px monospace" }}>{status}</strong>
                <div style={{ color: "#9badbd", font: "9px monospace", marginTop: 7 }}>CONTROLLER · {controller.toUpperCase()}</div>
              </div>
              <div style={{ ...panelStyle, padding: "11px 13px", minWidth: 118, textAlign: "right" }}>
                <div style={{ color: "#8fa7ba", font: "8px monospace", letterSpacing: 1 }}>TRAFFIC SIGNAL</div>
                <strong style={{ display: "block", marginTop: 5, color: signalColor, font: "600 14px monospace" }}>● {telemetry.signal}</strong>
                <div style={{ color: "#9badbd", font: "9px monospace", marginTop: 6 }}>LANE {Math.round(telemetry.lane) + 1} / 4</div>
              </div>
            </div>

            <div style={{ position: "absolute", left: 14, right: 14, bottom: 14, display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) minmax(0,1.5fr)", gap: 9, pointerEvents: "none" }}>
              <div style={{ ...panelStyle, padding: "10px 12px" }}>
                <div style={{ color: "#8fa7ba", font: "8px monospace", letterSpacing: 1 }}>VEHICLE SPEED</div>
                <strong style={{ display: "block", marginTop: 4, font: "600 clamp(18px, 2.5vw, 27px) monospace", color: "#eff8ff" }}>{(telemetry.speed * 2.236936).toFixed(1)} <span style={{ fontSize: 10, color: "#9badbd" }}>MPH</span></strong>
                <div style={{ color: "#83c2f1", font: "8px monospace", marginTop: 2 }}>LIMIT {SPEED_LIMIT_MPH} MPH</div>
              </div>
              <div style={{ ...panelStyle, padding: "10px 12px" }}>
                <div style={{ color: "#8fa7ba", font: "8px monospace", letterSpacing: 1 }}>SIMULATION TIME</div>
                <strong style={{ display: "block", marginTop: 4, font: "600 clamp(18px, 2.5vw, 27px) monospace", color: "#eff8ff" }}>{telemetry.elapsed.toFixed(1)} <span style={{ fontSize: 10, color: "#9badbd" }}>SEC</span></strong>
                <div style={{ color: "#9badbd", font: "8px monospace", marginTop: 2 }}>CONTACTS · {telemetry.collisions}</div>
              </div>
              <div style={{ ...panelStyle, padding: "10px 12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, color: "#8fa7ba", font: "8px monospace", letterSpacing: 1 }}><span>ROUTE PROGRESS</span><span>{telemetry.progress.toFixed(1)}%</span></div>
                <div style={{ height: 6, background: "#304252", borderRadius: 99, overflow: "hidden", marginTop: 12 }}><div style={{ width: telemetry.progress + "%", height: "100%", background: "linear-gradient(90deg,#398bc7,#78d8ae)", borderRadius: 99, transition: "width .2s ease" }} /></div>
                <div style={{ color: "#b4c7d7", font: "9px monospace", marginTop: 9, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{arrived ? "ARRIVED AT " : "DESTINATION · "}{DESTINATION_LABELS[destination].toUpperCase()}</div>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, padding: 13, borderTop: "1px solid #273747", background: "#101a25" }}>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" onClick={() => setCameraMode("driver")} aria-pressed={cameraMode === "driver"} style={{ background: cameraMode === "driver" ? "#246da7" : "#172635", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "9px 12px", cursor: "pointer", fontSize: 10 }}>Driver view</button>
              <button type="button" onClick={() => setCameraMode("surround")} aria-pressed={cameraMode === "surround"} style={{ background: cameraMode === "surround" ? "#246da7" : "#172635", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "9px 12px", cursor: "pointer", fontSize: 10 }}>Surround view</button>
            </div>
            <button type="button" onClick={() => { if (arrived) resetSimulation(); setRunning((value) => !value); }} style={{ background: running ? "#29404c" : "#246da7", color: "#fff", border: "1px solid #4b8fc0", borderRadius: 5, padding: "9px 13px", cursor: "pointer", fontSize: 10 }}>{running ? "Ⅱ Pause" : arrived ? "↻ Run again" : "▶ Start driving"}</button>
            <button type="button" onClick={resetSimulation} style={{ background: "#172635", color: "#dce8f0", border: "1px solid #405366", borderRadius: 5, padding: "9px 12px", cursor: "pointer", fontSize: 10 }}>↺ Reset</button>
            <label style={{ color: "#91a0af", fontSize: 9 }}>DESTINATION <select value={destination} onChange={(event) => { setDestination(event.target.value as Destination); resetSimulation(); }} style={{ display: "block", marginTop: 4, background: "#101a25", color: "#e8eef5", border: "1px solid #405366", borderRadius: 4, padding: "6px" }}><option value="utsa-rec">UTSA Recreation Center</option><option value="utsa-downtown">UTSA Downtown Campus</option></select></label>
            <label style={{ color: "#91a0af", fontSize: 9 }}>CONTROLLER <select value={controller} onChange={(event) => { setController(event.target.value as Controller); resetSimulation(); }} style={{ display: "block", marginTop: 4, background: "#101a25", color: "#e8eef5", border: "1px solid #405366", borderRadius: 4, padding: "6px" }}><option value="baseline">Baseline</option><option value="safety">Safety</option><option value="steering">Steering</option><option value="intelligent">Intelligent</option></select></label>
            <label style={{ color: "#91a0af", fontSize: 9 }}>SCENARIO <select value={scenario} onChange={(event) => { setScenario(event.target.value as Scenario); resetSimulation(); }} style={{ display: "block", marginTop: 4, background: "#101a25", color: "#e8eef5", border: "1px solid #405366", borderRadius: 4, padding: "6px" }}><option value="clear">Clear road</option><option value="center">Center obstacle</option><option value="edge">Lane-edge obstacle</option><option value="outside">Outside-lane obstacle</option><option value="multiple">Multiple obstacles</option></select></label>
            <span style={{ color: "#8999a9", font: "9px monospace" }}>{telemetry.mode}</span>
          </div>
          <div style={{ padding: "10px 15px", borderTop: "1px solid #273747", background: "#0c1620" }}>
            <div style={{ color: "#82bce8", font: "700 9px monospace", letterSpacing: 1 }}>ACTIVE TEST · {scenario === "center" ? "CENTER-LANE BLOCKAGE" : scenario.toUpperCase() + " SCENARIO"}</div>
            <p style={{ color: "#b5c5d2", fontSize: 10, lineHeight: 1.55, margin: "5px 0 0" }}>
              {scenario === "center"
                ? "A barrier blocks the vehicle's current lane. Expected response: detect the obstruction, check the adjacent lane, merge only when the gap is safe, pass the barrier, then return to the original lane when clear."
                : scenario === "edge"
                  ? "A cone sits near the right edge of the current lane. Expected response: detect its lateral position, make a small correction within the same lane, pass with clearance, then smoothly recenter without an unnecessary full lane change."
                  : scenario === "outside"
                    ? "Obstacles are placed beyond the painted road-edge lines on the shoulders. Expected response: recognize that they are outside the drivable lanes, maintain the current lane and speed when safe, and avoid unnecessary braking or swerving."
                    : scenario === "multiple"
                      ? "Several barriers and cones alternate between the two travel lanes. Expected response: scan ahead, choose the next lane with a clear hazard buffer, make one deliberate lane change at a time, and return smoothly only when the next opening is safe."
                      : "Clear-road test: maintain a steady lane, respect the 45 MPH limit, and avoid unnecessary braking or lane changes."}
            </p>
          </div>
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 10, marginTop: 13 }}>
          {[
            ["ROAD SYSTEM", "Four-lane road, shoulders, curbs, lane markings and a center divider."],
            ["ENVIRONMENT", "Textured terrain, tree rows, streetlights, distant buildings, fog and shadows."],
            ["LIVE OBJECTS", "Traffic vehicles, road hazards and signal phases from the shared simulation."],
            ["CAMERA MODES", "First-person windshield view or exterior surround follow camera."],
          ].map(([title, description]) => (
            <div key={title} style={{ ...panelStyle, background: "#101a25", padding: 13 }}>
              <strong style={{ display: "block", fontSize: 10, marginBottom: 5, letterSpacing: .5 }}>{title}</strong>
              <span style={{ color: "#91a0af", fontSize: 10, lineHeight: 1.55 }}>{description}</span>
            </div>
          ))}
        </div>

        <div style={{ position: "fixed", left: -10, bottom: 0, width: 1, height: 1, overflow: "hidden", opacity: 0, pointerEvents: "none" }} aria-hidden="true">
          <RoadSimulation headless running={running} controller={controller} scenario={scenario} destination={destination} resetToken={resetToken} onTelemetry={(value) => { setTelemetry(value); if (value.progress >= 100) setRunning(false); }} />
        </div>
        <p style={{ color: "#687b8e", fontSize: 9, marginTop: 15, lineHeight: 1.6 }}>START: UTSA MAIN CAMPUS · DESTINATION: {DESTINATION_LABELS[destination]}. The 3D environment renders the live shared browser simulation state. The current route remains a one-mile prototype and is not yet a geographically accurate street route.</p>
      </div>
    </main>
  );
}
