"use client";

import { useEffect, useRef, useState } from "react";
import { clampRouteDistance, getRouteProgress, isOncomingLane, routeMetersFromLegacyDistance, ROUTE_LENGTH_METERS } from "./simulationRules";

type Controller = "baseline" | "safety" | "steering" | "intelligent";
type Scenario = "clear" | "center" | "edge" | "outside" | "multiple";
type DrivingMode = "CRUISE" | "APPROACH" | "AVOID" | "BRAKE";
export type Destination = "utsa-rec" | "utsa-downtown";
export type TrafficCar = { id: number; lane: number; laneTarget?: number; laneChangeCooldown?: number; s: number; speed: number; color: string };
export type Hazard = { s: number; lane: number; kind: "barrier" | "cone"; lateralOffset?: number };
export type Signal = { s: number; phase: "green" | "yellow" | "red" };
export type SimulationTelemetry = {
  speed: number; progress: number; elapsed: number; lane: number; signal: string;
  collisions: number; mode: DrivingMode | "—"; distance: number;
  traffic: TrafficCar[]; hazards: Hazard[]; signals: Signal[];
};
type Props = {
  destination?: Destination;
  running: boolean;
  controller: Controller;
  scenario: Scenario;
  resetToken: number;
  headless?: boolean;
  onTelemetry: (value: SimulationTelemetry) => void;
};

const ROUTE_LENGTH = ROUTE_LENGTH_METERS;
const routeS = routeMetersFromLegacyDistance;
const LANE_WIDTH = 3.6;
const COLORS = ["#e1a45e", "#a8b9c9", "#d86f72", "#7f9bd6", "#a5c88d", "#b5a0d6"];
export const SPEED_LIMIT_MPH = 45;
export const DESTINATION_LABELS: Record<Destination, string> = {
  "utsa-rec": "UTSA Recreation Center",
  "utsa-downtown": "UTSA Downtown Campus",
};
const SPEED_LIMIT_MS = SPEED_LIMIT_MPH / 2.236936;

function clamp(v: number, min: number, max: number) { return Math.max(min, Math.min(max, v)); }

