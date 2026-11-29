"use client";

import { useEffect, useRef, useState } from "react";

type Controller = "baseline" | "safety" | "steering" | "intelligent";
type Scenario = "clear" | "center" | "edge" | "outside" | "multiple";
export type Destination = "walmart" | "heb";
type DrivingMode = "CRUISE" | "APPROACH" | "AVOID" | "BRAKE";
type Props = {
  running: boolean;
  controller: Controller;
  scenario: Scenario;
  destination: Destination;
  resetToken: number;
  onTelemetry: (value: { speed: number; progress: number; elapsed: number; lane: number; signal: string; collisions: number; mode: DrivingMode | "—" }) => void;
};

type TrafficCar = { id: number; lane: number; laneTarget?: number; laneChangeCooldown?: number; s: number; speed: number; color: string };
type Hazard = { s: number; lane: number; kind: "barrier" | "cone" };
type Signal = { s: number; phase: "green" | "yellow" | "red" };
type HudState = { speed: number; distance: number; lane: number; signal: string; collisions: number; mode: DrivingMode; status: string; turn: string; street: string; turnDistance: number };

const ROUTE_LENGTH = 1609.344;
const LANE_WIDTH = 3.6;
const COLORS = ["#e1a45e", "#a8b9c9", "#d86f72", "#7f9bd6", "#a5c88d", "#b5a0d6"];
const SPEED_LIMIT_MPH = 45;
const SPEED_LIMIT_MS = SPEED_LIMIT_MPH / 2.236936;

function clamp(v: number, min: number, max: number) { return Math.max(min, Math.min(max, v)); }

