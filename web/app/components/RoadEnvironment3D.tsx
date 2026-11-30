"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { DESTINATION_LABELS, SPEED_LIMIT_MPH, type Destination, type SimulationTelemetry } from "./RoadSimulation";

type CameraMode = "driver" | "surround";
type Props = { cameraMode: CameraMode; snapshot: SimulationTelemetry; destination: Destination };

function makeSurfaceTexture(base: string, seed: number, detail: "asphalt" | "grass") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create surface texture.");
  context.fillStyle = base;
  context.fillRect(0, 0, 512, 512);
  let value = seed;
  const random = () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
  const image = context.createImageData(512, 512);
  for (let i = 0; i < image.data.length; i += 4) {
    const noise = (random() - 0.5) * (detail === "asphalt" ? 34 : 22);
    const greenBias = detail === "grass" ? 12 : 0;
    image.data[i] = Math.max(0, Math.min(255, 128 + noise - greenBias));
    image.data[i + 1] = Math.max(0, Math.min(255, 128 + noise + greenBias));
    image.data[i + 2] = Math.max(0, Math.min(255, 128 + noise - greenBias));
    image.data[i + 3] = detail === "asphalt" ? 34 : 24;
  }
  const noiseCanvas = document.createElement("canvas");
  noiseCanvas.width = 512;
  noiseCanvas.height = 512;
  const noiseContext = noiseCanvas.getContext("2d");
  if (noiseContext) {
    noiseContext.putImageData(image, 0, 0);
    context.globalAlpha = detail === "asphalt" ? 0.36 : 0.18;
    context.drawImage(noiseCanvas, 0, 0);
    context.globalAlpha = 1;
  }
  if (detail === "asphalt") {
    for (let i = 0; i < 9000; i++) {
      context.fillStyle = random() > 0.5 ? "rgba(210,215,218,0.12)" : "rgba(8,12,15,0.15)";
      const size = random() * 1.5 + 0.25;
      context.fillRect(random() * 512, random() * 512, size, size);
    }
    for (let i = 0; i < 18; i++) {
      context.strokeStyle = "rgba(15,19,22,0.12)";
      context.lineWidth = random() * 1.2 + 0.3;
      context.beginPath();
      const x = random() * 512;
      context.moveTo(x, 0);
      context.lineTo(x + (random() - 0.5) * 8, 512);
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

export default function RoadEnvironment3D({ cameraMode, snapshot, destination }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraModeRef = useRef(cameraMode);
  const snapshotRef = useRef(snapshot);
  const destinationRef = useRef(destination);
  useEffect(() => { cameraModeRef.current = cameraMode; }, [cameraMode]);
  useEffect(() => { snapshotRef.current = snapshot; }, [snapshot]);
  useEffect(() => { destinationRef.current = destination; }, [destination]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    } catch {
      canvas.dataset.error = "WebGL is unavailable in this browser.";
      return;
    }

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color("#a9c7d7");
    scene.background = skyColor;
    scene.fog = new THREE.Fog(skyColor, 105, 430);

    // The surround camera preserves the original outside follow view.
    const surroundCamera = new THREE.PerspectiveCamera(72, 1, 0.1, 650);
    // The driver camera sits inside the ego vehicle and looks straight through the windshield.
    const driverCamera = new THREE.PerspectiveCamera(78, 1, 0.05, 650);
    const driverLaneX = 5.4;
    surroundCamera.position.set(driverLaneX, 1.68, 8);
    surroundCamera.lookAt(driverLaneX, 1.35, -70);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    scene.add(new THREE.HemisphereLight("#e7f2ff", "#52614a", 1.45));
    const sun = new THREE.DirectionalLight("#fff0d8", 3.1);
    sun.position.set(-42, 68, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -55;
    sun.shadow.camera.right = 55;
    sun.shadow.camera.top = 65;
    sun.shadow.camera.bottom = -65;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);

    const asphaltMap = makeSurfaceTexture("#383d40", 23, "asphalt");
    asphaltMap.repeat.set(1, 75);
    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(14.4, 1650),
      new THREE.MeshStandardMaterial({ map: asphaltMap, color: "#c4c7c8", roughness: 0.96, metalness: 0.015 })
    );
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.position.set(0, 0.015, -800);
    asphalt.receiveShadow = true;
    scene.add(asphalt);

    const grassMap = makeSurfaceTexture("#526d45", 91, "grass");
    grassMap.repeat.set(34, 48);
    const terrain = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 1700),
      new THREE.MeshStandardMaterial({ map: grassMap, color: "#c3d0b4", roughness: 1 })
    );
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.set(0, -0.075, -800);
    terrain.receiveShadow = true;
    scene.add(terrain);

    const shoulderMaterial = new THREE.MeshStandardMaterial({ color: "#88877f", roughness: 0.95 });
    const shoulderGeometry = new THREE.BoxGeometry(2.1, 0.16, 1650);
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(shoulderGeometry, shoulderMaterial);
      shoulder.position.set(side * 8.25, -0.005, -800);
      shoulder.receiveShadow = true;
      scene.add(shoulder);
    }

    const lineMaterial = new THREE.MeshStandardMaterial({ color: "#e8e6dc", roughness: 0.8 });
    const yellowMaterial = new THREE.MeshStandardMaterial({ color: "#e5bd4f", roughness: 0.82 });
    const addMarking = (x: number, z: number, width: number, length: number, material: THREE.Material) => {
      const mark = new THREE.Mesh(new THREE.BoxGeometry(width, 0.018, length), material);
      mark.position.set(x, 0.034, z);
      scene.add(mark);
    };
    for (const x of [-7.05, 7.05]) addMarking(x, -800, 0.14, 1650, lineMaterial);
    for (const x of [-3.6, 3.6]) {
      for (let z = 5; z > -1660; z -= 25) addMarking(x, z, 0.12, 11, lineMaterial);
    }
    addMarking(-0.12, -800, 0.12, 1650, yellowMaterial);
    addMarking(0.12, -800, 0.12, 1650, yellowMaterial);

    const curbMaterial = new THREE.MeshStandardMaterial({ color: "#b8b6ad", roughness: 0.9 });
    const curbGeometry = new THREE.BoxGeometry(0.22, 0.2, 1650);
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeometry, curbMaterial);
      curb.position.set(side * 9.35, 0.025, -800);
      curb.castShadow = true;
      curb.receiveShadow = true;
      scene.add(curb);
    }

    const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.28, 5.8, 9);
    const crownGeometry = new THREE.SphereGeometry(2.05, 14, 12);
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: "#62503d", roughness: 1 });
    const foliageMaterials = [
      new THREE.MeshStandardMaterial({ color: "#3f6544", roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: "#4c7049", roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: "#58794e", roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: "#385a40", roughness: 1 }),
    ];
    let seed = 171;
    const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let z = -18; z > -1660; z -= 10 + rand() * 8) {
      for (const side of [-1, 1]) {
        const group = new THREE.Group();
        group.position.set(side * (13 + rand() * 9), 0, z + (rand() - 0.5) * 8);
        group.scale.setScalar(0.72 + rand() * 0.72);
        const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
        trunk.position.y = 2.9;
        trunk.castShadow = true;
        group.add(trunk);
        for (let i = 0; i < 4; i++) {
          const crown = new THREE.Mesh(crownGeometry, foliageMaterials[Math.floor(rand() * foliageMaterials.length)]);
          crown.position.set((rand() - 0.5) * 2.2, 5 + rand() * 2.2, (rand() - 0.5) * 2.2);
          crown.scale.set(0.78 + rand() * 0.34, 0.72 + rand() * 0.42, 0.8 + rand() * 0.35);
          crown.castShadow = true;
          group.add(crown);
        }
        scene.add(group);
      }
    }

    const poleMaterial = new THREE.MeshStandardMaterial({ color: "#555b5c", roughness: 0.72, metalness: 0.28 });
    const lampMaterial = new THREE.MeshStandardMaterial({ color: "#d7d9d1", roughness: 0.45, metalness: 0.2 });
    for (let z = -42; z > -1620; z -= 82) {
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 8.4, 10), poleMaterial);
        pole.position.set(side * 10.4, 4.2, z);
        pole.castShadow = true;
        scene.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.12), poleMaterial);
        arm.position.set(side * 9.65, 8.25, z);
        scene.add(arm);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.34), lampMaterial);
        lamp.position.set(side * 8.9, 8.18, z);
        scene.add(lamp);
      }
    }

    const buildingMaterials = ["#b6b2a7", "#aaa99e", "#c0b9aa", "#929b9a"].map(
      (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.92 })
    );
    for (let i = 0; i < 52; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -90 - Math.floor(i / 2) * 43 - rand() * 18;
      const width = 9 + rand() * 15;
      const height = 5 + rand() * 11;
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, 12 + rand() * 10),
        buildingMaterials[i % buildingMaterials.length]
      );
      building.position.set(side * (34 + rand() * 22), height / 2 - 0.05, z);
      building.castShadow = true;
      building.receiveShadow = true;
      scene.add(building);
    }

    // Repeated roadside speed-limit signs keep the 3D road consistent with
    // the 2D simulation's posted limit. Signs face approaching traffic (+Z).
    const speedSignCanvas = document.createElement("canvas");
    speedSignCanvas.width = 256;
    speedSignCanvas.height = 256;
    const speedSignContext = speedSignCanvas.getContext("2d");
    if (speedSignContext) {
      speedSignContext.fillStyle = "#fffdf5";
      speedSignContext.fillRect(0, 0, 256, 256);
      speedSignContext.fillStyle = "#202830";
      speedSignContext.textAlign = "center";
      speedSignContext.font = "bold 30px Arial";
      speedSignContext.fillText("SPEED", 128, 66);
      speedSignContext.font = "bold 104px Arial";
      speedSignContext.fillText(String(SPEED_LIMIT_MPH), 128, 174);
      speedSignContext.font = "bold 25px Arial";
      speedSignContext.fillText("MPH", 128, 215);
    }
    const speedSignTexture = new THREE.CanvasTexture(speedSignCanvas);
    speedSignTexture.colorSpace = THREE.SRGBColorSpace;
    const speedSignMaterial = new THREE.MeshStandardMaterial({ map: speedSignTexture, roughness: 0.72 });
    const speedSignBackMaterial = new THREE.MeshStandardMaterial({ color: "#f8f7f0", roughness: 0.82 });
    const speedSignRimMaterial = new THREE.MeshStandardMaterial({ color: "#c93434", roughness: 0.58 });
    for (const z of [-150, -590, -1030, -1470]) {
      const sign = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 2.8, 10), new THREE.MeshStandardMaterial({ color: "#777c7e", metalness: 0.62, roughness: 0.5 }));
      pole.position.y = 1.4;
      pole.castShadow = true;
      sign.add(pole);
      const plate = new THREE.Mesh(new THREE.CircleGeometry(0.72, 40), speedSignMaterial);
      plate.position.set(0, 2.55, 0.08);
      sign.add(plate);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.075, 10, 40), speedSignRimMaterial);
      rim.position.set(0, 2.55, 0.09);
      sign.add(rim);
      const back = new THREE.Mesh(new THREE.CircleGeometry(0.72, 40), speedSignBackMaterial);
      back.position.set(0, 2.55, -0.08);
      back.rotation.y = Math.PI;
      sign.add(back);
      sign.position.set(9.7, 0, z);
      scene.add(sign);
    }

    // Destination sign is placed just beyond the simulation finish line,
    // so it stays visible from the driver's approach and at the stopping point.
    const arrivalCanvas = document.createElement("canvas");
    arrivalCanvas.width = 640;
    arrivalCanvas.height = 300;
    const arrivalContext = arrivalCanvas.getContext("2d");
    const arrivalTexture = new THREE.CanvasTexture(arrivalCanvas);
    arrivalTexture.colorSpace = THREE.SRGBColorSpace;
    const arrivalMaterial = new THREE.MeshStandardMaterial({ map: arrivalTexture, roughness: 0.72 });
    const arrivalSign = new THREE.Group();
    const arrivalPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.15, 4.1, 12),
      new THREE.MeshStandardMaterial({ color: "#687276", metalness: 0.55, roughness: 0.58 })
    );
    arrivalPole.position.y = 2.05;
    arrivalPole.castShadow = true;
    arrivalSign.add(arrivalPole);
    const arrivalBoard = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.45), arrivalMaterial);
    arrivalBoard.position.set(0, 4.05, 0.08);
    arrivalBoard.castShadow = true;
    arrivalSign.add(arrivalBoard);
    arrivalSign.position.set(10.7, 0, -1620);
    scene.add(arrivalSign);
    let lastArrivalDestination = "";
    const updateArrivalSign = () => {
      if (!arrivalContext) return;
      arrivalContext.fillStyle = "#14533e";
      arrivalContext.fillRect(0, 0, 640, 300);
      arrivalContext.strokeStyle = "#f1e7c5";
      arrivalContext.lineWidth = 12;
      arrivalContext.strokeRect(10, 10, 620, 280);
      arrivalContext.textAlign = "center";
      arrivalContext.fillStyle = "#f5d77d";
      arrivalContext.font = "bold 42px Arial";
      arrivalContext.fillText("DESTINATION REACHED", 320, 88);
      arrivalContext.fillStyle = "#ffffff";
      arrivalContext.font = "bold 43px Arial";
      arrivalContext.fillText("ARRIVED AT", 320, 155);
      arrivalContext.font = "bold 36px Arial";
      const label = DESTINATION_LABELS[destinationRef.current];
      arrivalContext.fillText(label, 320, 220, 580);
      arrivalTexture.needsUpdate = true;
    };

    const laneX = (lane: number) => (lane - 1.5) * 3.6;
    const vehicleGeometry = new THREE.BoxGeometry(1.9, 0.62, 4.35);
    const cabinGeometry = new THREE.BoxGeometry(1.48, 0.62, 2.15);
    const glassMaterial = new THREE.MeshStandardMaterial({ color: "#263d4d", roughness: 0.28, metalness: 0.12 });
    const wheelGeometry = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16);
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: "#15191c", roughness: 0.94 });
    const makeVehicle = (paint: string, isEgo = false) => {
      const group = new THREE.Group();
      const bodyMaterial = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.36, metalness: 0.48 });
      const body = new THREE.Mesh(vehicleGeometry, bodyMaterial);
      body.position.y = 0.66;
      body.castShadow = true;
      group.add(body);
      const cabinMaterial = isEgo
        ? new THREE.MeshStandardMaterial({ color: "#263d4d", transparent: true, opacity: 0.13, roughness: 0.12, metalness: 0.08, depthWrite: false })
        : glassMaterial;
      const cabin = new THREE.Mesh(cabinGeometry, cabinMaterial);
      cabin.position.set(0, 1.17, -0.12);
      cabin.castShadow = !isEgo;
      group.add(cabin);

      if (isEgo) {
        // Interior pieces are attached to the ego vehicle so the first-person camera
        // sees the dashboard and steering wheel from the driver's seat.
        const interiorMaterial = new THREE.MeshStandardMaterial({ color: "#171d23", roughness: 0.78, metalness: 0.12 });
        const trimMaterial = new THREE.MeshStandardMaterial({ color: "#343c43", roughness: 0.48, metalness: 0.35 });
        const dashboard = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.25, 0.72), interiorMaterial);
        dashboard.position.set(0, 0.99, -1.48);
        group.add(dashboard);
        const instrumentPanel = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.12, 0.24), trimMaterial);
        instrumentPanel.position.set(0, 1.15, -1.12);
        group.add(instrumentPanel);

        const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 10, 32), interiorMaterial);
        steeringWheel.position.set(0, 1.19, -0.58);
        group.add(steeringWheel);
        const steeringHub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.11, 16), trimMaterial);
        steeringHub.rotation.x = Math.PI / 2;
        steeringHub.position.set(0, 1.19, -0.58);
        group.add(steeringHub);
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.3, 0.055), trimMaterial);
        spoke.position.set(0, 1.19, -0.58);
        group.add(spoke);

        for (const side of [-1, 1]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.13), interiorMaterial);
          pillar.position.set(side * 0.79, 1.42, -1.2);
          pillar.rotation.z = side * -0.08;
          group.add(pillar);
          const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 1.45), interiorMaterial);
          sideTrim.position.set(side * 0.79, 1.23, -0.02);
          group.add(sideTrim);
        }
        const windshieldHeader = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.11, 0.13), interiorMaterial);
        windshieldHeader.position.set(0, 1.83, -1.2);
        group.add(windshieldHeader);
        const rearviewMount = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.08), trimMaterial);
        rearviewMount.position.set(0, 1.67, -1.03);
        group.add(rearviewMount);
        const rearviewMirror = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.12), trimMaterial);
        rearviewMirror.position.set(0, 1.57, -1.03);
        group.add(rearviewMirror);
      }
      for (const x of [-0.91, 0.91]) {
        for (const z of [-1.35, 1.35]) {
          const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(x, 0.38, z);
          group.add(wheel);
        }
      }
      const frontLamp = new THREE.MeshStandardMaterial({ color: "#fff1c7", emissive: "#d9bd78", emissiveIntensity: 0.55 });
      const rearLamp = new THREE.MeshStandardMaterial({ color: "#bd302a", emissive: "#8e1714", emissiveIntensity: 0.35 });
      for (const x of [-0.62, 0.62]) {
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), frontLamp);
        head.position.set(x, 0.72, -2.2);
        group.add(head);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), rearLamp);
        tail.position.set(x, 0.72, 2.2);
        group.add(tail);
      }
      if (isEgo) group.scale.setScalar(1.04);
      return group;
    };
    const egoVehicle = makeVehicle("#246da7", true);
    scene.add(egoVehicle);
    const trafficVehicles = new Map<number, THREE.Group>();
    const hazardObjects = new Map<number, THREE.Group>();
    const signalObjects = new Map<number, THREE.Group>();
    const barrierMaterial = new THREE.MeshStandardMaterial({ color: "#e5e0d4", roughness: 0.84 });
    const hazardStripeMaterial = new THREE.MeshStandardMaterial({ color: "#e66a2e", roughness: 0.75 });
    const coneMaterial = new THREE.MeshStandardMaterial({ color: "#f07832", roughness: 0.72 });
    const makeHazard = (kind: "barrier" | "cone") => {
      const group = new THREE.Group();
      if (kind === "barrier") {
        const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.85, 0.55), barrierMaterial);
        base.position.y = 0.48;
        base.castShadow = true;
        group.add(base);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.31, 0.19, 0.57), hazardStripeMaterial);
        stripe.position.y = 0.55;
        group.add(stripe);
      } else {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.95, 12), coneMaterial);
        cone.position.y = 0.5;
        cone.castShadow = true;
        group.add(cone);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.30, 0.13, 12), barrierMaterial);
        band.position.y = 0.49;
        group.add(band);
      }
      return group;
    };
    const makeSignal = () => {
      const group = new THREE.Group();
      const poleMat = new THREE.MeshStandardMaterial({ color: "#39434a", metalness: 0.55, roughness: 0.55 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.2, 10), poleMat);
      pole.position.set(8.2, 3.1, 0);
      group.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.12, 0.14), poleMat);
      arm.position.set(0, 6.15, 0);
      group.add(arm);
      for (const lane of [2, 3]) {
        // The signal faces the approaching driver (-Z); bulbs sit on its near (+Z) face.
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.8, 0.48), new THREE.MeshStandardMaterial({ color: "#171e24", roughness: 0.8 }));
        head.position.set(laneX(lane), 5.1, 0);
        group.add(head);
        const lampColors = ["#ff302b", "#ffc928", "#28ed75"];
        lampColors.forEach((color, index) => {
          const material = new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.035,
            roughness: 0.22,
            metalness: 0.02,
          });
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), material);
          lamp.position.set(laneX(lane), 5.65 - index * 0.55, 0.255);
          lamp.name = "signal-" + lane + "-" + index;
          group.add(lamp);
          const glow = new THREE.PointLight(color, 0, 10, 2);
          glow.position.copy(lamp.position);
          glow.name = "signal-glow-" + lane + "-" + index;
          group.add(glow);
        });
      }
      return group;
    };

    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      renderer.setSize(width, height, false);
      surroundCamera.aspect = width / height;
      surroundCamera.updateProjectionMatrix();
      driverCamera.aspect = width / height;
      driverCamera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let pointerDown = false;
    let pointerX = 0;
    let pointerY = 0;
    let yaw = 0;
    let pitch = -0.012;
    const onPointerDown = (event: PointerEvent) => {
      pointerDown = true;
      pointerX = event.clientX;
      pointerY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!pointerDown) return;
      yaw = THREE.MathUtils.clamp(yaw - (event.clientX - pointerX) * 0.0022, -0.72, 0.72);
      pitch = THREE.MathUtils.clamp(pitch + (event.clientY - pointerY) * 0.0014, -0.16, 0.12);
      pointerX = event.clientX;
      pointerY = event.clientY;
    };
    const onPointerUp = () => { pointerDown = false; };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    const clock = new THREE.Clock();
    let animationFrame = 0;
    const animate = () => {
      animationFrame = requestAnimationFrame(animate);
      clock.getDelta();
      const data = snapshotRef.current;
      const egoZ = -data.distance;
      if (lastArrivalDestination !== destinationRef.current) {
        updateArrivalSign();
        lastArrivalDestination = destinationRef.current;
      }
      egoVehicle.position.set(laneX(data.lane), 0, egoZ);
      egoVehicle.rotation.y = 0;
      // Driver view is a clean forward-facing POV: hide the entire ego car
      // (body, glass, dashboard and steering wheel). Keep it visible in Surround.
      egoVehicle.visible = cameraModeRef.current !== "driver";

      const activeTraffic = new Set<number>();
      for (const car of data.traffic) {
        activeTraffic.add(car.id);
        let vehicle = trafficVehicles.get(car.id);
        if (!vehicle) {
          vehicle = makeVehicle(car.color);
          trafficVehicles.set(car.id, vehicle);
          scene.add(vehicle);
        }
        vehicle.position.set(laneX(car.lane), 0, -car.s);
        vehicle.rotation.y = car.lane < 2 ? Math.PI : 0;
      }
      for (const [id, vehicle] of trafficVehicles) {
        if (!activeTraffic.has(id)) {
          scene.remove(vehicle);
          trafficVehicles.delete(id);
        }
      }

      data.hazards.forEach((hazard, index) => {
        let object = hazardObjects.get(index);
        if (!object) {
          object = makeHazard(hazard.kind);
          hazardObjects.set(index, object);
          scene.add(object);
        }
        object.position.set(laneX(hazard.lane + (hazard.lateralOffset ?? 0)), 0, -hazard.s);
      });
      for (const [index, object] of hazardObjects) {
        if (index >= data.hazards.length) {
          scene.remove(object);
          hazardObjects.delete(index);
        }
      }

      data.signals.forEach((signal, index) => {
        let object = signalObjects.get(index);
        if (!object) {
          object = makeSignal();
          signalObjects.set(index, object);
          scene.add(object);
        }
        object.position.z = -signal.s;
        // Use the phase produced by the shared 2D simulation engine.
        const active = signal.phase === "red" ? 0 : signal.phase === "yellow" ? 1 : 2;
        object.traverse((child) => {
          if (child instanceof THREE.Mesh && child.name.startsWith("signal-") && !child.name.startsWith("signal-glow-")) {
            const lampIndex = Number(child.name.split("-")[2]);
            const material = child.material as THREE.MeshStandardMaterial;
            material.emissiveIntensity = lampIndex === active ? 3.2 : 0.025;
            material.color.set(lampIndex === active ? ["#ff302b", "#ffc928", "#28ed75"][lampIndex] : "#343a40");
          }
          if (child instanceof THREE.PointLight && child.name.startsWith("signal-glow-")) {
            const lampIndex = Number(child.name.split("-")[3]);
            child.intensity = lampIndex === active ? 1.7 : 0;
          }
        });
      });

      const targetZ = egoZ;
      if (cameraModeRef.current === "driver") {
        // First-person windshield position: close to the steering wheel, with the hood kept out of frame.
        driverCamera.position.set(laneX(data.lane), 1.34, targetZ + 0.22);
        driverCamera.lookAt(new THREE.Vector3(laneX(data.lane) + Math.sin(yaw) * 28, 1.40 + pitch * 24, targetZ - 90));
        renderer.render(scene, driverCamera);
      } else {
        // Retain the former outside follow camera as the new surround view.
        surroundCamera.position.set(laneX(data.lane), 1.68, targetZ + 8);
        surroundCamera.lookAt(new THREE.Vector3(laneX(data.lane) + Math.sin(yaw) * 34, 1.35 + pitch * 30, targetZ - 70));
        renderer.render(scene, surroundCamera);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      asphaltMap.dispose();
      grassMap.dispose();
      speedSignTexture.dispose();
      arrivalTexture.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} aria-label={cameraMode === "driver" ? "First-person driver view from inside the vehicle, facing approaching road traffic and obstacles." : "Three-dimensional outside surround view following the vehicle. Drag to look around."} style={{ display: "block", width: "100%", height: "100%", touchAction: "none" }} />;
}