export default function RoadSimulation({ destination = "utsa-rec", running, controller, scenario, resetToken, headless = false, onTelemetry }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<"top" | "front">("top");
  const viewRef = useRef<"top" | "front">("top");
  viewRef.current = view;
  const stateRef = useRef({ distance: 0, speed: 0, elapsed: 0, lane: 3, laneTarget: 3, collisions: 0, signal: "GREEN", mode: "CRUISE" as DrivingMode, traffic: [] as TrafficCar[] });
  const telemetryRef = useRef(onTelemetry);
  const runningRef = useRef(running);
  telemetryRef.current = onTelemetry;
  runningRef.current = running;
  const [hud, setHud] = useState({ speed: 0, distance: 0, lane: 2, signal: "GREEN", collisions: 0, mode: "CRUISE" as DrivingMode, status: "READY AT START" });

  useEffect(() => {
    stateRef.current = { distance: 0, speed: 0, elapsed: 0, lane: 2, laneTarget: 2, collisions: 0, signal: "GREEN", mode: "CRUISE" as DrivingMode, traffic: [] };
    setHud({ speed: 0, distance: 0, lane: 2, signal: "GREEN", collisions: 0, mode: "CRUISE", status: "READY AT START" });
  }, [resetToken, controller, scenario, destination]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let last = 0;
    let lastTelemetry = 0;
    let spawnId = 0;
    let nextTrafficSpawnDistance = routeS(190);
    let midRouteTrafficAdded = false;
    let hazards: Hazard[] = [];
    let signals: Signal[] = [];
    let egoLaneChangeCooldown = 0;
    const s = stateRef.current;

    const createWorld = () => {
      hazards = [];
      if (scenario === "center") hazards.push({ s: routeS(420), lane: 2, kind: "barrier" });
      if (scenario === "edge") hazards.push({ s: routeS(390), lane: 2, kind: "cone", lateralOffset: 0.34 });
      if (scenario === "outside") hazards.push(
        { s: routeS(520), lane: 3, kind: "barrier", lateralOffset: 0.58 },
        { s: routeS(1180), lane: 0, kind: "cone", lateralOffset: -0.58 },
        { s: routeS(2080), lane: 3, kind: "barrier", lateralOffset: 0.58 },
      );
      // Multiple hazards are staggered so at least one same-direction lane
      // remains open at each obstacle, making the one-mile route traversable.
      if (scenario === "multiple") hazards.push({ s: routeS(300), lane: 3, kind: "barrier" }, { s: routeS(650), lane: 2, kind: "cone" }, { s: routeS(1000), lane: 3, kind: "barrier" }, { s: routeS(1350), lane: 2, kind: "cone" }, { s: routeS(1550), lane: 2, kind: "barrier" });
      signals = [480, 1040, 1580, 2180, 2580].map((distance, i) => ({ s: routeS(distance), phase: i % 3 === 0 ? "red" : "green" }));
      // Start with a balanced stream of traffic in every lane. Vehicles are
      // staggered longitudinally so the road feels populated without spawning
      // cars on top of one another or immediately in the ego vehicle's path.
      s.traffic = [
        { id: 1, lane: 0, laneTarget: 0, s: routeS(470), speed: 16, color: COLORS[0] },
        { id: 2, lane: 0, laneTarget: 0, s: routeS(890), speed: 18, color: COLORS[1] },
        { id: 3, lane: 0, laneTarget: 0, s: routeS(1320), speed: 15, color: COLORS[2] },
        { id: 4, lane: 0, laneTarget: 0, s: routeS(1740), speed: 19, color: COLORS[3] },
        { id: 5, lane: 1, laneTarget: 1, s: routeS(620), speed: 19, color: COLORS[4] },
        { id: 6, lane: 1, laneTarget: 1, s: routeS(1040), speed: 15, color: COLORS[5] },
        { id: 7, lane: 1, laneTarget: 1, s: routeS(1460), speed: 17, color: COLORS[0] },
        { id: 8, lane: 1, laneTarget: 1, s: routeS(1880), speed: 14, color: COLORS[1] },
        { id: 9, lane: 2, laneTarget: 2, s: routeS(430), speed: 12, color: COLORS[2] },
        { id: 10, lane: 2, laneTarget: 2, s: routeS(820), speed: 16, color: COLORS[3] },
        { id: 11, lane: 2, laneTarget: 2, s: routeS(1210), speed: 13, color: COLORS[4] },
        { id: 12, lane: 2, laneTarget: 2, s: routeS(1610), speed: 17, color: COLORS[5] },
        { id: 13, lane: 3, laneTarget: 3, s: routeS(300), speed: 12, color: COLORS[0] },
        { id: 14, lane: 3, laneTarget: 3, s: routeS(700), speed: 16, color: COLORS[1] },
        { id: 15, lane: 3, laneTarget: 3, s: routeS(1100), speed: 13, color: COLORS[2] },
        { id: 16, lane: 3, laneTarget: 3, s: routeS(1510), speed: 17, color: COLORS[3] },
      ];

      // Focused obstacle tests use a predictable traffic layout so the
      // vehicle response can be evaluated without unrelated cut-ins.
      if (scenario === "center" || scenario === "edge" || scenario === "outside" || scenario === "multiple") {
        const testTraffic = new Map<number, number>([
          [9, scenario === "center" ? 820 : scenario === "multiple" ? 500 : 900], [10, scenario === "multiple" ? 1200 : 1210], [11, scenario === "multiple" ? 1800 : 1610], [12, scenario === "multiple" ? 2400 : 2050],
          [13, scenario === "multiple" ? 850 : 900], [14, scenario === "multiple" ? 1450 : 1300], [15, scenario === "multiple" ? 2050 : 1700], [16, scenario === "multiple" ? 2650 : 2100],
        ]);
        s.traffic.forEach((car) => {
          const testDistance = testTraffic.get(car.id);
          if (testDistance !== undefined) car.s = routeS(testDistance);
        });
      }

      spawnId = 17;
      nextTrafficSpawnDistance = routeS(150);
      midRouteTrafficAdded = false;
    };
    createWorld();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    // Top-down passenger-car silhouette: tapered hood, cabin glass, mirrors,
    // four tires, headlights and tail lamps make vehicle orientation readable.
    const drawCar = (x: number, y: number, width: number, height: number, color: string, ego = false, opposite = false) => {
      ctx.save();
      ctx.translate(x, y);
      if (opposite) ctx.rotate(Math.PI);
      const w = width;
      const h = height;
      ctx.shadowColor = ego ? "#55baff" : "#00000066";
      ctx.shadowBlur = ego ? 15 : 4;
      // Tires sit outside the body.
      ctx.fillStyle = "#101820";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(side * w * 0.43 - w * 0.075, -h * 0.31, w * 0.15, h * 0.24, 2);
        ctx.roundRect(side * w * 0.43 - w * 0.075, h * 0.12, w * 0.15, h * 0.24, 2);
        ctx.fill();
      }
      // Sculpted body with a narrower hood and rounded rear.
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-w * 0.31, h * 0.43);
      ctx.quadraticCurveTo(-w * 0.43, h * 0.39, -w * 0.43, h * 0.23);
      ctx.lineTo(-w * 0.39, -h * 0.20);
      ctx.quadraticCurveTo(-w * 0.37, -h * 0.38, -w * 0.23, -h * 0.46);
      ctx.quadraticCurveTo(0, -h * 0.52, w * 0.23, -h * 0.46);
      ctx.quadraticCurveTo(w * 0.37, -h * 0.38, w * 0.39, -h * 0.20);
      ctx.lineTo(w * 0.43, h * 0.23);
      ctx.quadraticCurveTo(w * 0.43, h * 0.39, w * 0.31, h * 0.43);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = ego ? "#a9ddff" : "#ffffff55";
      ctx.lineWidth = 1;
      ctx.stroke();
      // Windshield and rear window, separated by the roof.
      ctx.fillStyle = "#182d3d";
      ctx.beginPath();
      ctx.moveTo(-w * 0.29, -h * 0.24);
      ctx.quadraticCurveTo(0, -h * 0.34, w * 0.29, -h * 0.24);
      ctx.lineTo(w * 0.25, -h * 0.04);
      ctx.lineTo(-w * 0.25, -h * 0.04);
      ctx.closePath();
      ctx.fill();
      // A soft glass reflection gives the windshield a finished, dimensional look.
      ctx.strokeStyle = "rgba(180, 220, 245, 0.42)";
      ctx.lineWidth = Math.max(0.7, w * 0.025);
      ctx.beginPath(); ctx.moveTo(-w * 0.19, -h * 0.25); ctx.lineTo(-w * 0.04, -h * 0.08); ctx.stroke();
      ctx.fillStyle = "#263f50";
      ctx.beginPath();
      ctx.moveTo(-w * 0.25, h * 0.12);
      ctx.lineTo(w * 0.25, h * 0.12);
      ctx.lineTo(w * 0.29, h * 0.31);
      ctx.quadraticCurveTo(0, h * 0.38, -w * 0.29, h * 0.31);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#3c5668";
      ctx.fillRect(-w * 0.23, -h * 0.015, w * 0.46, h * 0.12);
      // Thin paint highlight follows the hood curve, like a reflected sky strip.
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
      ctx.lineWidth = Math.max(0.8, w * 0.03);
      ctx.beginPath();
      ctx.moveTo(-w * 0.22, -h * 0.39);
      ctx.quadraticCurveTo(0, -h * 0.45, w * 0.22, -h * 0.39);
      ctx.stroke();
      // Side mirrors and front/rear lighting.
      ctx.fillStyle = color;
      ctx.fillRect(-w * 0.49, -h * 0.22, w * 0.12, h * 0.09);
      ctx.fillRect(w * 0.37, -h * 0.22, w * 0.12, h * 0.09);
      ctx.fillStyle = "#fff0b5";
      ctx.fillRect(-w * 0.29, -h * 0.46, w * 0.17, h * 0.035);
      ctx.fillRect(w * 0.12, -h * 0.46, w * 0.17, h * 0.035);
      ctx.fillStyle = "#ff625f";
      ctx.fillRect(-w * 0.31, h * 0.39, w * 0.19, h * 0.045);
      ctx.fillRect(w * 0.12, h * 0.39, w * 0.19, h * 0.045);
      ctx.restore();
    };

    const drawFrontView = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const current = stateRef.current;
      const cx = width * 0.5;
      const horizon = height * 0.22;
      const bottom = height * 0.91;
      // The camera follows the ego lane, not the center of the entire road.
      // This places the driver in the right-hand carriageway and keeps the
      // opposing lanes visible to the left of the double-yellow center line.
      const nearLaneWidth = Math.min(width * 0.205, 238);
      const farLaneWidth = Math.max(nearLaneWidth * 0.20, 22);
      const lookAhead = 360;
      const roadPhase = current.distance % 32;
      const depthFor = (relative: number) => Math.exp(-Math.max(0, relative) / 145);
      const laneWidthAt = (depth: number) => farLaneWidth + (nearLaneWidth - farLaneWidth) * depth;
      const yAt = (depth: number) => horizon + (bottom - horizon) * depth;
      const xAtBoundary = (boundary: number, depth: number) =>
        cx + (boundary - (current.lane + 0.5)) * laneWidthAt(depth);
      const project = (lane: number, relative: number) => {
        const depth = depthFor(relative);
        const laneWidth = laneWidthAt(depth);
        return {
          x: cx + (lane - current.lane) * laneWidth,
          y: yAt(depth),
          depth,
          scale: 0.20 + depth * 1.38,
          laneWidth,
        };
      };
      const polygon = (points: number[][], fill: string | CanvasGradient) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.fill();
      };
      const rounded = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
      };
      ctx.clearRect(0, 0, width, height);

      // Natural daylight, a low horizon and roadside landscape.
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, "#7898aa");
      sky.addColorStop(0.42, "#c4d2d0");
      sky.addColorStop(0.72, "#82937f");
      sky.addColorStop(1, "#263a31");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);
      const sunGlow = ctx.createRadialGradient(width * 0.73, horizon * 0.55, 2, width * 0.73, horizon * 0.55, width * 0.35);
      sunGlow.addColorStop(0, "rgba(255,239,199,.42)");
      sunGlow.addColorStop(1, "rgba(255,239,199,0)");
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, width, height);
      polygon([
        [0, horizon + 15], [width * .12, horizon - 10], [width * .25, horizon + 12],
        [width * .39, horizon - 17], [width * .56, horizon + 8], [width * .72, horizon - 13],
        [width * .86, horizon + 11], [width, horizon - 5], [width, height], [0, height],
      ], "#667e6b");
      polygon([
        [0, horizon + 31], [width * .18, horizon + 7], [width * .34, horizon + 27],
        [width * .52, horizon + 5], [width * .72, horizon + 26], [width * .88, horizon + 8],
        [width, horizon + 27], [width, height], [0, height],
      ], "#405b48");

      // Perspective road geometry is deliberately asymmetric around the
      // driver's lane: two oncoming lanes to the left, two travel lanes right.
      const roadLeftTop = xAtBoundary(0, 0);
      const roadRightTop = xAtBoundary(4, 0);
      const roadLeftBottom = xAtBoundary(0, 1);
      const roadRightBottom = xAtBoundary(4, 1);
      polygon([
        [roadLeftTop - 8, horizon], [roadRightTop + 8, horizon],
        [roadRightBottom + 42, bottom], [roadLeftBottom - 42, bottom],
      ], "#b7b5a2");
      const asphalt = ctx.createLinearGradient(0, horizon, 0, bottom);
      asphalt.addColorStop(0, "#626c70");
      asphalt.addColorStop(.45, "#424c52");
      asphalt.addColorStop(1, "#252e35");
      polygon([
        [roadLeftTop, horizon], [roadRightTop, horizon],
        [roadRightBottom, bottom], [roadLeftBottom, bottom],
      ], asphalt);

      // Road edge lines follow the camera's changing lane position.
      ctx.strokeStyle = "#e7e5d8";
      ctx.lineWidth = 2.5;
      for (const boundary of [0, 4]) {
        ctx.beginPath();
        ctx.moveTo(xAtBoundary(boundary, 0), horizon);
        ctx.lineTo(xAtBoundary(boundary, 1), bottom);
        ctx.stroke();
      }

      // Dashed white lane separators and a double-yellow no-passing divider.
      for (const boundary of [1, 3]) {
        for (let mark = 0; mark < 15; mark++) {
          const relative = ((mark * 27 - roadPhase + 2700) % 2700);
          if (relative > lookAhead) continue;
          const depth = depthFor(relative);
          const y = yAt(depth);
          const x = xAtBoundary(boundary, depth);
          const nextDepth = depthFor(Math.max(0, relative - 13));
          const nextY = yAt(nextDepth);
          ctx.strokeStyle = "rgba(246,248,244,.84)";
          ctx.lineWidth = 1.1 + depth * 3.2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(xAtBoundary(boundary, nextDepth), nextY);
          ctx.stroke();
        }
      }
      for (const offset of [-3, 3]) {
        ctx.strokeStyle = "#f2cf62";
        ctx.lineWidth = 1.6 + depthFor(0) * 1.1;
        ctx.beginPath();
        ctx.moveTo(xAtBoundary(2, 0) + offset * .2, horizon);
        ctx.lineTo(xAtBoundary(2, 1) + offset, bottom);
        ctx.stroke();
      }

      // Shoulder texture and roadside objects move toward the driver as the
      // simulation advances; the scenery stays outside the travel lanes.
      for (let i = 0; i < 12; i++) {
        const relative = ((i * 36 - roadPhase + 432) % 432);
        const depth = depthFor(relative);
        const y = yAt(depth);
        const scale = .18 + depth * .95;
        const leftX = xAtBoundary(0, depth) - 25 * scale;
        const rightX = xAtBoundary(4, depth) + 25 * scale;
        for (const [x, side] of [[leftX, -1], [rightX, 1]] as [number, number][]) {
          ctx.fillStyle = "#4a4939";
          ctx.fillRect(x - 2 * scale, y - 13 * scale, 4 * scale, 14 * scale);
          ctx.fillStyle = i % 2 ? "#315842" : "#3c6749";
          ctx.beginPath();
          ctx.arc(x, y - 19 * scale, 11 * scale, 0, Math.PI * 2);
          ctx.arc(x - side * 6 * scale, y - 14 * scale, 8 * scale, 0, Math.PI * 2);
          ctx.arc(x + side * 6 * scale, y - 14 * scale, 8 * scale, 0, Math.PI * 2);
          ctx.fill();
          if (i % 3 === 0) {
            ctx.strokeStyle = "#35434a";
            ctx.lineWidth = 1.5 * scale;
            ctx.beginPath();
            ctx.moveTo(x + side * 13 * scale, y);
            ctx.lineTo(x + side * 13 * scale, y - 37 * scale);
            ctx.lineTo(x + side * 22 * scale, y - 40 * scale);
            ctx.stroke();
            ctx.fillStyle = "#fff0bc";
            ctx.beginPath();
            ctx.arc(x + side * 22 * scale, y - 40 * scale, 2.2 * scale, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Vehicles are drawn as front-facing when approaching in opposing
      // lanes, and rear-facing when travelling away in our carriageway.
      const drawTrafficCar = (lane: number, relative: number, color: string) => {
        const p = project(lane, relative);
        const oncoming = lane < 2;
        const w = (oncoming ? 31 : 33) * p.scale;
        const h = (oncoming ? 45 : 48) * p.scale;
        const x = p.x;
        const y = p.y;
        ctx.fillStyle = "rgba(0,0,0,.38)";
        ctx.beginPath();
        ctx.ellipse(x, y + h * .28, w * .72, h * .25, 0, 0, Math.PI * 2);
        ctx.fill();

        // Wheels and sculpted body.
        rounded(x - w * .57, y - h * .48, w * 1.14, h * .96, 5 * p.scale, "#11191f");
        rounded(x - w * .48, y - h * .46, w * .96, h * .88, 5 * p.scale, color);
        if (oncoming) {
          // Windshield, grille and headlights face the ego vehicle.
          rounded(x - w * .34, y - h * .36, w * .68, h * .25, 3 * p.scale, "#183141");
          rounded(x - w * .25, y - h * .02, w * .50, h * .13, 2 * p.scale, "#202a30");
          ctx.strokeStyle = "rgba(205,222,230,.55)";
          ctx.lineWidth = Math.max(.6, p.scale);
          ctx.beginPath();
          ctx.moveTo(x - w * .28, y - h * .08);
          ctx.lineTo(x + w * .28, y - h * .08);
          ctx.stroke();
          ctx.fillStyle = "#fff2c2";
          ctx.shadowColor = "#fff0b5";
          ctx.shadowBlur = 8 * p.scale;
          rounded(x - w * .39, y - h * .45, w * .22, Math.max(1.5, 3 * p.scale), 2 * p.scale, "#fff2c2");
          rounded(x + w * .17, y - h * .45, w * .22, Math.max(1.5, 3 * p.scale), 2 * p.scale, "#fff2c2");
          ctx.shadowBlur = 0;
        } else {
          // Rear glass and two red tail lamps make same-direction traffic
          // unmistakably drive away from the camera.
          rounded(x - w * .34, y - h * .23, w * .68, h * .25, 3 * p.scale, "#183141");
          rounded(x - w * .30, y + h * .09, w * .60, h * .14, 2 * p.scale, "#344a58");
          ctx.fillStyle = "#ff625f";
          ctx.shadowColor = "#ff3434";
          ctx.shadowBlur = 7 * p.scale;
          rounded(x - w * .41, y + h * .34, w * .23, Math.max(1.8, 3.5 * p.scale), 2 * p.scale, "#ff625f");
          rounded(x + w * .18, y + h * .34, w * .23, Math.max(1.8, 3.5 * p.scale), 2 * p.scale, "#ff625f");
          ctx.shadowBlur = 0;
        }
        // Side mirrors and a subtle roof highlight.
        rounded(x - w * .55, y - h * .20, w * .10, h * .11, 2 * p.scale, color);
        rounded(x + w * .45, y - h * .20, w * .10, h * .11, 2 * p.scale, color);
        ctx.strokeStyle = "rgba(255,255,255,.28)";
        ctx.lineWidth = Math.max(.5, p.scale);
        ctx.beginPath();
        ctx.moveTo(x - w * .25, y - h * .42);
        ctx.lineTo(x + w * .25, y - h * .42);
        ctx.stroke();
      };

      // Render distant cars first so nearer vehicles naturally cover them.
      const visibleCars = current.traffic
        .map(car => ({ car, relative: car.s - current.distance }))
        .filter(item => item.relative > 1 && item.relative < lookAhead)
        .sort((a, b) => b.relative - a.relative);
      for (const item of visibleCars) {
        drawTrafficCar(item.car.lane, item.relative, item.car.color);
      }

      // Road hazards are projected into their actual lane and grow as the
      // ego vehicle approaches. The nearest objects receive clear distance tags.
      const visibleHazards = hazards
        .map(hazard => ({ hazard, relative: hazard.s - current.distance }))
        .filter(item => item.relative > 0 && item.relative < lookAhead)
        .sort((a, b) => b.relative - a.relative);
      for (const item of visibleHazards) {
        const { hazard, relative } = item;
        const p = project(hazard.lane + (hazard.lateralOffset ?? 0), relative);
        const scale = p.scale;
        const w = (hazard.kind === "barrier" ? 43 : 24) * scale;
        const h = (hazard.kind === "barrier" ? 25 : 34) * scale;
        ctx.fillStyle = "rgba(0,0,0,.38)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + h * .38, w * .72, h * .22, 0, 0, Math.PI * 2);
        ctx.fill();
        if (hazard.kind === "barrier") {
          rounded(p.x - w / 2, p.y - h / 2, w, h, 2 * scale, "#f0eee5");
          ctx.save();
          ctx.beginPath();
          ctx.rect(p.x - w / 2, p.y - h / 2, w, h);
          ctx.clip();
          ctx.strokeStyle = "#df614b";
          ctx.lineWidth = 7 * scale;
          for (let stripe = -2; stripe <= 2; stripe++) {
            ctx.beginPath();
            ctx.moveTo(p.x + stripe * w * .34 - h, p.y + h / 2);
            ctx.lineTo(p.x + stripe * w * .34 + h, p.y - h / 2);
            ctx.stroke();
          }
          ctx.restore();
        } else {
          polygon([
            [p.x, p.y - h * .56], [p.x - w * .48, p.y + h * .46],
            [p.x + w * .48, p.y + h * .46],
          ], "#f17b32");
          ctx.fillStyle = "#fff2d4";
          ctx.fillRect(p.x - w * .27, p.y + h * .02, w * .54, Math.max(1.5, 3 * scale));
          ctx.fillStyle = "#d85f27";
          ctx.fillRect(p.x - w * .52, p.y + h * .43, w * 1.04, h * .12);
        }
        if (relative < 170) {
          const labelY = p.y - h * .72;
          rounded(p.x - 38 * scale, labelY - 12 * scale, 76 * scale, 16 * scale, 4 * scale, "rgba(8,18,26,.88)");
          ctx.fillStyle = "#ffe4aa";
          ctx.textAlign = "center";
          ctx.font = "600 " + Math.max(8, 9 * scale) + "px monospace";
          ctx.fillText(Math.round(relative) + "m  HAZARD", p.x, labelY);
        }
      }

      // Signal heads are attached to the next actual signal on our side.
      const nextSignal = signals
        .filter(signal => signal.s > current.distance)
        .sort((a, b) => a.s - b.s)[0];
      if (nextSignal && nextSignal.s - current.distance < 300) {
        const relative = nextSignal.s - current.distance;
        const p = project(current.lane, relative);
        const span = laneWidthAt(p.depth) * 1.9;
        const gantryY = p.y - 30 * p.scale;
        ctx.strokeStyle = "#293943";
        ctx.lineWidth = 4 * p.scale;
        ctx.beginPath();
        ctx.moveTo(cx - span, gantryY);
        ctx.lineTo(cx + span, gantryY);
        ctx.stroke();
        const phase = (current.elapsed + nextSignal.s * .013) % 24;
        const active = phase < 10 ? 2 : phase < 14 ? 1 : 0;
        for (const lane of [2, 3]) {
          const q = project(lane, relative);
          const r = 5.2 * q.scale;
          rounded(q.x - r * 1.25, gantryY - r * 1.25, r * 2.5, r * 5.2, r, "#111d25");
          ["#e65750", "#e9b94e", "#4ec58a"].forEach((color, index) => {
            ctx.fillStyle = index === active ? color : "#45515a";
            ctx.beginPath();
            ctx.arc(q.x, gantryY + r * (index - .55) * 1.8, r * .55, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }

      // Hood and dashboard frame anchor the camera at driver eye level.
      const hood = ctx.createLinearGradient(0, height * .84, 0, height);
      hood.addColorStop(0, "#26323a");
      hood.addColorStop(.28, "#121c24");
      hood.addColorStop(1, "#080e14");
      polygon([
        [0, height], [0, height * .94], [width * .22, height * .90],
        [width * .50, height * .885], [width * .78, height * .90],
        [width, height * .94], [width, height],
      ], hood);
      ctx.strokeStyle = "rgba(180,205,220,.18)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(width * .20, height * .94);
      ctx.quadraticCurveTo(cx, height * .885, width * .80, height * .94);
      ctx.stroke();
      rounded(width * .39, height * .965, width * .22, height * .018, 5, "#344754");

      // Sensor overlay lists the closest tracked objects in front of the car.
      const tracked = [
        ...visibleHazards.map(item => ({
          distance: item.relative,
          label: item.hazard.kind === "barrier" ? "ROAD BARRIER" : "TRAFFIC CONE",
          lane: item.hazard.lane,
          kind: "HAZARD",
        })),
        ...visibleCars.map(item => ({
          distance: item.relative,
          label: item.car.lane < 2 ? "ONCOMING VEHICLE" :
            Math.round(item.car.lane) === Math.round(current.lane) ? "LEAD VEHICLE" : "ADJACENT VEHICLE",
          lane: item.car.lane,
          kind: "VEHICLE",
        })),
        ...(nextSignal ? [{
          distance: nextSignal.s - current.distance,
          label: "TRAFFIC SIGNAL",
          lane: current.lane,
          kind: "SIGNAL",
        }] : []),
      ].filter(item => item.distance > 0 && item.distance < lookAhead)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 3);

      rounded(14, 54, 194, 104, 9, "rgba(7,17,25,.78)");
      ctx.textAlign = "left";
      ctx.fillStyle = "#8dd5ff";
      ctx.font = "700 10px monospace";
      ctx.fillText("OBJECT TRACKING", 26, 72);
      ctx.fillStyle = "#c7d8e2";
      ctx.font = "9px monospace";
      ctx.fillText("LIVE · FORWARD SENSOR", 26, 86);
      tracked.forEach((item, index) => {
        const y = 105 + index * 16;
        ctx.fillStyle = item.kind === "HAZARD" ? "#ffbd72" : item.kind === "SIGNAL" ? "#f1d36d" : "#a8e0ff";
        ctx.fillText(item.label, 26, y);
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(Math.round(item.distance) + " m", 194, y);
        ctx.textAlign = "left";
      });
      if (tracked.length === 0) {
        ctx.fillStyle = "#a9bac5";
        ctx.fillText("ROAD CLEAR", 26, 112);
      }

      // Direction labels make the opposing and same-direction carriageways clear.
      ctx.font = "600 9px monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,239,193,.92)";
      ctx.fillText("ONCOMING TRAFFIC", Math.max(12, xAtBoundary(2, .35) - 145), horizon + 28);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(180,225,255,.92)";
      ctx.fillText("OUR DIRECTION", Math.min(width - 12, xAtBoundary(2, .35) + 145), horizon + 28);

      // Small camera readouts stay clear of the road and the tracked objects.
      ctx.textAlign = "right";
      ctx.fillStyle = "#f4f7f8";
      ctx.font = "600 10px monospace";
      ctx.fillText("DRIVER VIEW  ·  " + Math.round(lookAhead) + " M RANGE", width - 16, 24);
      ctx.fillStyle = "#ffe2a1";
      ctx.fillText("SPEED LIMIT " + SPEED_LIMIT_MPH + " MPH", width - 16, 40);

      // Destination marker appears ahead during the final approach.
      const remainingToArrival = ROUTE_LENGTH - current.distance;
      if (remainingToArrival >= 0 && remainingToArrival < lookAhead) {
        const marker = project(3, remainingToArrival);
        const markerScale = Math.max(0.45, marker.scale);
        const markerWidth = 154 * markerScale;
        const markerHeight = 48 * markerScale;
        const markerX = xAtBoundary(4, marker.depth) + 30 * markerScale;
        const markerY = marker.y - 66 * markerScale;
        ctx.fillStyle = "#173d35";
        ctx.fillRect(markerX - markerWidth / 2, markerY - markerHeight / 2, markerWidth, markerHeight);
        ctx.strokeStyle = "#e4d9a4";
        ctx.lineWidth = Math.max(1, 2 * markerScale);
        ctx.strokeRect(markerX - markerWidth / 2, markerY - markerHeight / 2, markerWidth, markerHeight);
        ctx.textAlign = "center";
        ctx.fillStyle = "#f3d77d";
        ctx.font = "bold " + Math.max(7, 9 * markerScale) + "px sans-serif";
        ctx.fillText("ARRIVED AT", markerX, markerY - 3 * markerScale);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold " + Math.max(7, 10 * markerScale) + "px sans-serif";
        ctx.fillText(destination === "utsa-rec" ? "UTSA REC CENTER" : "UTSA DOWNTOWN", markerX, markerY + 12 * markerScale);
      }

      // A restrained windshield vignette preserves contrast without shrinking
      // the road or making the scene feel like a distant spectator camera.
      const vignette = ctx.createRadialGradient(cx, height * .48, height * .12, cx, height * .48, width * .78);
      vignette.addColorStop(0, "rgba(2,8,14,0)");
      vignette.addColorStop(1, "rgba(2,8,14,.28)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);

      if (current.distance >= ROUTE_LENGTH) {
        rounded(width * .22, height * .39, width * .56, 76, 10, "rgba(7,24,30,.92)");
        ctx.textAlign = "center";
        ctx.fillStyle = "#f1d77c";
        ctx.font = "bold 12px monospace";
        ctx.fillText("DESTINATION REACHED", cx, height * .39 + 25);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 17px sans-serif";
        ctx.fillText("ARRIVED AT " + (destination === "utsa-rec" ? "UTSA RECREATION CENTER" : "UTSA DOWNTOWN CAMPUS"), cx, height * .39 + 52);
      }
      if (!runningRef.current && current.distance < ROUTE_LENGTH) {
        rounded(width * .34, height * .45, width * .32, 38, 8, "rgba(7,18,29,.82)");
        ctx.fillStyle = "#e3edf4";
        ctx.textAlign = "center";
        ctx.font = "600 11px sans-serif";
        ctx.fillText(current.distance === 0 ? "PRESS PLAY TO START" : "PREVIEW PAUSED", cx, height * .45 + 24);
      }
    };

    const draw = () => {
      if (viewRef.current === "front") { drawFrontView(); return; }
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const d = Math.min(width, 960);
      const roadWidth = Math.min(width * 0.76, d * 0.72);
      const left = (width - roadWidth) / 2;
      const pxPerMeter = Math.min(roadWidth / (LANE_WIDTH * 4), 20);
      const egoY = height * 0.76;
      const lanePx = roadWidth / 4;
      const current = stateRef.current;

      ctx.clearRect(0, 0, width, height);

      // Layered roadside environment: a soft horizon glow, varied grass,
      // and world-anchored trees give the road a stronger sense of scale.
      const grass = ctx.createLinearGradient(0, 0, 0, height);
      grass.addColorStop(0, "#263c35");
      grass.addColorStop(0.48, "#172c25");
      grass.addColorStop(1, "#0b1715");
      ctx.fillStyle = grass;
      ctx.fillRect(0, 0, width, height);
      const horizonGlow = ctx.createRadialGradient(width * 0.5, height * 0.12, 8, width * 0.5, height * 0.12, width * 0.72);
      horizonGlow.addColorStop(0, "rgba(177, 195, 173, 0.13)");
      horizonGlow.addColorStop(1, "rgba(177, 195, 173, 0)");
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, width, height);

      // Distant rolling terrain breaks up the flat horizon. The silhouettes
      // stay fixed to the environment while the road and nearby objects move.
      ctx.fillStyle = "#20372e";
      ctx.beginPath();
      ctx.moveTo(0, height * 0.31);
      ctx.bezierCurveTo(width * 0.16, height * 0.20, width * 0.29, height * 0.34, width * 0.43, height * 0.25);
      ctx.bezierCurveTo(width * 0.61, height * 0.15, width * 0.75, height * 0.32, width, height * 0.22);
      ctx.lineTo(width, height * 0.52); ctx.lineTo(0, height * 0.52); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(91, 119, 88, 0.13)";
      ctx.beginPath();
      ctx.moveTo(0, height * 0.39);
      ctx.bezierCurveTo(width * 0.21, height * 0.30, width * 0.37, height * 0.43, width * 0.58, height * 0.31);
      ctx.bezierCurveTo(width * 0.77, height * 0.25, width * 0.88, height * 0.40, width, height * 0.34);
      ctx.lineTo(width, height * 0.58); ctx.lineTo(0, height * 0.58); ctx.closePath(); ctx.fill();

      // Small grass flecks create surface detail without image assets. Their
      // spacing is deterministic and scrolls gently with route progress.
      ctx.strokeStyle = "rgba(151, 177, 132, 0.10)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 150; i++) {
        const x = (i * 97 + (i % 7) * 31) % Math.max(1, width);
        const y = ((i * 61 + current.distance * 0.42) % (height + 10)) - 5;
        if (x > left - 24 && x < left + roadWidth + 24) continue;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 2 + (i % 3), y - 3); ctx.stroke();
      }

      // Roadside trees are positioned from route distance, so they scroll
      // naturally with the world rather than looking like a static pattern.
      for (let i = -2; i < 22; i++) {
        const worldMark = i * 118;
        const y = egoY - (worldMark - (current.distance % 118)) * pxPerMeter;
        if (y < -45 || y > height + 45) continue;
        const scale = clamp(0.42 + (height - y) / height * 0.72, 0.35, 1.15);
        for (const side of [-1, 1]) {
          const x = side < 0 ? left - 34 - (i % 3) * 17 : left + roadWidth + 34 + (i % 3) * 17;
          // Ground shadow and a short trunk anchor the canopy to the roadside.
          ctx.fillStyle = "rgba(5, 13, 12, 0.24)";
          ctx.beginPath(); ctx.ellipse(x + 4 * scale, y + 8 * scale, 16 * scale, 5 * scale, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#493d2d";
          ctx.fillRect(x - 2.2 * scale, y - 1 * scale, 4.4 * scale, 13 * scale);
          // Overlapping canopy lobes make the trees read as foliage, not dots.
          const canopy = i % 3 === 0 ? "#2b4938" : i % 3 === 1 ? "#345440" : "#294236";
          ctx.fillStyle = canopy;
          ctx.beginPath();
          ctx.arc(x - 5 * scale, y - 2 * scale, 9 * scale, 0, Math.PI * 2);
          ctx.arc(x + 5 * scale, y - 2 * scale, 9.5 * scale, 0, Math.PI * 2);
          ctx.arc(x, y - 8 * scale, 11 * scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(133, 164, 113, 0.20)";
          ctx.beginPath();
          ctx.arc(x - 4 * scale, y - 9 * scale, 5.5 * scale, 0, Math.PI * 2);
          ctx.arc(x + 4 * scale, y - 4 * scale, 4.5 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Shoulder, rumble strip, and asphalt use separate tones for physical
      // layering. A subtle center-light gradient avoids the flat gray slab.
      const shoulder = ctx.createLinearGradient(left - 16, 0, left + roadWidth + 16, 0);
      shoulder.addColorStop(0, "#68716e");
      shoulder.addColorStop(0.035, "#343b40");
      shoulder.addColorStop(0.5, "#424951");
      shoulder.addColorStop(0.965, "#343b40");
      shoulder.addColorStop(1, "#68716e");
      ctx.fillStyle = shoulder;
      ctx.fillRect(left - 16, 0, roadWidth + 32, height);
      const asphalt = ctx.createLinearGradient(left, 0, left + roadWidth, 0);
      asphalt.addColorStop(0, "#252d34");
      asphalt.addColorStop(0.18, "#343c44");
      asphalt.addColorStop(0.52, "#3b444c");
      asphalt.addColorStop(0.82, "#343c44");
      asphalt.addColorStop(1, "#252d34");
      ctx.fillStyle = asphalt;
      ctx.fillRect(left + 5, 0, roadWidth - 10, height);

      // Fine asphalt grain and faint longitudinal wear lines (deterministic,
      // low-contrast, and attached to the moving road surface).
      ctx.fillStyle = "rgba(205, 215, 221, 0.055)";
      for (let i = 0; i < 115; i++) {
        const y = ((i * 47 + current.distance * 3.1) % (height + 12)) - 6;
        const x = left + 12 + ((i * 73) % Math.max(1, roadWidth - 24));
        ctx.fillRect(x, y, i % 4 === 0 ? 2 : 1, 1);
      }
      ctx.strokeStyle = "rgba(15, 20, 25, 0.22)";
      ctx.lineWidth = 1;
      for (let track = 0; track < 4; track++) {
        const x = left + lanePx * (track + 0.5) + (track % 2 ? 8 : -8);
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
      }

      // Raised-looking edge lines and reflective rumble-strip ticks.
      ctx.fillStyle = "#d6dce0";
      ctx.fillRect(left + 7, 0, 2, height);
      ctx.fillRect(left + roadWidth - 9, 0, 2, height);
      ctx.fillStyle = "#d9c36e";
      ctx.fillRect(left + 3, 0, 3, height);
      ctx.fillRect(left + roadWidth - 6, 0, 3, height);
      ctx.fillStyle = "rgba(225, 232, 234, 0.28)";
      for (let i = 0; i < 42; i++) {
        const y = ((i * 37 + current.distance * 2.2) % (height + 18)) - 9;
        ctx.fillRect(left + 12, y, 2, 8);
        ctx.fillRect(left + roadWidth - 14, y, 2, 8);
      }
      const dashOffset = (current.distance * pxPerMeter * 0.9) % 62;
      ctx.lineWidth = 2;
      for (let lane = 1; lane < 4; lane++) {
        const x = left + lane * lanePx;
        ctx.strokeStyle = lane === 2 ? "#f0d06b" : "#d3d9dc";
        ctx.setLineDash(lane === 2 ? [] : [25, 24]);
        ctx.lineDashOffset = -dashOffset;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
        if (lane === 2) {
          ctx.strokeStyle = "#f0d06b"; ctx.beginPath(); ctx.moveTo(x + 5, 0); ctx.lineTo(x + 5, height); ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      // Roadside speed-limit boards, repeated along the route for a clear visual cue.
      for (let board = 0; board < 5; board++) {
        const routeS = Math.floor(current.distance / 500) * 500 + board * 500 + 120;
        const relative = routeS - current.distance;
        const boardY = egoY - relative * pxPerMeter;
        if (boardY < -45 || boardY > height + 45) continue;
        const boardX = left + roadWidth + 27;
        ctx.fillStyle = "#f7f7f2";
        ctx.beginPath(); ctx.arc(boardX, boardY, 17, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#d84d4d"; ctx.lineWidth = 4; ctx.stroke();
        ctx.fillStyle = "#202b36"; ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(String(SPEED_LIMIT_MPH), boardX, boardY + 4);
      }
      ctx.fillStyle = "#f1d477"; ctx.font = "bold 11px monospace"; ctx.textAlign = "right";
      ctx.fillText("SPEED LIMIT " + SPEED_LIMIT_MPH + " MPH", width - 14, 42);
      // Direction arrows: the left two lanes travel toward the viewer; right two travel away.
      for (let y = -70 + dashOffset; y < height + 90; y += 130) {
        for (let lane = 0; lane < 4; lane++) {
          const x = left + lanePx * (lane + 0.5);
          ctx.save(); ctx.translate(x, y); if (lane < 2) ctx.rotate(Math.PI);
          ctx.strokeStyle = "#aebbc4"; ctx.globalAlpha = 0.42; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, 15); ctx.lineTo(0, -13); ctx.lineTo(-7, -4); ctx.moveTo(0, -13); ctx.lineTo(7, -4); ctx.stroke(); ctx.restore();
        }
      }

      // Fixed hazards are placed in route coordinates, so the ego car meets them ahead.
      for (const hazard of hazards) {
        const relative = hazard.s - current.distance;
        const y = egoY - relative * pxPerMeter;
        if (y < -60 || y > height + 60) continue;
        const x = left + lanePx * (hazard.lane + 0.5 + (hazard.lateralOffset ?? 0));
        if (hazard.kind === "barrier") {
          ctx.fillStyle = "#f4f1e8"; ctx.fillRect(x - 18, y - 9, 36, 18);
          ctx.fillStyle = "#df6a48"; for (let k = -14; k <= 14; k += 14) ctx.fillRect(x + k, y - 9, 7, 18);
          ctx.strokeStyle = "#fff1ce"; ctx.strokeRect(x - 18, y - 9, 36, 18);
        } else {
          ctx.fillStyle = "#f5a14e"; ctx.beginPath(); ctx.moveTo(x, y - 13); ctx.lineTo(x - 10, y + 11); ctx.lineTo(x + 10, y + 11); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "#fff1d0"; ctx.fillRect(x - 6, y + 2, 12, 3);
        }
      }

      // Signal gantries and stop lines, with a time-based red/amber/green cycle.
      let nearestSignal = "GREEN";
      for (const signal of signals) {
        const relative = signal.s - current.distance;
        const y = egoY - relative * pxPerMeter;
        if (y < -55 || y > height + 55) continue;
        const cycle = (current.elapsed + signal.s * 0.013) % 24;
        signal.phase = cycle < 10 ? "green" : cycle < 14 ? "yellow" : "red";
        if (relative > 0 && relative < 85) nearestSignal = signal.phase.toUpperCase();
        // The signal gantry and stop lines serve only our-direction lanes 2
        // and 3. No signal hardware is drawn over the oncoming carriageway.
        ctx.fillStyle = "#1c252d"; ctx.fillRect(left + lanePx * 2, y - 32, lanePx * 2, 6);
        for (const signalLane of [2, 3]) {
          const signalX = left + lanePx * (signalLane + 0.5);
          ctx.fillStyle = "#252e37"; ctx.fillRect(signalX - 5, y - 28, 10, 40);
          const colors = ["#df5754", "#e5b34e", "#51c77d"];
          const active = signal.phase === "red" ? 0 : signal.phase === "yellow" ? 1 : 2;
          colors.forEach((color, i) => {
            ctx.fillStyle = i === active ? color : "#4b555d";
            ctx.beginPath(); ctx.arc(signalX, y - 20 + i * 10, 4, 0, Math.PI * 2); ctx.fill();
          });
          ctx.strokeStyle = "#f1d477"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(signalX - lanePx * 0.42, y + 14); ctx.lineTo(signalX + lanePx * 0.42, y + 14); ctx.stroke();
          if (relative > 0 && relative < 34 && signal.phase !== "green") {
            ctx.fillStyle = "#f4d16f"; ctx.font = "600 10px sans-serif"; ctx.textAlign = "center";
            ctx.fillText("STOP", signalX, y + 29);
          }
        }
      }
      current.signal = nearestSignal;

      // Traffic: opposite-direction vehicles approach; same-direction cars pace the ego vehicle.
      for (const car of current.traffic) {
        const relative = car.s - current.distance;
        const y = egoY - relative * pxPerMeter;
        if (y < -70 || y > height + 70) continue;
        const x = left + lanePx * (car.lane + 0.5);
        drawCar(x, y, lanePx * 0.48, 42, car.color, false, isOncomingLane(car.lane));
      }

      const egoX = left + lanePx * (current.lane + 0.5);
      drawCar(egoX, egoY, lanePx * 0.52, 50, "#3b9be0", true);
      // Start marker and distance labels make direction obvious.
      if (current.distance < 85) {
        ctx.fillStyle = "#79d5a6"; ctx.font = "700 12px monospace"; ctx.textAlign = "center";
        ctx.fillText("START  →  ROUTE 0", width / 2, height - 18);
      }
      ctx.fillStyle = "#e5edf4"; ctx.font = "11px monospace"; ctx.textAlign = "left";
      ctx.fillText("4-LANE TWO-WAY ROAD", 14, 22);
      ctx.fillStyle = "#aab9c7"; ctx.fillText((Math.max(0, ROUTE_LENGTH - current.distance) * 3.28084).toFixed(0) + " FT TO FINISH", 14, 40);
      ctx.textAlign = "right"; ctx.fillStyle = "#9fb4c5"; ctx.fillText("← ONCOMING  |  YOUR DIRECTION →", width - 14, 22);
      const topRemaining = ROUTE_LENGTH - current.distance;
      if (topRemaining >= 0 && topRemaining < height / pxPerMeter) {
        const signY = egoY - topRemaining * pxPerMeter;
        const signX = left + roadWidth + 30;
        ctx.fillStyle = "#173d35";
        ctx.fillRect(signX - 68, signY - 23, 136, 46);
        ctx.strokeStyle = "#e4d9a4"; ctx.lineWidth = 2; ctx.strokeRect(signX - 68, signY - 23, 136, 46);
        ctx.textAlign = "center"; ctx.fillStyle = "#f3d77d"; ctx.font = "bold 9px sans-serif";
        ctx.fillText("ARRIVED AT", signX, signY - 4);
        ctx.fillStyle = "#fff"; ctx.font = "bold 10px sans-serif";
        ctx.fillText(destination === "utsa-rec" ? "UTSA REC CENTER" : "UTSA DOWNTOWN", signX, signY + 12);
      }
      if (current.distance >= ROUTE_LENGTH) {
        ctx.fillStyle = "#071a20ee"; ctx.fillRect(width * 0.16, height * 0.39, width * 0.68, 78);
        ctx.strokeStyle = "#b6a56f"; ctx.lineWidth = 2; ctx.strokeRect(width * 0.16, height * 0.39, width * 0.68, 78);
        ctx.textAlign = "center"; ctx.fillStyle = "#f1d77c"; ctx.font = "bold 12px monospace";
        ctx.fillText("DESTINATION REACHED", width / 2, height * 0.39 + 27);
        ctx.fillStyle = "#fff"; ctx.font = "bold 17px sans-serif";
        ctx.fillText("ARRIVED AT " + (destination === "utsa-rec" ? "UTSA RECREATION CENTER" : "UTSA DOWNTOWN CAMPUS"), width / 2, height * 0.39 + 54);
      }
      if (!runningRef.current && current.distance < ROUTE_LENGTH) {
        ctx.fillStyle = "#07121dcc"; ctx.fillRect(width * 0.28, height * 0.43, width * 0.44, 42);
        ctx.fillStyle = "#dceaf4"; ctx.textAlign = "center"; ctx.font = "600 13px sans-serif";
        ctx.fillText(current.distance === 0 ? "PRESS PLAY TO START FROM START" : "PREVIEW PAUSED", width / 2, height * 0.43 + 26);
      }
    };

    const tick = (timestamp: number) => {
      const dt = last ? clamp((timestamp - last) / 1000, 0, 0.05) : 0;
      last = timestamp;
      const current = stateRef.current;
      if (runningRef.current && current.distance < ROUTE_LENGTH) {
        current.elapsed += dt;
        egoLaneChangeCooldown = Math.max(0, egoLaneChangeCooldown - dt);
        const egoLane = Math.round(current.lane);
        const aheadHazard = hazards
          .filter(h => h.lane === egoLane && h.s >= current.distance)
          .sort((a, b) => a.s - b.s)[0];
        // Treat a vehicle as occupying our path while it is in our lane
        // OR actively merging into it. This catches cut-ins before the lane
        // animation reaches its midpoint.
        const sameLaneTraffic = current.traffic
          .filter(c => c.s > current.distance &&
            (Math.abs(c.lane - current.lane) < 0.72 ||
             (c.laneTarget !== undefined && Math.round(c.laneTarget) === egoLane)))
          .sort((a, b) => a.s - b.s)[0];
        const upcomingSignal = signals.find(signal => signal.s >= current.distance && signal.s - current.distance < 110);
        let brake = false;
        let desiredLane = current.laneTarget;
        let targetSpeed = Math.min(SPEED_LIMIT_MS, controller === "safety" ? 16 : controller === "baseline" ? 20 : 19);

        // Stop at the painted line. Red always means stop; yellow means stop if
        // braking safely is still possible. Green releases the car normally.
        if (upcomingSignal) {
          const cycle = (current.elapsed + upcomingSignal.s * 0.013) % 24;
          const phase = cycle < 10 ? "green" : cycle < 14 ? "yellow" : "red";
          const stopDistance = upcomingSignal.s - current.distance - 2.8;
          const shouldStop = phase === "red" || (phase === "yellow" && current.speed * current.speed / 8.4 + 2 > stopDistance);
          if (shouldStop && stopDistance > 0) {
            targetSpeed = Math.min(targetSpeed, Math.sqrt(Math.max(0, 2 * 4.2 * Math.max(0, stopDistance - 1))));
            brake = true;
          }
        }

        // Only merge into lanes travelling in our direction. Check both lanes,
        // the space ahead and behind, rear-car closing speed, and hazards.
        const laneIsSafe = (lane: number, requiredFrontGap: number) => {
          if (lane < 2 || lane > 3 || lane === egoLane) return false;
          const vehicles = current.traffic.filter(c => c.lane === lane);
          const front = vehicles.filter(c => c.s >= current.distance).sort((a, b) => a.s - b.s)[0];
          const rear = vehicles.filter(c => c.s < current.distance).sort((a, b) => b.s - a.s)[0];
          const frontGap = front ? front.s - current.distance : Infinity;
          const rearGap = rear ? current.distance - rear.s : Infinity;
          const rearClosingSpeed = rear ? Math.max(0, rear.speed - current.speed) : 0;
          const rearSafeGap = Math.max(16, 12 + rearClosingSpeed * 1.4);
          const hazardLookahead = scenario === "multiple" ? 230 : Math.max(95, current.speed * 3.2);
          const laneHasHazard = hazards.some(h => h.lane === lane &&
            h.s > current.distance - 10 && h.s - current.distance < hazardLookahead);
          return !laneHasHazard && frontGap > requiredFrontGap && rearGap > rearSafeGap;
        };

        const obstacleGap = aheadHazard ? aheadHazard.s - current.distance : Infinity;
        const laneEdgeCone = controller === "intelligent" && scenario === "edge"
          ? hazards.find(h => h.kind === "cone" && h.lane === 2 && (h.lateralOffset ?? 0) > 0.2)
          : undefined;
        const laneEdgeConeGap = laneEdgeCone ? laneEdgeCone.s - current.distance : Infinity;
        const needsLaneEdgeAdjustment = laneEdgeConeGap < Math.max(58, current.speed * 3.0) && laneEdgeConeGap > -24;
        const carGap = sameLaneTraffic ? sameLaneTraffic.s - current.distance : Infinity;
        const obstacleManeuverDistance = Math.max(72, current.speed * 3.8);
        const needsObstacleAvoidance = obstacleGap < obstacleManeuverDistance && !needsLaneEdgeAdjustment;
        const closingSpeedToLead = sameLaneTraffic ? Math.max(0, current.speed - sameLaneTraffic.speed) : 0;
        const leadBrakingDistance = current.speed * 1.25 + (current.speed * current.speed) / (2 * 6.2);
        const needsTrafficAvoidance = carGap < Math.max(42, leadBrakingDistance + 12, current.speed * 2.6);
        const signalIsRed = upcomingSignal !== undefined &&
          ((current.elapsed + upcomingSignal.s * 0.013) % 24) >= 14;
        // A vehicle queued/stopped for a red light is not an overtaking target.
        // Hold the current lane and wait in the queue instead of repeatedly
        // trying to merge around it as traffic gaps fluctuate.
        const waitingBehindRedLight = signalIsRed &&
          upcomingSignal!.s - current.distance < 95;
        const stoppedVehicleAhead = sameLaneTraffic !== undefined &&
          sameLaneTraffic.speed < 1.8 && carGap < 75;
        const shouldQueueInLane = waitingBehindRedLight || stoppedVehicleAhead;
        // Complete an initiated lane change before evaluating another one.
        const laneChangeInProgress = Math.abs(current.lane - current.laneTarget) > 0.12;

        // After clearing the center-lane barrier, return to the original
        // travel lane only when it has a safe front/rear gap.
        if (scenario === "edge" && laneEdgeCone && !laneChangeInProgress) {
          // The cone sits near the right edge of the current lane. Make a
          // small in-lane correction instead of changing lanes completely.
          if (needsLaneEdgeAdjustment) desiredLane = 1.68;
          else if (current.distance > laneEdgeCone.s + 24) desiredLane = 2;
        }

        // The multiple-obstacle course alternates blockages between the two
        // same-direction lanes. Return to the preferred inner lane only after
        // the current blockage is cleared and the next opening is confirmed.
        if (scenario === "multiple" && !laneChangeInProgress && egoLaneChangeCooldown <= 0) {
          const hazardInCurrentLane = hazards
            .filter(h => h.lane === egoLane && h.s > current.distance - 10)
            .sort((a, b) => a.s - b.s)[0];
          const currentLaneHazardGap = hazardInCurrentLane ? hazardInCurrentLane.s - current.distance : Infinity;
          if (egoLane === 3 && currentLaneHazardGap > 34 && laneIsSafe(2, Math.max(30, current.speed * 1.5))) {
            desiredLane = 2;
          }
        }

        if (scenario === "center" && egoLane === 3 && !laneChangeInProgress) {
          const clearedCenterBarrier = hazards.some(h =>
            h.lane === 2 && current.distance > h.s + 34
          );
          if (clearedCenterBarrier && laneIsSafe(2, Math.max(28, current.speed * 1.4))) {
            desiredLane = 2;
          }
        }

        // Avoid weaving when adjacent lanes offer nearly identical progress.
        // Overtake only when a safe lane has a clearly larger front gap.
        if ((needsObstacleAvoidance || (needsTrafficAvoidance && egoLaneChangeCooldown <= 0)) && !shouldQueueInLane && !laneChangeInProgress) {
          const requiredGap = needsObstacleAvoidance ? Math.max(32, current.speed * 1.8) : Math.max(24, current.speed * 1.35);
          const candidates = [2, 3]
            .filter(lane => lane !== egoLane)
            .map(lane => {
              const front = current.traffic
                .filter(c => c.lane === lane && c.s >= current.distance)
                .sort((a, b) => a.s - b.s)[0];
              return { lane, frontGap: front ? front.s - current.distance : Infinity };
            })
            .sort((a, b) => b.frontGap - a.frontGap);
          // Do not overtake traffic that is travelling at roughly our
          // speed. Require a substantial, sustained gap advantage so tiny
          // changes in two similar lanes cannot trigger repeated lane swaps.
          const meaningfulOvertake = sameLaneTraffic !== undefined &&
            sameLaneTraffic.speed < current.speed - 1.8;
          const bestLane = candidates.find(candidate =>
            laneIsSafe(candidate.lane, requiredGap) &&
            (needsObstacleAvoidance ||
              (meaningfulOvertake && candidate.frontGap > carGap + 55)));
          if (bestLane !== undefined) {
            desiredLane = bestLane.lane;
          } else if (needsObstacleAvoidance) {
            brake = true;
            const usableStoppingDistance = Math.max(0, obstacleGap - 9);
            targetSpeed = Math.min(targetSpeed, Math.sqrt(2 * 4.6 * usableStoppingDistance));
          } else if (sameLaneTraffic) {
            brake = true;
            targetSpeed = Math.min(targetSpeed, Math.max(0, sameLaneTraffic.speed - 1));
          }
        }

        // Independently maintain a safe following gap. Brake smoothly based on
        // distance and relative speed instead of waiting until the last moment.
        if (sameLaneTraffic && carGap < Math.max(58, leadBrakingDistance + 18)) {
          // React early to a slowing or merging lead vehicle. Include closing
          // speed and a reaction-time buffer so braking starts before a cut-in
          // becomes an emergency.
          brake = true;
          const usableGap = Math.max(0, carGap - 10 - closingSpeedToLead * 0.8);
          const safeFollowingSpeed = Math.sqrt(2 * 6.2 * usableGap);
          const speedMatchedTarget = sameLaneTraffic.speed + Math.max(0, carGap - 20) * 0.16;
          targetSpeed = Math.min(targetSpeed, safeFollowingSpeed, speedMatchedTarget);
        }
        if (controller === "intelligent") {
          const changingLane = desiredLane !== egoLane || laneChangeInProgress;
          const brakingForObstacle = brake && needsObstacleAvoidance && desiredLane === egoLane;
          const brakingForSignal = brake && upcomingSignal !== undefined &&
            upcomingSignal.s - current.distance < 110;
          current.mode = changingLane
            ? "AVOID"
            : brakingForObstacle || brakingForSignal
              ? "BRAKE"
              : needsObstacleAvoidance || needsTrafficAvoidance
                ? "APPROACH"
                : "CRUISE";
        } else {
          current.mode = "CRUISE";
        }
        if (brake && targetSpeed > current.speed) targetSpeed = current.speed;
        if (Math.abs(desiredLane - current.laneTarget) > 0.15) {
          // Hold the selected lane for several seconds after each maneuver.
          // Obstacle avoidance can still override this hold when necessary.
          egoLaneChangeCooldown = 7;
        }
        current.laneTarget = desiredLane;
        current.lane += (current.laneTarget - current.lane) * Math.min(1, dt * 1.25);
        // Faster, responsive launch after green while preserving smooth braking.
        const acceleration = targetSpeed < current.speed ? 8.2 : 8.0;
        current.speed += clamp(targetSpeed - current.speed, -acceleration * dt, acceleration * dt);
        current.distance = clampRouteDistance(current.distance + current.speed * dt);
        // Hard safety envelope: never let the ego car pass through a fixed
        // obstacle, even if a lane change has not completed yet.
        const blockingHazard = hazards
          .filter(h => Math.abs((h.lane + (h.lateralOffset ?? 0)) - current.lane) < 0.42 && h.s >= current.distance)
          .sort((a, b) => a.s - b.s)[0];
        if (blockingHazard && blockingHazard.s - current.distance < 8) {
          current.distance = Math.max(current.distance, blockingHazard.s - 8);
          current.speed = 0;
        }
        current.traffic.forEach(car => {
          const direction = car.lane < 2 ? -1 : 1;
          // Traffic vehicles can route around either a stopped vehicle or a
          // fixed obstacle. A car must not wait forever behind a blocked leader
          // when the neighboring lane has a safe opening.
          const laneChanging = car.laneTarget !== undefined && Math.abs(car.lane - car.laneTarget) > 0.08;
          let slowForBlockedPath = false;
          let blockedPathDistance = Infinity;
          if (!laneChanging) {
            const laneAhead = current.traffic
              .filter(other => other.id !== car.id && Math.round(other.lane) === Math.round(car.lane) &&
                (direction > 0 ? other.s > car.s : other.s < car.s))
              .sort((a, b) => direction > 0 ? a.s - b.s : b.s - a.s)[0];
            const gapAhead = laneAhead ? Math.abs(laneAhead.s - car.s) : Infinity;
            const obstacleAhead = hazards
              .filter(h => Math.round(h.lane) === Math.round(car.lane) &&
                (direction > 0 ? h.s > car.s : h.s < car.s))
              .sort((a, b) => direction > 0 ? a.s - b.s : b.s - a.s)[0];
            const obstacleGap = obstacleAhead ? Math.abs(obstacleAhead.s - car.s) : Infinity;
            const blockedByVehicle = laneAhead !== undefined && gapAhead < 82 &&
              (laneAhead.speed < car.speed - 1.2 || gapAhead < 38);
            const blockedByObstacle = obstacleAhead !== undefined && obstacleGap < Math.max(105, car.speed * 4.5);
            if (blockedByVehicle || blockedByObstacle) {
              blockedPathDistance = Math.min(gapAhead, obstacleGap);
              const sameDirectionLanes = direction > 0 ? [2, 3] : [0, 1];
              const alternatives = sameDirectionLanes
                .filter(candidate => candidate !== Math.round(car.lane))
                .map(candidate => {
                  // A vehicle reserves BOTH its current lane and intended lane
                  // throughout a merge. This prevents another vehicle from
                  // choosing the same opening while the first car is crossing.
                  const vehicles = current.traffic.filter(other =>
                    other.id !== car.id &&
                    (Math.round(other.lane) === candidate ||
                     (other.laneTarget !== undefined && Math.round(other.laneTarget) === candidate)));
                  const front = vehicles
                    .filter(other => direction > 0 ? other.s > car.s : other.s < car.s)
                    .sort((a, b) => direction > 0 ? a.s - b.s : b.s - a.s)[0];
                  const rear = vehicles
                    .filter(other => direction > 0 ? other.s < car.s : other.s > car.s)
                    .sort((a, b) => direction > 0 ? b.s - a.s : a.s - b.s)[0];
                  let frontGap = front ? Math.abs(front.s - car.s) : Infinity;
                  let rearGap = rear ? Math.abs(car.s - rear.s) : Infinity;
                  let rearClosingSpeed = rear ? Math.max(0, rear.speed - car.speed) : 0;

                  // Include the ego vehicle and its intended lane in the same
                  // clearance calculation, so traffic cannot merge across it.
                  const egoLaneReserved = Math.round(current.lane) === candidate ||
                    Math.round(current.laneTarget) === candidate;
                  if (egoLaneReserved) {
                    const egoIsAhead = direction > 0
                      ? current.distance > car.s
                      : current.distance < car.s;
                    const egoGap = Math.abs(car.s - current.distance);
                    if (egoIsAhead && egoGap < frontGap) {
                      frontGap = egoGap;
                    } else if (!egoIsAhead && egoGap < rearGap) {
                      rearGap = egoGap;
                      rearClosingSpeed = Math.max(0, current.speed - car.speed);
                    }
                  }
                  const rearSafeGap = Math.max(58, 34 + rearClosingSpeed * 2.4);
                  const blockedLane = hazards.some(h => Math.round(h.lane) === candidate &&
                    (direction > 0 ? h.s > car.s && h.s - car.s < 145 : h.s < car.s && car.s - h.s < 145));
                  const frontIsTooClose = frontGap < 76;
                  const anotherCarMergingIntoLane = vehicles.some(other =>
                    other.laneTarget !== undefined &&
                    Math.round(other.laneTarget) === candidate &&
                    Math.abs(other.lane - other.laneTarget) > 0.08);
                  return {
                    lane: candidate,
                    frontGap,
                    safe: !blockedLane && !frontIsTooClose &&
                      rearGap > rearSafeGap && !anotherCarMergingIntoLane,
                  };
                })
                .filter(candidate => candidate.safe)
                .sort((a, b) => b.frontGap - a.frontGap);
              // Avoid lane weaving: after a merge, hold that lane for a while.
              // If no safe opening exists (or the cooldown is active), stay put
              // and reduce speed rather than repeatedly hunting for another lane.
              if (alternatives.length > 0 && (car.laneChangeCooldown ?? 0) <= 0) {
                car.laneTarget = alternatives[0].lane;
                car.laneChangeCooldown = 9;
              } else {
                slowForBlockedPath = true;
              }
            }
            if (car.laneChangeCooldown !== undefined && car.laneChangeCooldown > 0) {
              car.laneChangeCooldown = Math.max(0, car.laneChangeCooldown - dt);
            }
          }
          if (car.laneTarget !== undefined) {
            car.lane += (car.laneTarget - car.lane) * Math.min(1, dt * 1.1);
          }
          // Signals belong only to the two lanes travelling with the ego
          // vehicle. Oncoming lanes have their own opposing signal system and
          // must not react to this carriageway's red lights.
          const nextSignal = direction > 0
            ? signals.filter(signal => signal.s > car.s).sort((a, b) => a.s - b.s)[0]
            : undefined;
          const nominalSpeed = Math.min(SPEED_LIMIT_MS, car.lane < 2 ? 15 + (car.id % 5) : 10 + (car.id % 7));
          let trafficTarget = nominalSpeed;
          if (slowForBlockedPath) {
            const safeGap = Math.max(0, blockedPathDistance - 24);
            trafficTarget = Math.min(trafficTarget, Math.sqrt(2 * 3.4 * safeGap));
          }
          // Merging vehicles ease off the throttle while crossing the lane line.
          // This gives nearby traffic time to recognize the reserved space and
          // prevents two fast lane changes from converging at the same point.
          if (laneChanging) {
            trafficTarget = Math.min(trafficTarget, Math.max(6.5, car.speed - 2.4));
          }
          // Traffic reacts to stationary hazards in its lane: brake to a safe
          // standstill before the object instead of clipping through it.
          const trafficHazard = hazards
            .filter(h => (Math.round(h.lane) === Math.round(car.lane) ||
              (laneChanging && Math.round(h.lane) === Math.round(car.laneTarget ?? car.lane))) &&
              (direction > 0 ? h.s > car.s : h.s < car.s))
            .sort((a, b) => direction > 0 ? a.s - b.s : b.s - a.s)[0];
          if (trafficHazard) {
            const hazardGap = Math.abs(trafficHazard.s - car.s) - 10;
            if (hazardGap < Math.max(45, car.speed * 3.2)) {
              trafficTarget = Math.min(trafficTarget, Math.sqrt(Math.max(0, 2 * 5.2 * Math.max(0, hazardGap))));
              if (hazardGap <= 1.5) trafficTarget = 0;
            }
          }
          if (nextSignal) {
            const phase = (current.elapsed + nextSignal.s * 0.013) % 24;
            const redOrYellow = phase >= 10;
            const distanceToLine = Math.abs(nextSignal.s - car.s) - 2.8;
            if (redOrYellow && distanceToLine > 0) {
              trafficTarget = Math.min(trafficTarget, Math.sqrt(Math.max(0, 2 * 5.2 * Math.max(0, distanceToLine - 1))));
            }
            if (redOrYellow && distanceToLine <= 1.2) trafficTarget = 0;
          }
          // Queue naturally: never drive into the vehicle ahead or allow cars
          // to occupy the same longitudinal space in a lane.
          const sameLaneAhead = current.traffic
            .filter(other => other.id !== car.id && Math.round(other.lane) === Math.round(car.lane) &&
              (direction > 0 ? other.s > car.s : other.s < car.s))
            .sort((a, b) => direction > 0 ? a.s - b.s : b.s - a.s)[0];
          if (sameLaneAhead) {
            const gap = Math.abs(sameLaneAhead.s - car.s) - 22;
            const followSpeed = Math.sqrt(Math.max(0, 2 * 4.5 * Math.max(0, gap)));
            trafficTarget = Math.min(trafficTarget, followSpeed, sameLaneAhead.speed + Math.max(0, gap - 10) * 0.08);
          }
          // Treat the ego vehicle as a real lead vehicle for traffic behind it.
          // This is critical when the ego stops at a red light: following cars
          // must brake and queue instead of driving into the rear bumper.
          if (direction > 0 && car.lane >= 2 && Math.abs(car.lane - current.lane) < 0.42 && car.s < current.distance) {
            const egoGap = current.distance - car.s - 24;
            const egoFollowSpeed = Math.sqrt(Math.max(0, 2 * 5.2 * Math.max(0, egoGap)));
            trafficTarget = Math.min(
              trafficTarget,
              egoFollowSpeed,
              current.speed + Math.max(0, egoGap - 8) * 0.08,
            );
          }
          car.speed += clamp(trafficTarget - car.speed, -8 * dt, 4.5 * dt);
          car.s += direction * car.speed * dt;
        });
        // Keep a longer look-ahead buffer. The old +260m cutoff deleted the
        // initial oncoming vehicles before they could enter the visible area.
        current.traffic = current.traffic.filter(car => car.s > current.distance - 180 && car.s < current.distance + 560);
        if (current.distance >= nextTrafficSpawnDistance && current.traffic.length < 40) {
          // Denser, staggered traffic makes the lane-selection/overtake behavior
          // visible without placing a new car directly on top of existing traffic.
          const id = spawnId++;
          const lane = id % 4;
          const spawnS = current.distance + routeS(lane < 2 ? 230 + (id % 5) * 38 : 145 + (id % 5) * 34);
          const spawnLaneClear = current.traffic.every(other =>
            Math.round(other.lane) !== lane || Math.abs(other.s - spawnS) > 55);
          if (spawnLaneClear) {
            current.traffic.push({ id, lane, laneTarget: lane, s: spawnS, speed: Math.min(SPEED_LIMIT_MS, lane < 2 ? 15 + (id % 5) : 10 + (id % 7)), color: COLORS[id % COLORS.length] });
          }
          nextTrafficSpawnDistance = current.distance + routeS(38 + (id % 3) * 16);
        }

        // At 50% route completion, add a staggered group of slower
        // same-direction vehicles to create following and overtaking interactions.
        if (!midRouteTrafficAdded && current.distance >= ROUTE_LENGTH * 0.5) {
          midRouteTrafficAdded = true;
          const surgeCars = [
            { lane: 2, offset: routeS(155), speed: 10 },
            { lane: 2, offset: routeS(265), speed: 13 },
            { lane: 2, offset: routeS(385), speed: 11 },
            { lane: 2, offset: routeS(505), speed: 14 },
            { lane: 3, offset: routeS(195), speed: 12 },
            { lane: 3, offset: routeS(315), speed: 10 },
            { lane: 3, offset: routeS(435), speed: 14 },
            { lane: 3, offset: routeS(555), speed: 12 },
          ];
          for (const surge of surgeCars) {
            const spawnS = current.distance + surge.offset;
            const laneClear = current.traffic.every(other =>
              Math.round(other.lane) !== surge.lane || Math.abs(other.s - spawnS) > 58);
            if (laneClear) {
              const id = spawnId++;
              current.traffic.push({
                id,
                lane: surge.lane,
                laneTarget: surge.lane,
                s: spawnS,
                speed: surge.speed,
                color: COLORS[id % COLORS.length],
              });
            }
          }
        }
        // Keep a physical following buffer to nearby same-direction traffic.
        // The preview uses protective braking/stopping, not crash states.
        for (const car of current.traffic) {
          if (car.lane < 2 || Math.abs(current.lane - car.lane) >= 0.42) continue;
          const gap = car.s - current.distance;
          if (gap >= 0 && gap < 12) {
            current.distance = Math.max(0, car.s - 12);
            current.speed = 0;
          } else if (gap < 0 && gap > -12) {
            car.s = current.distance - 12;
            car.speed = 0;
          }
        }
        if (current.distance >= ROUTE_LENGTH) {
          current.distance = ROUTE_LENGTH;
          current.speed = 0;
        }
      }
      draw();
      if (timestamp - lastTelemetry > 160) {
        lastTelemetry = timestamp;
        const progress = getRouteProgress(current.distance);
        setHud({ speed: current.speed, distance: current.distance, lane: current.lane, signal: current.signal, collisions: current.collisions, mode: current.mode, status: current.distance >= ROUTE_LENGTH ? "ROUTE COMPLETE" : runningRef.current ? "DRIVING" : current.distance > 0 ? "PAUSED" : "READY AT START" });
        telemetryRef.current({
          speed: current.speed, progress, elapsed: current.elapsed, lane: current.lane,
          signal: current.signal, collisions: current.collisions,
          mode: controller === "intelligent" ? current.mode : "—", distance: current.distance,
          traffic: current.traffic.map((car) => ({ ...car })),
          hazards: hazards.map((hazard) => ({ ...hazard })),
          signals: signals.map((signal) => ({ ...signal })),
        });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [controller, scenario, resetToken, destination]);

  if (headless) return <canvas ref={canvasRef} aria-hidden="true" style={{ display: "block", width: 1, height: 1 }} />;

  return (
    <div className="road-sim-wrap">
      <div className="road-view-switch" role="group" aria-label="Simulation camera view">
        <button type="button" className={view === "top" ? "active" : ""} aria-pressed={view === "top"} onClick={() => setView("top")}>TOP VIEW</button>
        <button type="button" className={view === "front" ? "active" : ""} aria-pressed={view === "front"} onClick={() => setView("front")}>FRONT VIEW</button>
      </div>
      <canvas ref={canvasRef} className="road-sim-canvas" aria-label="Animated four-lane autonomous driving preview. The ego vehicle travels forward from start, traffic flows in both directions, and signal and obstacle behavior is visualized." />
      <div className="road-sim-hud">
        <span className="road-hud-status"><i className={hud.status === "DRIVING" ? "road-hud-dot active" : "road-hud-dot"} />{hud.status}</span>
        <span>{(hud.speed * 2.236936).toFixed(0)} mph</span>
        <span>{(hud.distance * 3.28084).toFixed(0)} / {(ROUTE_LENGTH * 3.28084).toFixed(0)} ft</span>
        <span>LANE {Math.round(hud.lane) + 1}</span>
        <span className={hud.signal === "RED" ? "signal-red" : hud.signal === "YELLOW" ? "signal-yellow" : "signal-green"}>SIGNAL {hud.signal}</span>
        <span>DECISION {controller === "intelligent" ? hud.mode : "—"}</span><span>COLLISIONS {hud.collisions}</span>
      </div>
    </div>
  );
}