export default function RoadSimulation({ running, controller, scenario, destination, resetToken, onTelemetry }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ distance: 0, speed: 0, elapsed: 0, lane: 3, laneTarget: 3, collisions: 0, signal: "GREEN", mode: "CRUISE" as DrivingMode, crashed: false, traffic: [] as TrafficCar[] });
  const telemetryRef = useRef(onTelemetry);
  const runningRef = useRef(running);
  telemetryRef.current = onTelemetry;
  runningRef.current = running;
  const [hud, setHud] = useState<HudState>({ speed: 0, distance: 0, lane: 2, signal: "GREEN", collisions: 0, mode: "CRUISE", status: "READY AT START", turn: "RIGHT", street: "Commerce Street", turnDistance: 360 });
  const [viewMode, setViewMode] = useState<"top" | "driver">("driver");
  const viewModeRef = useRef<"top" | "driver">("driver");
  viewModeRef.current = viewMode;

  useEffect(() => {
    stateRef.current = { distance: 0, speed: 0, elapsed: 0, lane: 2, laneTarget: 2, collisions: 0, signal: "GREEN", mode: "CRUISE" as DrivingMode, crashed: false, traffic: [] };
    setHud({ speed: 0, distance: 0, lane: 2, signal: "GREEN", collisions: 0, mode: "CRUISE", status: "READY AT START", turn: destination === "walmart" ? "RIGHT" : "LEFT", street: "Commerce Street", turnDistance: 470 });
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
    let nextTrafficSpawnDistance = 190;
    let midRouteTrafficAdded = false;
    let hazards: Hazard[] = [];
    let signals: Signal[] = [];
    const s = stateRef.current;

    const createWorld = () => {
      hazards = [];
      if (scenario === "center") hazards.push({ s: 220, lane: 3, kind: "barrier" }, { s: 610, lane: 2, kind: "cone" }, { s: 1160, lane: 3, kind: "barrier" });
      if (scenario === "edge") hazards.push({ s: 260, lane: 3, kind: "cone" }, { s: 650, lane: 2, kind: "barrier" }, { s: 1190, lane: 2, kind: "cone" });
      if (scenario === "outside") hazards.push({ s: 320, lane: 1, kind: "barrier" }, { s: 720, lane: 0, kind: "cone" }, { s: 1320, lane: 3, kind: "barrier" });
      if (scenario === "multiple") hazards.push({ s: 220, lane: 2, kind: "barrier" }, { s: 500, lane: 2, kind: "cone" }, { s: 790, lane: 2, kind: "barrier" }, { s: 1080, lane: 2, kind: "cone" }, { s: 1390, lane: 2, kind: "barrier" });
      signals = [300, 620, 940, 1240, 1490].map((distance, i) => ({ s: distance, phase: i % 3 === 0 ? "red" : "green" }));
      // Start with a balanced stream of traffic in every lane. Vehicles are
      // staggered longitudinally so the road feels populated without spawning
      // cars on top of one another or immediately in the ego vehicle's path.
      s.traffic = [
        { id: 1, lane: 0, laneTarget: 0, s: 470, speed: 16, color: COLORS[0] },
        { id: 2, lane: 0, laneTarget: 0, s: 890, speed: 18, color: COLORS[1] },
        { id: 3, lane: 0, laneTarget: 0, s: 1320, speed: 15, color: COLORS[2] },
        { id: 4, lane: 0, laneTarget: 0, s: 1740, speed: 19, color: COLORS[3] },
        { id: 5, lane: 1, laneTarget: 1, s: 620, speed: 19, color: COLORS[4] },
        { id: 6, lane: 1, laneTarget: 1, s: 1040, speed: 15, color: COLORS[5] },
        { id: 7, lane: 1, laneTarget: 1, s: 1460, speed: 17, color: COLORS[0] },
        { id: 8, lane: 1, laneTarget: 1, s: 1880, speed: 14, color: COLORS[1] },
        { id: 9, lane: 2, laneTarget: 2, s: 430, speed: 12, color: COLORS[2] },
        { id: 10, lane: 2, laneTarget: 2, s: 820, speed: 16, color: COLORS[3] },
        { id: 11, lane: 2, laneTarget: 2, s: 1210, speed: 13, color: COLORS[4] },
        { id: 12, lane: 2, laneTarget: 2, s: 1610, speed: 17, color: COLORS[5] },
        { id: 13, lane: 3, laneTarget: 3, s: 300, speed: 12, color: COLORS[0] },
        { id: 14, lane: 3, laneTarget: 3, s: 700, speed: 16, color: COLORS[1] },
        { id: 15, lane: 3, laneTarget: 3, s: 1100, speed: 13, color: COLORS[2] },
        { id: 16, lane: 3, laneTarget: 3, s: 1510, speed: 17, color: COLORS[3] },
      ];
      spawnId = 17;
      nextTrafficSpawnDistance = 150;
      midRouteTrafficAdded = false;
    };
    createWorld();

    // Build a deterministic route centerline once per destination. Each turn
    // eases through a 130 m arc instead of snapping the road to a new heading.
    const routeTurns = destination === "walmart"
      ? [{ s: 360, direction: 1, label: "RIGHT", street: "Commerce Street" }, { s: 1040, direction: -1, label: "LEFT", street: "Market Road" }]
      : [{ s: 360, direction: -1, label: "LEFT", street: "Commerce Street" }, { s: 1040, direction: 1, label: "RIGHT", street: "Market Road" }];
    const smoothStep = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
    const routeHeadingAt = (distance: number) => routeTurns.reduce((heading, turn) =>
      heading + turn.direction * Math.PI / 2 * smoothStep((distance - (turn.s - 65)) / 130), 0);
    const routePath: { s: number; x: number; y: number; heading: number }[] = [];
    let routeX = 0;
    let routeY = 0;
    let previousHeading = 0;
    for (let distance = 0; distance <= ROUTE_LENGTH + 2; distance += 2) {
      const heading = routeHeadingAt(distance);
      if (distance > 0) {
        const midHeading = (previousHeading + heading) / 2;
        routeX += Math.sin(midHeading) * 2;
        routeY += Math.cos(midHeading) * 2;
      }
      routePath.push({ s: distance, x: routeX, y: routeY, heading });
      previousHeading = heading;
    }
    const routePose = (distance: number) => {
      const bounded = clamp(distance, 0, ROUTE_LENGTH);
      const index = Math.min(routePath.length - 2, Math.floor(bounded / 2));
      const a = routePath[index];
      const b = routePath[index + 1];
      const t = clamp((bounded - a.s) / (b.s - a.s), 0, 1);
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        heading: a.heading + (b.heading - a.heading) * t,
      };
    };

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

    const draw = () => {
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

      if (viewModeRef.current === "driver") {
        // Windshield camera follows the route centerline through each turn.
        const horizon = height * 0.25;
        const roadTopHalf = width * 0.065;
        const roadBottomHalf = width * 0.66;
        const roadBottom = height * 1.08;
        const camera = routePose(current.distance);
        const roadHalfAt = (p: number) => roadTopHalf + (roadBottomHalf - roadTopHalf) * p;
        const projectPoint = (worldS: number, lateral = 0) => {
          const pose = routePose(worldS);
          const worldX = pose.x + Math.cos(pose.heading) * lateral;
          const worldY = pose.y - Math.sin(pose.heading) * lateral;
          const dx = worldX - camera.x;
          const dy = worldY - camera.y;
          const forward = dx * Math.sin(camera.heading) + dy * Math.cos(camera.heading);
          const side = dx * Math.cos(camera.heading) - dy * Math.sin(camera.heading);
          const depth = clamp(1 - forward / 420, 0, 1);
          const p = depth * depth;
          const half = roadHalfAt(p);
          return {
            x: width * 0.5 + side * (half / 7.2),
            y: horizon + (roadBottom - horizon) * p,
            p,
            scale: 0.13 + p * 1.18,
            roadScale: half / 7.2,
            forward,
          };
        };
        const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.8);
        sky.addColorStop(0, "#7898b2"); sky.addColorStop(.62, "#b9c8ca"); sky.addColorStop(1, "#d9d2bd");
        ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
        // Layered suburban skyline and green verges.
        ctx.fillStyle = "#738d79";
        ctx.beginPath(); ctx.moveTo(0, horizon);
        for (let x = 0; x <= width + 30; x += 30) {
          const y = horizon * (.86 + Math.sin(x * .012) * .07 + Math.sin(x * .031) * .035);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#496b51"; ctx.fillRect(0, horizon * 1.2, width, height);
        // Road shoulder and asphalt follow the same curved route samples.
        const leftEdge: { x: number; y: number; scale: number; roadScale: number }[] = [];
        const rightEdge: { x: number; y: number; scale: number; roadScale: number }[] = [];
        for (let ahead = 420; ahead >= 0; ahead -= 10) {
          const leftPoint = projectPoint(current.distance + ahead, -7.2);
          const rightPoint = projectPoint(current.distance + ahead, 7.2);
          leftEdge.push(leftPoint); rightEdge.push(rightPoint);
        }
        ctx.fillStyle = "#b5ad8b";
        ctx.beginPath();
        leftEdge.forEach((point, index) => index ? ctx.lineTo(point.x - 10 * point.roadScale, point.y) : ctx.moveTo(point.x - 10 * point.scale / 10, point.y));
        rightEdge.slice().reverse().forEach(point => ctx.lineTo(point.x + 10 * point.roadScale, point.y));
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#343d43";
        ctx.beginPath();
        leftEdge.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
        rightEdge.slice().reverse().forEach(point => ctx.lineTo(point.x, point.y));
        ctx.closePath(); ctx.fill();
        const asphalt = ctx.createLinearGradient(0, horizon, 0, height);
        asphalt.addColorStop(0, "#555f64"); asphalt.addColorStop(1, "#202a31");
        ctx.fillStyle = asphalt;
        ctx.beginPath();
        leftEdge.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
        rightEdge.slice().reverse().forEach(point => ctx.lineTo(point.x, point.y));
        ctx.closePath(); ctx.fill();
        // Lane markings bend with the road and remain aligned to the route.
        for (let divider = 1; divider < 4; divider++) {
          ctx.beginPath();
          for (let ahead = 420; ahead >= 0; ahead -= 8) {
            const point = projectPoint(current.distance + ahead, (divider - 2) * LANE_WIDTH);
            if (ahead === 420) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y);
          }
          ctx.strokeStyle = divider === 2 ? "#e9c85e" : "rgba(245,246,235,.82)";
          ctx.lineWidth = divider === 2 ? 3 : 2;
          ctx.setLineDash(divider === 2 ? [] : [13, 15]); ctx.stroke();
        }
        ctx.setLineDash([]);
        // Small storefronts, offices and houses create a recognizable town setting.
        const buildingColors = ["#b9a58d", "#8e9eaa", "#c2b8a0", "#a7b4a0", "#9cabb8"];
        for (let mark = Math.ceil(current.distance / 130) * 130 + 70; mark < current.distance + 430; mark += 130) {
          const base = projectPoint(mark, 9.5);
          const opposite = projectPoint(mark + 18, -9.5);
          for (const [point, side] of [[base, 1], [opposite, -1]] as const) {
            if (point.forward < 0 || point.forward > 420) continue;
            const scale = point.scale;
            const w = Math.max(5, 26 * scale);
            const h = Math.max(5, 24 * scale);
            const x = point.x + side * w * .55;
            const y = point.y - h;
            ctx.fillStyle = "rgba(0,0,0,.2)";
            ctx.fillRect(x - w * .58, point.y - 2, w * 1.16, 4 * scale);
            ctx.fillStyle = buildingColors[Math.floor(mark / 130) % buildingColors.length];
            ctx.fillRect(x - w / 2, y, w, h);
            ctx.fillStyle = "#66594c";
            ctx.beginPath(); ctx.moveTo(x - w * .58, y); ctx.lineTo(x, y - h * .34); ctx.lineTo(x + w * .58, y); ctx.closePath(); ctx.fill();
            ctx.fillStyle = "#344c5d";
            ctx.fillRect(x - w * .32, y + h * .24, w * .2, h * .2);
            ctx.fillRect(x + w * .12, y + h * .24, w * .2, h * .2);
            ctx.fillStyle = "#574638";
            ctx.fillRect(x - w * .09, y + h * .62, w * .18, h * .38);
          }
        }
        // Roadside trees and utility poles add depth without obscuring the road.
        for (let mark = Math.ceil(current.distance / 52) * 52 + 24; mark < current.distance + 420; mark += 52) {
          for (const side of [-1, 1]) {
            const point = projectPoint(mark, side * 10.5);
            if (point.forward < 0 || point.forward > 420) continue;
            const scale = point.scale;
            ctx.fillStyle = "#554635"; ctx.fillRect(point.x - 2 * scale, point.y - 17 * scale, 4 * scale, 18 * scale);
            ctx.fillStyle = "#31583d"; ctx.beginPath(); ctx.arc(point.x, point.y - 22 * scale, 11 * scale, 0, Math.PI * 2); ctx.fill();
          }
        }
        // Traffic is rendered in route coordinates, so it follows bends too.
        for (const car of current.traffic) {
          const ahead = car.s - current.distance;
          if (ahead < -20 || ahead > 420) continue;
          const point = projectPoint(car.s, (car.lane - 1.5) * LANE_WIDTH);
          const w = Math.max(5, 32 * point.scale);
          const h = w * 1.55;
          ctx.fillStyle = "rgba(0,0,0,.35)";
          ctx.beginPath(); ctx.ellipse(point.x, point.y + h * .3, w * .65, h * .2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = car.color;
          ctx.beginPath(); ctx.moveTo(point.x - w * .42, point.y + h * .48); ctx.lineTo(point.x - w * .34, point.y - h * .34);
          ctx.quadraticCurveTo(point.x, point.y - h * .58, point.x + w * .34, point.y - h * .34);
          ctx.lineTo(point.x + w * .42, point.y + h * .48); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "#183044"; ctx.fillRect(point.x - w * .26, point.y - h * .2, w * .52, h * .28);
          ctx.fillStyle = "#fff0bc"; ctx.fillRect(point.x - w * .3, point.y - h * .43, w * .15, Math.max(1, h * .04));
          ctx.fillRect(point.x + w * .15, point.y - h * .43, w * .15, Math.max(1, h * .04));
          if (ahead < 175 && w > 8) {
            ctx.strokeStyle = "#58cdff"; ctx.lineWidth = 1.5; ctx.strokeRect(point.x - w * .6, point.y - h * .6, w * 1.2, h * 1.2);
            ctx.fillStyle = "#0b2234"; ctx.fillRect(point.x - w * .6, point.y - h * .9, Math.max(48, w * 1.2), 12);
            ctx.fillStyle = "#a9e8ff"; ctx.font = "8px monospace"; ctx.textAlign = "left";
            ctx.fillText("VEHICLE " + Math.round(ahead) + "m", point.x - w * .52, point.y - h * .66);
          }
        }
        // Hazards are projected onto the curved road and highlighted for perception.
        for (const hazard of hazards) {
          const ahead = hazard.s - current.distance;
          if (ahead < 0 || ahead > 420) continue;
          const point = projectPoint(hazard.s, (hazard.lane - 1.5) * LANE_WIDTH);
          const size = Math.max(3, 12 * point.scale / 7.2);
          ctx.fillStyle = "rgba(0,0,0,.28)";
          ctx.beginPath(); ctx.ellipse(point.x, point.y + size * .4, size, size * .22, 0, 0, Math.PI * 2); ctx.fill();
          if (ahead < 190 && size > 5) {
            ctx.strokeStyle = "#ffb36d"; ctx.lineWidth = 1.5;
            ctx.strokeRect(point.x - size * 1.5, point.y - size * 1.5, size * 3, size * 2.5);
            ctx.fillStyle = "#382114"; ctx.fillRect(point.x - size * 1.5, point.y - size * 2.25, Math.max(56, size * 3), 12);
            ctx.fillStyle = "#ffd1a6"; ctx.font = "8px monospace"; ctx.textAlign = "left";
            ctx.fillText("HAZARD " + Math.round(ahead) + "m", point.x - size * 1.35, point.y - size * 1.65);
          }
          if (hazard.kind === "cone") {
            ctx.fillStyle = "#f28b36"; ctx.beginPath(); ctx.moveTo(point.x, point.y - size);
            ctx.lineTo(point.x - size * .65, point.y + size * .48); ctx.lineTo(point.x + size * .65, point.y + size * .48); ctx.closePath(); ctx.fill();
          } else {
            ctx.fillStyle = "#d85b45"; ctx.fillRect(point.x - size * 1.3, point.y - size * .35, size * 2.6, size * .8);
            ctx.fillStyle = "#f4d5a0"; ctx.fillRect(point.x - size, point.y - size * .12, size * .42, size * .18);
            ctx.fillRect(point.x + size * .55, point.y - size * .12, size * .42, size * .18);
          }
        }
        // Project the next traffic signal and a speed-limit board.
        const nextSignal = signals.filter(signal => signal.s >= current.distance).sort((a, b) => a.s - b.s)[0];
        if (nextSignal && nextSignal.s - current.distance < 420) {
          const point = projectPoint(nextSignal.s, 8.5);
          ctx.strokeStyle = "#30383b"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(point.x, point.y - 38 * point.scale / 7.2); ctx.lineTo(point.x, point.y); ctx.stroke();
          ctx.fillStyle = "#20282d"; ctx.fillRect(point.x - 7, point.y - 48 * point.scale / 7.2, 14, 30);
          const lamps = [nextSignal.phase === "red" ? "#ff4d4d" : "#4a5553", nextSignal.phase === "yellow" ? "#ffd34d" : "#4a5553", nextSignal.phase === "green" ? "#45df8b" : "#4a5553"];
          lamps.forEach((color, index) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(point.x, point.y - 42 + index * 10, 3, 0, Math.PI * 2); ctx.fill(); });
        }
        const speedSign = projectPoint(current.distance + 125, 10.5);
        ctx.fillStyle = "#f8f8f2"; ctx.beginPath(); ctx.arc(speedSign.x, speedSign.y - 18, 12, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#d84d4d"; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = "#26333b"; ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center"; ctx.fillText("45", speedSign.x, speedSign.y - 15);
        // A subtle hood edge anchors the scene to a driver's eye line.
        const hood = ctx.createLinearGradient(0, height * .83, 0, height);
        hood.addColorStop(0, "rgba(16,30,43,0)"); hood.addColorStop(1, "rgba(12,22,32,.92)");
        ctx.fillStyle = hood; ctx.fillRect(0, height * .83, width, height * .17);
        ctx.fillStyle = "#f1d477"; ctx.font = "10px monospace"; ctx.textAlign = "left";
        ctx.fillText(destination === "walmart" ? "NAVIGATION  /  WALMART" : "NAVIGATION  /  H-E-B", 16, 24);
        ctx.fillStyle = "#eaf1f5"; ctx.textAlign = "right";
        ctx.fillText("SPEED LIMIT 45 MPH", width - 16, 24);
        if (current.crashed) {
          ctx.fillStyle = "#8c252ddd"; ctx.fillRect(width * .14, height * .4, width * .72, 50);
          ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "700 15px sans-serif";
          ctx.fillText("COLLISION DETECTED  ·  RESET TO CONTINUE", width / 2, height * .4 + 30);
        }
        return;
      }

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
        const x = left + lanePx * (hazard.lane + 0.5);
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
        drawCar(x, y, lanePx * 0.48, 42, car.color, false, car.lane < 2);
      }

      const egoX = left + lanePx * (current.lane + 0.5);
      drawCar(egoX, egoY, lanePx * 0.52, 50, current.crashed ? "#bd4d4d" : "#3b9be0", true);
      // Start marker and distance labels make direction obvious.
      if (current.distance < 85) {
        ctx.fillStyle = "#79d5a6"; ctx.font = "700 12px monospace"; ctx.textAlign = "center";
        ctx.fillText("START  →  ROUTE 0", width / 2, height - 18);
      }
      ctx.fillStyle = "#e5edf4"; ctx.font = "11px monospace"; ctx.textAlign = "left";
      ctx.fillText("4-LANE TWO-WAY ROAD", 14, 22);
      ctx.fillStyle = "#aab9c7"; ctx.fillText((Math.max(0, ROUTE_LENGTH - current.distance) * 3.28084).toFixed(0) + " FT TO FINISH", 14, 40);
      ctx.textAlign = "right"; ctx.fillStyle = "#9fb4c5"; ctx.fillText("← ONCOMING  |  YOUR DIRECTION →", width - 14, 22);
      if (current.crashed) {
        ctx.fillStyle = "#7b1f27cc"; ctx.fillRect(width * 0.18, height * 0.38, width * 0.64, 62);
        ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "700 18px sans-serif"; ctx.fillText("CONTACT DETECTED · RESET TO CONTINUE", width / 2, height * 0.38 + 37);
      } else if (!runningRef.current) {
        ctx.fillStyle = "#07121dcc"; ctx.fillRect(width * 0.28, height * 0.43, width * 0.44, 42);
        ctx.fillStyle = "#dceaf4"; ctx.textAlign = "center"; ctx.font = "600 13px sans-serif";
        ctx.fillText(current.distance === 0 ? "PRESS PLAY TO START FROM START" : "PREVIEW PAUSED", width / 2, height * 0.43 + 26);
      }
    };

    const tick = (timestamp: number) => {
      const dt = last ? clamp((timestamp - last) / 1000, 0, 0.05) : 0;
      last = timestamp;
      const current = stateRef.current;
      if (runningRef.current && !current.crashed && current.distance < ROUTE_LENGTH) {
        current.elapsed += dt;
        const egoLane = Math.round(current.lane);
        // During a lane change, the vehicle still occupies part of BOTH lanes.
        // Keep hazards in the source and destination lanes in view until the
        // maneuver is complete; otherwise rounding the lane position can hide
        // a hazard while the car is still physically alongside it.
        const occupiedLanes = new Set([egoLane, Math.round(current.laneTarget)]);
        const aheadHazard = hazards
          .filter(h => occupiedLanes.has(h.lane) && h.s >= current.distance)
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
        const upcomingTurn = routeTurns.find(turn => turn.s >= current.distance);
        const distanceToTurn = upcomingTurn ? upcomingTurn.s - current.distance : Infinity;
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
          // A car occupies its current lane and its reserved target lane until
          // its merge is complete. Evaluate both directions using time-gap
          // buffers, not a small fixed distance that a fast rear car can erase.
          const vehicles = current.traffic.filter(c =>
            Math.round(c.lane) === lane ||
            (c.laneTarget !== undefined && Math.round(c.laneTarget) === lane));
          const front = vehicles.filter(c => c.s >= current.distance)
            .sort((a, b) => a.s - b.s)[0];
          const rear = vehicles.filter(c => c.s < current.distance)
            .sort((a, b) => b.s - a.s)[0];
          const frontGap = front ? front.s - current.distance : Infinity;
          const rearGap = rear ? current.distance - rear.s : Infinity;
          const rearClosingSpeed = rear ? Math.max(0, rear.speed - current.speed) : 0;
          const frontClosingSpeed = front ? Math.max(0, current.speed - front.speed) : 0;
          const frontSafeGap = Math.max(requiredFrontGap, 32 + frontClosingSpeed * 2.4, current.speed * 2.0);
          const rearSafeGap = Math.max(55, 30 + rearClosingSpeed * 2.8, rear ? rear.speed * 2.2 : 0);
          const anotherMerge = vehicles.some(c =>
            c.laneTarget !== undefined && Math.round(c.laneTarget) === lane &&
            Math.abs(c.lane - c.laneTarget) > 0.08);
          const laneHasHazard = hazards.some(h => h.lane === lane &&
            h.s > current.distance - 15 && h.s - current.distance < Math.max(120, current.speed * 4));
          return !laneHasHazard && !anotherMerge &&
            frontGap > frontSafeGap && rearGap > rearSafeGap;
        };

        // Prepare for the selected route's next turn: move into the correct
        // travel lane early and reduce speed before entering the curved section.
        if (upcomingTurn && distanceToTurn < 145 && distanceToTurn > 12) {
          const turnLane = upcomingTurn.direction > 0 ? 3 : 2;
          if (egoLane !== turnLane && laneIsSafe(turnLane, Math.max(35, current.speed * 2.2))) {
            desiredLane = turnLane;
          }
          if (distanceToTurn < 105) {
            targetSpeed = Math.min(targetSpeed, 8.5);
            brake = current.speed > 8.5;
          }
        }
        const obstacleGap = aheadHazard ? aheadHazard.s - current.distance : Infinity;
        const carGap = sameLaneTraffic ? sameLaneTraffic.s - current.distance : Infinity;
        const obstacleManeuverDistance = Math.max(125, current.speed * 5.2);
        const needsObstacleAvoidance = obstacleGap < obstacleManeuverDistance;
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
        // A stopped car is not automatically a queue: it may be stranded
        // behind a road hazard. Only a red-light queue suppresses overtaking.
        const shouldQueueInLane = waitingBehindRedLight;
        // Complete an initiated lane change before evaluating another one.
        const laneChangeInProgress = Math.abs(current.lane - current.laneTarget) > 0.12;

        // Avoid weaving when adjacent lanes offer nearly identical progress.
        // Overtake only when a safe lane has a clearly larger front gap.
        if ((needsObstacleAvoidance || needsTrafficAvoidance) && !shouldQueueInLane && !laneChangeInProgress) {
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
          const bestLane = candidates.find(candidate =>
            laneIsSafe(candidate.lane, requiredGap) &&
            (needsObstacleAvoidance || candidate.frontGap > carGap + 24));
          if (bestLane !== undefined) {
            desiredLane = bestLane.lane;
          } else if (needsObstacleAvoidance) {
            // If neither adjacent lane is safe, prioritize a controlled stop
            // well before the obstacle. The conservative deceleration target
            // begins slowing earlier than the normal car-following controller.
            brake = true;
            const usableStoppingDistance = Math.max(0, obstacleGap - 18);
            targetSpeed = Math.min(targetSpeed, Math.sqrt(2 * 3.2 * usableStoppingDistance));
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
        current.laneTarget = desiredLane;
        current.lane += (current.laneTarget - current.lane) * Math.min(1, dt * 2.1);
        // Faster, responsive launch after green while preserving smooth braking.
        const acceleration = targetSpeed < current.speed ? 8.2 : 8.0;
        current.speed += clamp(targetSpeed - current.speed, -acceleration * dt, acceleration * dt);
        current.distance = Math.min(ROUTE_LENGTH, current.distance + current.speed * dt);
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
          if (direction > 0 && car.lane >= 2 && car.s < current.distance &&
            (Math.abs(car.lane - current.lane) < 0.72 ||
             Math.abs(car.lane - current.laneTarget) < 0.72)) {
            // Yield to the ego vehicle's current OR intended lane. This makes
            // rear traffic anticipate a merge instead of accelerating into its
            // blind spot and striking the ego car during the lane change.
            const egoGap = current.distance - car.s - 26;
            const egoClosingSpeed = Math.max(0, car.speed - current.speed);
            const egoSafeGap = Math.max(52, 30 + egoClosingSpeed * 2.6, car.speed * 2.1);
            const usableEgoGap = Math.max(0, egoGap - egoClosingSpeed * 1.1);
            const egoFollowSpeed = Math.sqrt(Math.max(0, 2 * 5.2 * usableEgoGap));
            const timeGapSpeed = current.speed + Math.max(0, egoGap - egoSafeGap) * 0.22;
            trafficTarget = Math.min(trafficTarget, egoFollowSpeed, timeGapSpeed);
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
          const spawnS = current.distance + (lane < 2 ? 230 + (id % 5) * 38 : 145 + (id % 5) * 34);
          const spawnLaneClear = current.traffic.every(other =>
            Math.round(other.lane) !== lane || Math.abs(other.s - spawnS) > 55);
          if (spawnLaneClear) {
            current.traffic.push({ id, lane, laneTarget: lane, s: spawnS, speed: Math.min(SPEED_LIMIT_MS, lane < 2 ? 15 + (id % 5) : 10 + (id % 7)), color: COLORS[id % COLORS.length] });
          }
          nextTrafficSpawnDistance = current.distance + 38 + (id % 3) * 16;
        }

        // At 50% route completion, add a staggered group of slower
        // same-direction vehicles to create following and overtaking interactions.
        if (!midRouteTrafficAdded && current.distance >= ROUTE_LENGTH * 0.5) {
          midRouteTrafficAdded = true;
          const surgeCars = [
            { lane: 2, offset: 155, speed: 10 },
            { lane: 2, offset: 265, speed: 13 },
            { lane: 2, offset: 385, speed: 11 },
            { lane: 2, offset: 505, speed: 14 },
            { lane: 3, offset: 195, speed: 12 },
            { lane: 3, offset: 315, speed: 10 },
            { lane: 3, offset: 435, speed: 14 },
            { lane: 3, offset: 555, speed: 12 },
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
        for (const hazard of hazards) {
          if (Math.abs(hazard.s - current.distance) < 3.2 && Math.abs(current.lane - hazard.lane) < 0.42) {
            current.crashed = true; current.collisions += 1; current.speed = 0;
          }
        }
        for (const car of current.traffic) {
          const longitudinalGap = Math.abs(car.s - current.distance);
          if (longitudinalGap < 4.8 && Math.abs(current.lane - car.lane) < 0.42) {
            current.crashed = true;
            current.collisions += 1;
            current.speed = 0;
          }
        }
        if (current.distance >= ROUTE_LENGTH) current.speed = 0;
      }
      draw();
      if (timestamp - lastTelemetry > 160) {
        lastTelemetry = timestamp;
        const progress = Math.min(100, current.distance / ROUTE_LENGTH * 100);
        const nextTurn = routeTurns.find(turn => turn.s >= current.distance);
        setHud({ speed: current.speed, distance: current.distance, lane: current.lane, signal: current.signal, collisions: current.collisions, mode: current.mode, status: current.crashed ? "COLLISION · RESET" : current.distance >= ROUTE_LENGTH ? "ARRIVED" : runningRef.current ? "DRIVING" : current.distance > 0 ? "PAUSED" : "READY AT START", turn: nextTurn ? nextTurn.label : "ARRIVE", street: nextTurn?.street ?? destination.toUpperCase(), turnDistance: nextTurn ? Math.max(0, nextTurn.s - current.distance) : 0 });
        telemetryRef.current({ speed: current.speed, progress, elapsed: current.elapsed, lane: current.lane, signal: current.signal, collisions: current.collisions, mode: controller === "intelligent" ? current.mode : "—" });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [controller, scenario, destination, resetToken]);

  return (
    <div className={"road-sim-wrap " + (viewMode === "driver" ? "cockpit-mode" : "topdown-mode")}>
      {viewMode === "driver" && <div className="driver-nav-banner"><span className="nav-turn-icon">{hud.turn === "LEFT" ? "↰" : hud.turn === "RIGHT" ? "↱" : "✓"}</span><div><small>NEXT MANEUVER · {destination === "walmart" ? "WALMART" : "H-E-B"}</small><strong>{hud.status === "ARRIVED" ? "You have arrived" : hud.turn === "ARRIVE" ? "Continue to destination" : "Turn " + hud.turn + " onto " + hud.street}</strong></div><b>{hud.status === "ARRIVED" ? "ARRIVED" : Math.round(hud.turnDistance * 3.28084) + " FT"}</b></div>}
      <div className="road-view-switch" role="group" aria-label="Simulation camera view">
        <button type="button" className={viewMode === "top" ? "active" : ""} aria-pressed={viewMode === "top"} onClick={() => setViewMode("top")}>Top view</button>
        <button type="button" className={viewMode === "driver" ? "active" : ""} aria-pressed={viewMode === "driver"} onClick={() => setViewMode("driver")}>Driver view</button>
      </div>
      <canvas ref={canvasRef} className="road-sim-canvas" aria-label={viewMode === "top" ? "Top-down four-lane autonomous driving simulation." : "Forward-facing driver camera perspective of the road."} />
      {viewMode === "driver" && <div className="cockpit-dashboard">
        <div className="cockpit-wheel"><div className="wheel-ring"><div className="wheel-hub">AV</div></div><small>STEERING</small></div>
        <div className="cockpit-gauges"><div className="gauge"><small>SPEED</small><strong>{(hud.speed * 2.236936).toFixed(0)}<em>MPH</em></strong><i><span style={{ width: Math.min(100, hud.speed / SPEED_LIMIT_MS * 100) + "%" }} /></i></div><div className="gauge"><small>GEAR</small><strong>{hud.status === "ARRIVED" ? "P" : hud.speed > .4 ? "D" : "D"}</strong><em>{hud.status === "ARRIVED" ? "PARKED" : "AUTONOMOUS"}</em></div><div className="gauge"><small>ROUTE REMAINING</small><strong>{Math.max(0, (ROUTE_LENGTH - hud.distance) * 3.28084).toFixed(0)}<em>FT</em></strong><i><span style={{ width: Math.min(100, hud.distance / ROUTE_LENGTH * 100) + "%" }} /></i></div></div>
        <div className="cockpit-assist"><small>AUTONOMY STATUS</small><strong>{hud.status === "ARRIVED" ? "ARRIVED" : hud.status === "COLLISION · RESET" ? "SAFETY STOP" : hud.mode}</strong><span>{hud.signal} SIGNAL · LANE {Math.round(hud.lane) + 1}</span></div>
      </div>}
      <div className="road-sim-hud">
        <span className="road-hud-status"><i className={hud.status === "DRIVING" ? "road-hud-dot active" : "road-hud-dot"} />{hud.status}</span>
        <span>{(hud.speed * 2.236936).toFixed(0)} mph</span>
        <span>{(hud.distance * 3.28084).toFixed(0)} / 5,280 ft</span>
        <span>LANE {Math.round(hud.lane) + 1}</span>
        <span className={hud.signal === "RED" ? "signal-red" : hud.signal === "YELLOW" ? "signal-yellow" : "signal-green"}>SIGNAL {hud.signal}</span>
        <span>DECISION {controller === "intelligent" ? hud.mode : "—"}</span><span>CONTACTS {hud.collisions}</span><span>{destination === "walmart" ? "DESTINATION WALMART" : "DESTINATION H-E-B"}</span>
      </div>
    </div>
  );
}
