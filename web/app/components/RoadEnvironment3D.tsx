"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

type CameraMode = "driver" | "top";
type Props = { cruising: boolean; cameraMode: CameraMode };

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

export default function RoadEnvironment3D({ cruising, cameraMode }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cruiseRef = useRef(cruising);
  const cameraModeRef = useRef(cameraMode);
  useEffect(() => { cruiseRef.current = cruising; }, [cruising]);
  useEffect(() => { cameraModeRef.current = cameraMode; }, [cameraMode]);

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

    const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 650);
    const topCamera = new THREE.OrthographicCamera(-30, 30, 30, -30, 0.1, 650);
    const driverLaneX = 5.4;
    camera.position.set(driverLaneX, 1.68, 8);
    camera.lookAt(driverLaneX, 1.35, -70);
    topCamera.position.set(0, 105, -80);
    topCamera.lookAt(0, 0, -80);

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
      new THREE.PlaneGeometry(14.4, 720),
      new THREE.MeshStandardMaterial({ map: asphaltMap, color: "#c4c7c8", roughness: 0.96, metalness: 0.015 })
    );
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.position.set(0, 0.015, -350);
    asphalt.receiveShadow = true;
    scene.add(asphalt);

    const grassMap = makeSurfaceTexture("#526d45", 91, "grass");
    grassMap.repeat.set(34, 48);
    const terrain = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 760),
      new THREE.MeshStandardMaterial({ map: grassMap, color: "#c3d0b4", roughness: 1 })
    );
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.set(0, -0.075, -345);
    terrain.receiveShadow = true;
    scene.add(terrain);

    const shoulderMaterial = new THREE.MeshStandardMaterial({ color: "#88877f", roughness: 0.95 });
    const shoulderGeometry = new THREE.BoxGeometry(2.1, 0.16, 720);
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(shoulderGeometry, shoulderMaterial);
      shoulder.position.set(side * 8.25, -0.005, -350);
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
    for (const x of [-7.05, 7.05]) addMarking(x, -350, 0.14, 720, lineMaterial);
    for (const x of [-3.6, 3.6]) {
      for (let z = 5; z > -710; z -= 25) addMarking(x, z, 0.12, 11, lineMaterial);
    }
    addMarking(-0.12, -350, 0.12, 720, yellowMaterial);
    addMarking(0.12, -350, 0.12, 720, yellowMaterial);

    const curbMaterial = new THREE.MeshStandardMaterial({ color: "#b8b6ad", roughness: 0.9 });
    const curbGeometry = new THREE.BoxGeometry(0.22, 0.2, 720);
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeometry, curbMaterial);
      curb.position.set(side * 9.35, 0.025, -350);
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
    for (let z = -18; z > -690; z -= 10 + rand() * 8) {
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
    for (let z = -42; z > -660; z -= 82) {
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
    for (let i = 0; i < 26; i++) {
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

    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      const viewHeight = 58;
      topCamera.left = -(viewHeight * (width / height)) / 2;
      topCamera.right = (viewHeight * (width / height)) / 2;
      topCamera.top = viewHeight / 2;
      topCamera.bottom = -viewHeight / 2;
      topCamera.updateProjectionMatrix();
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
    let traveled = 0;
    const animate = () => {
      animationFrame = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      if (cameraModeRef.current === "driver") {
        if (cruiseRef.current && traveled < 300) traveled = Math.min(300, traveled + delta * 10);
        camera.position.z = 8 - traveled;
        camera.lookAt(new THREE.Vector3(driverLaneX + Math.sin(yaw) * 34, 1.35 + pitch * 30, camera.position.z - 70));
        renderer.render(scene, camera);
      } else {
        renderer.render(scene, topCamera);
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
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} aria-label={cameraMode === "top" ? "Three-dimensional road environment viewed from an overhead top-down camera." : "Three-dimensional suburban road environment viewed from driver eye level. Drag to look around."} style={{ display: "block", width: "100%", height: "100%", touchAction: "none" }} />;
}
