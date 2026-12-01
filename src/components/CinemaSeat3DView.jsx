import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Compass,
  Eye,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatINR } from '../services/api';

// Compute physical auditorium 3D coordinates for every seat (Row A closest to screen -> Row H back recliner)
function computeSeatLayout(rowsConfig) {
  const rowOrderFromFront = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const rowLookup = Object.fromEntries(rowsConfig.map((r) => [r.row, r]));
  const seats = [];

  const screenZ = -12.5;
  const firstRowZ = -6.2;
  const rowPitchZ = 1.68;
  const riserStepY = 0.32;

  rowOrderFromFront.forEach((rowLetter, rowIndex) => {
    const rowDef = rowLookup[rowLetter];
    if (!rowDef) return;
    const count = rowDef.count;
    const isRecliner = rowDef.category === 'Recliner';
    const seatSpacingX = isRecliner ? 1.18 : 0.92;
    const aisleGap = 1.05;
    const halfCount = count / 2;

    const totalSpan = (count - 1) * seatSpacingX + aisleGap;
    const z = firstRowZ + rowIndex * rowPitchZ;
    const riserY = rowIndex * riserStepY;

    for (let idx = 0; idx < count; idx += 1) {
      const num = idx + 1;
      const offsetAfterAisle = idx >= halfCount ? aisleGap : 0;
      const x = -totalSpan / 2 + idx * seatSpacingX + offsetAfterAisle;
      seats.push({
        id: `${rowLetter}${num}`,
        row: rowLetter,
        rowNumber: rowIndex + 1, // 1 = Front Row A, 8 = Back Row H
        num,
        count,
        category: rowDef.category,
        x,
        y: riserY,
        z,
        eyeY: riserY + 1.24,
        screenZ,
      });
    }
  });

  return seats;
}

function describePerspective(seat) {
  if (!seat) {
    return {
      direction: 'Centre Straight-On',
      perspective: 'Balanced Sweet Spot',
      distanceLabel: 'Mid Auditorium',
    };
  }

  const ratio = (seat.num - 1) / Math.max(1, seat.count - 1);
  let direction = 'Centre Straight-On';
  if (ratio < 0.34) {
    direction = 'Left Wing · Angled Right';
  } else if (ratio > 0.66) {
    direction = 'Right Wing · Angled Left';
  }

  let perspective = 'Balanced Sweet Spot';
  let distanceLabel = 'Optimal Mid-Tier Distance';
  if (seat.rowNumber <= 2) {
    perspective = 'Front Row · Expansive Upward Angle';
    distanceLabel = 'Close Immersion (Front Tier)';
  } else if (seat.rowNumber <= 5) {
    perspective = 'Balanced Eye-Level Sweet Spot';
    distanceLabel = 'Balanced Cinema Sightline';
  } else if (seat.rowNumber <= 7) {
    perspective = 'Elevated Wide Auditorium Angle';
    distanceLabel = 'Full-Width Screen Framing';
  } else {
    perspective = 'Elevated Recliner Panorama';
    distanceLabel = 'Back Row Elevated View';
  }

  return { direction, perspective, distanceLabel };
}

function createScreenCanvasTexture(movie, showInfo) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  // Deep theatrical backdrop gradient
  const grad = ctx.createLinearGradient(0, 0, 1280, 540);
  grad.addColorStop(0, '#09090f');
  grad.addColorStop(0.5, '#1b0b12');
  grad.addColorStop(1, '#080b14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 540);

  // Subtle crimson cinema projection radial glow
  const glow = ctx.createRadialGradient(640, 260, 40, 640, 260, 520);
  glow.addColorStop(0, 'rgba(229, 9, 20, 0.35)');
  glow.addColorStop(0.55, 'rgba(229, 9, 20, 0.08)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 540);

  // Letterbox cinema aspect frame lines
  ctx.fillStyle = '#030305';
  ctx.fillRect(0, 0, 1280, 42);
  ctx.fillRect(0, 498, 1280, 42);

  // Brand top badge
  ctx.fillStyle = '#E50914';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DR BOOKINGS · DOLBY ATMOS 4K LASER PREVIEW', 640, 118);

  // Movie Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 64px sans-serif';
  const titleText = (movie?.title || 'FEATURE PRESENTATION').toUpperCase();
  ctx.fillText(titleText.slice(0, 28), 640, 240);

  // Show Metadata
  ctx.fillStyle = '#E4E4E7';
  ctx.font = '600 26px sans-serif';
  const metaLine = `${movie?.language || 'Tamil'}  ·  ${showInfo?.slot?.format || '4K 2D'}  ·  ${
    showInfo?.theatre?.name || 'Auditorium 1'
  }`;
  ctx.fillText(metaLine.slice(0, 62), 640, 312);

  // Horizon grid cue bars
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(110, 150, 1060, 225);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 20px monospace';
  ctx.fillText(
    `${showInfo?.date?.date || '02 Dec'}  ·  ${showInfo?.slot?.time || '07:15 PM'} IST`,
    640,
    435
  );

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export default function CinemaSeat3DView({
  isOpen,
  onClose,
  rows,
  selectedSeats,
  bookedSet,
  lockedSet,
  onToggleSeat,
  showInfo,
  getSeatPrice,
}) {
  const mountRef = useRef(null);
  const [activeSeatId, setActiveSeatId] = useState('');
  const [zoomFov, setZoomFov] = useState(56);
  const [webglFailed, setWebglFailed] = useState(false);

  const seatLayout = useMemo(() => computeSeatLayout(rows), [rows]);

  // Keep active camera seat synced with user selection (defaults to latest selected seat, or E6 if none)
  useEffect(() => {
    if (!isOpen) return;
    if (selectedSeats.length > 0) {
      setActiveSeatId((prev) => {
        if (prev && selectedSeats.some((s) => s.id === prev)) return prev;
        return selectedSeats[selectedSeats.length - 1].id;
      });
    } else {
      setActiveSeatId((prev) => prev || 'E6');
    }
  }, [isOpen, selectedSeats]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const activeSeat = useMemo(
    () => seatLayout.find((s) => s.id === activeSeatId) || seatLayout.find((s) => s.id === 'E6') || seatLayout[0],
    [seatLayout, activeSeatId]
  );

  const perspectiveInfo = useMemo(() => describePerspective(activeSeat), [activeSeat]);

  // Mutable refs so the 3D scene stays mounted smoothly while seats/FOV update without recreating WebGL context
  const activeSeatRef = useRef(activeSeat);
  activeSeatRef.current = activeSeat;
  const zoomFovRef = useRef(zoomFov);
  zoomFovRef.current = zoomFov;
  const selectedIdsRef = useRef(new Set());
  selectedIdsRef.current = new Set(selectedSeats.map((s) => s.id));
  const bookedSetRef = useRef(bookedSet);
  bookedSetRef.current = bookedSet;
  const lockedSetRef = useRef(lockedSet);
  lockedSetRef.current = lockedSet;
  const onToggleSeatRef = useRef(onToggleSeat);
  onToggleSeatRef.current = onToggleSeat;

  const sceneApiRef = useRef({
    refreshMaterials: () => {},
    snapToSeat: () => {},
    requestRender: () => {},
  });

  // Update seat colors whenever selections/locks change
  useEffect(() => {
    sceneApiRef.current.refreshMaterials();
    sceneApiRef.current.requestRender();
  }, [selectedSeats, bookedSet, lockedSet, activeSeatId]);

  // Trigger camera transition when active seat or zoom changes
  useEffect(() => {
    sceneApiRef.current.snapToSeat(false);
    sceneApiRef.current.requestRender();
  }, [activeSeatId, zoomFov]);

  useEffect(() => {
    if (!isOpen || !mountRef.current) return undefined;
    const container = mountRef.current;

    // WebGL availability & software renderer check
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') ||
      probeCanvas.getContext('webgl') ||
      probeCanvas.getContext('experimental-webgl');
    if (!gl) {
      setWebglFailed(true);
      return undefined;
    }

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    setWebglFailed(false);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07070b');
    scene.fog = new THREE.Fog('#07070b', 18, 38);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(zoomFovRef.current, width / height, 0.1, 80);

    // Lighting: warm auditorium ceiling glow + subtle screen bounce light
    const hemi = new THREE.HemisphereLight(0xfef2f2, 0x18181b, 0.52);
    scene.add(hemi);

    const screenBounce = new THREE.PointLight(0xff4d5a, 3.2, 26, 1.4);
    screenBounce.position.set(0, 3.8, -10.4);
    scene.add(screenBounce);

    const ceilingLightFront = new THREE.PointLight(0xffedd5, 1.6, 22, 1.8);
    ceilingLightFront.position.set(0, 7.6, -2);
    scene.add(ceilingLightFront);

    const ceilingLightBack = new THREE.PointLight(0xfed7aa, 1.4, 22, 1.8);
    ceilingLightBack.position.set(0, 8.2, 5.5);
    scene.add(ceilingLightBack);

    // 1. Auditorium Room Shell (walls, dark carpet floor, coffered ceiling)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x131318,
      roughness: 0.9,
      metalness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x22222b,
      roughness: 0.6,
      metalness: 0.3,
    });
    const carpetMat = new THREE.MeshStandardMaterial({
      color: 0x191216,
      roughness: 0.95,
      metalness: 0.02,
    });

    // Main floor slab
    const baseFloor = new THREE.Mesh(new THREE.PlaneGeometry(24, 30), carpetMat);
    baseFloor.rotation.x = -Math.PI / 2;
    baseFloor.position.set(0, -0.1, -1.5);
    baseFloor.receiveShadow = true;
    scene.add(baseFloor);

    // Left, right, back, ceiling
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 11, 30), wallMat);
    leftWall.position.set(-10.2, 4.8, -1.5);
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 11, 30), wallMat);
    rightWall.position.set(10.2, 4.8, -1.5);
    scene.add(rightWall);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(21, 11, 0.4), wallMat);
    backWall.position.set(0, 4.8, 11.2);
    scene.add(backWall);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(21, 0.4, 30), wallMat);
    ceiling.position.set(0, 9.6, -1.5);
    scene.add(ceiling);

    // Acoustic wall ribs + warm amber wall sconces
    const sconceMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    for (let z = -8; z <= 8; z += 4) {
      const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 8.2, 0.45), trimMat);
      ribL.position.set(-9.9, 4.3, z);
      scene.add(ribL);

      const ribR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 8.2, 0.45), trimMat);
      ribR.position.set(9.9, 4.3, z);
      scene.add(ribR);

      const sconceL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.16), sconceMat);
      sconceL.position.set(-9.76, 4.4, z);
      scene.add(sconceL);

      const sconceR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.16), sconceMat);
      sconceR.position.set(9.76, 4.4, z);
      scene.add(sconceR);
    }

    // 2. Curved Cinema Screen + Stage + Proscenium Masking
    const screenTex = createScreenCanvasTexture(showInfo?.movie, showInfo);
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: screenTex,
      emissiveIntensity: 0.72,
      roughness: 0.35,
      metalness: 0.05,
    });
    // Cylindrical arc segment facing toward the audience
    const screenRadius = 26;
    const screenArc = 0.62;
    const screenGeo = new THREE.CylinderGeometry(
      screenRadius,
      screenRadius,
      6.4,
      48,
      1,
      true,
      Math.PI - screenArc / 2,
      screenArc
    );
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 4.1, 13.5);
    scene.add(screenMesh);

    // Stage apron below screen
    const stageMesh = new THREE.Mesh(
      new THREE.BoxGeometry(17.5, 0.75, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x0f0f13, roughness: 0.85 })
    );
    stageMesh.position.set(0, 0.28, -11.4);
    scene.add(stageMesh);

    // Crimson stage edge LED strip
    const stageLedMat = new THREE.MeshStandardMaterial({
      color: 0xe50914,
      emissive: 0xe50914,
      emissiveIntensity: 1.4,
    });
    const stageLed = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.05, 0.06), stageLedMat);
    stageLed.position.set(0, 0.66, -10.3);
    scene.add(stageLed);

    // Side screen velvet curtains
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0x2b080c,
      roughness: 0.9,
      metalness: 0.05,
    });
    const curtainL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.2, 0.6), curtainMat);
    curtainL.position.set(-8.6, 4.1, -11.8);
    scene.add(curtainL);
    const curtainR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.2, 0.6), curtainMat);
    curtainR.position.set(8.6, 4.1, -11.8);
    scene.add(curtainR);

    // 3. Raked Risers & Center Aisle Strip Lighting
    const aisleLightMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xe50914,
      emissiveIntensity: 1.2,
    });
    const riserMat = new THREE.MeshStandardMaterial({ color: 0x18151a, roughness: 0.9 });
    const rowOrderFromFront = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    rowOrderFromFront.forEach((_, idx) => {
      const y = idx * 0.32;
      const z = -6.2 + idx * 1.68;
      const riser = new THREE.Mesh(new THREE.BoxGeometry(18.5, 0.32 + y, 1.72), riserMat);
      riser.position.set(0, (y - 0.16) / 2, z);
      riser.receiveShadow = true;
      scene.add(riser);

      // Center aisle twin LED guide markers
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.9), aisleLightMat);
      stripL.position.set(-0.46, y + 0.02, z);
      scene.add(stripL);
      const stripR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.9), aisleLightMat);
      stripR.position.set(0.46, y + 0.02, z);
      scene.add(stripR);
    });

    // 4. Composite Multi-Part Cinema Seats (Interactive Raycast Targets)
    const seatMaterials = {
      available: new THREE.MeshStandardMaterial({ color: 0x2c2e38, roughness: 0.72, metalness: 0.08 }),
      reclinerAvail: new THREE.MeshStandardMaterial({ color: 0x3b2c38, roughness: 0.62, metalness: 0.12 }),
      selected: new THREE.MeshStandardMaterial({
        color: 0xe50914,
        emissive: 0x6b050b,
        emissiveIntensity: 0.65,
        roughness: 0.45,
      }),
      activeEye: new THREE.MeshStandardMaterial({
        color: 0xff2a38,
        emissive: 0xe50914,
        emissiveIntensity: 0.95,
        roughness: 0.35,
      }),
      booked: new THREE.MeshStandardMaterial({ color: 0x16161b, roughness: 0.92, metalness: 0.02 }),
      locked: new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.68, metalness: 0.1 }),
      armrest: new THREE.MeshStandardMaterial({ color: 0x0f0f12, roughness: 0.5, metalness: 0.35 }),
    };

    const seatPadGeo = new THREE.BoxGeometry(0.56, 0.14, 0.54);
    const seatBackGeo = new THREE.BoxGeometry(0.56, 0.68, 0.14);
    const reclinerBackGeo = new THREE.BoxGeometry(0.68, 0.78, 0.18);
    const armGeo = new THREE.BoxGeometry(0.08, 0.24, 0.5);
    const plinthGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);

    const interactiveMeshes = [];
    const seatRecords = [];

    seatLayout.forEach((seat) => {
      const group = new THREE.Group();
      group.position.set(seat.x, seat.y, seat.z);

      const isRecliner = seat.category === 'Recliner';
      const plinth = new THREE.Mesh(plinthGeo, seatMaterials.armrest);
      plinth.position.set(0, 0.16, 0);
      group.add(plinth);

      const pad = new THREE.Mesh(seatPadGeo, seatMaterials.available);
      pad.position.set(0, 0.36, -0.04);
      pad.userData = { seatId: seat.id, category: seat.category };
      group.add(pad);

      const back = new THREE.Mesh(
        isRecliner ? reclinerBackGeo : seatBackGeo,
        seatMaterials.available
      );
      back.position.set(0, 0.72, 0.2);
      back.rotation.x = isRecliner ? 0.18 : 0.08;
      back.userData = { seatId: seat.id, category: seat.category };
      group.add(back);

      const armOffset = isRecliner ? 0.38 : 0.32;
      const armL = new THREE.Mesh(armGeo, seatMaterials.armrest);
      armL.position.set(-armOffset, 0.52, -0.02);
      group.add(armL);

      const armR = new THREE.Mesh(armGeo, seatMaterials.armrest);
      armR.position.set(armOffset, 0.52, -0.02);
      group.add(armR);

      scene.add(group);
      interactiveMeshes.push(pad, back);
      seatRecords.push({ seat, pad, back, group });
    });

    // Subtle floating glow marker above the currently previewed eye seat
    const markerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.025, 10, 28),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xfbbf24,
        emissiveIntensity: 1.4,
      })
    );
    markerRing.rotation.x = Math.PI / 2;
    scene.add(markerRing);

    const refreshMaterials = () => {
      const sel = selectedIdsRef.current;
      const bkd = bookedSetRef.current;
      const lkd = lockedSetRef.current;
      const activeId = activeSeatRef.current?.id;

      seatRecords.forEach(({ seat, pad, back }) => {
        let mat =
          seat.category === 'Recliner' ? seatMaterials.reclinerAvail : seatMaterials.available;
        if (bkd.has(seat.id)) mat = seatMaterials.booked;
        else if (lkd.has(seat.id)) mat = seatMaterials.locked;
        else if (seat.id === activeId && sel.has(seat.id)) mat = seatMaterials.activeEye;
        else if (sel.has(seat.id)) mat = seatMaterials.selected;
        else if (seat.id === activeId) mat = seatMaterials.activeEye;

        pad.material = mat;
        back.material = mat;
      });

      if (activeSeatRef.current) {
        markerRing.position.set(
          activeSeatRef.current.x,
          activeSeatRef.current.y + 0.05,
          activeSeatRef.current.z
        );
      }
    };

    // OrbitControls centered on a forward look-vector so dragging rotates the viewer's head/perspective naturally
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.0;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.minPolarAngle = Math.PI * 0.24;

    const desiredPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    let transitioning = false;

    const computeEyeFraming = (seat) => {
      const s = seat || activeSeatRef.current;
      if (!s) return;
      // Eye position slightly forward of backrest so user looks over front rows toward screen
      desiredPos.set(s.x, s.eyeY, s.z - 0.14);
      // Aim toward screen center; slightly tilted up for front rows, balanced for mid/back
      const lookY = s.rowNumber <= 2 ? 4.35 : s.rowNumber <= 5 ? 3.85 : 3.55;
      desiredTarget.set(s.x * 0.18, lookY, -10.5);
    };

    const snapToSeat = (immediate = false) => {
      computeEyeFraming(activeSeatRef.current);
      if (immediate) {
        camera.position.copy(desiredPos);
        controls.target.copy(desiredTarget);
        camera.fov = zoomFovRef.current;
        camera.updateProjectionMatrix();
        controls.update();
        transitioning = false;
      } else {
        transitioning = true;
      }
    };

    refreshMaterials();
    snapToSeat(true);

    // Coalesced render loop (renders smoothly during camera damping, transitions, or controls drag)
    let rafId = 0;
    let renderNeeded = true;
    let lastTime = performance.now();

    const requestRender = () => {
      renderNeeded = true;
    };

    controls.addEventListener('change', requestRender);

    sceneApiRef.current = {
      refreshMaterials,
      snapToSeat,
      requestRender,
    };

    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      let moving = false;
      if (transitioning) {
        const lambda = 7.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredPos.z, lambda, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.z, lambda, dt);

        if (
          camera.position.distanceTo(desiredPos) < 0.015 &&
          controls.target.distanceTo(desiredTarget) < 0.015
        ) {
          camera.position.copy(desiredPos);
          controls.target.copy(desiredTarget);
          transitioning = false;
        }
        moving = true;
      }

      if (Math.abs(camera.fov - zoomFovRef.current) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, zoomFovRef.current, 10, dt);
        camera.updateProjectionMatrix();
        moving = true;
      }

      const controlsChanged = controls.update();
      if (renderNeeded || moving || controlsChanged) {
        renderer.render(scene, camera);
        renderNeeded = false;
      }
    };
    rafId = requestAnimationFrame(tick);

    // Raycast click to select/switch seats directly in 3D (only when pointer didn't drag)
    const raycaster = new THREE.Raycaster();
    const pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e) => {
      transitioning = false; // Allow user orbit immediately without fighting transition
      pointerDownPos.x = e.clientX;
      pointerDownPos.y = e.clientY;
    };

    const handlePointerUp = (e) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return; // Ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const { seatId, category } = hits[0].object.userData || {};
        if (!seatId) return;
        if (bookedSetRef.current.has(seatId) || lockedSetRef.current.has(seatId)) return;
        setActiveSeatId(seatId);
        onToggleSeatRef.current(seatId, category);
      }
    };

    // Mouse wheel zooms FOV smoothly instead of flying camera out of the auditorium
    const handleWheel = (e) => {
      e.preventDefault();
      setZoomFov((prev) => Math.min(78, Math.max(34, prev + (e.deltaY > 0 ? 3 : -3))));
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('wheel', handleWheel, { passive: false });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 320);
        const h = Math.max(entry.contentRect.height, 320);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('wheel', handleWheel);
      controls.dispose();
      screenTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      renderer.dispose();
    };
  }, [isOpen, seatLayout, showInfo]);

  if (!isOpen) return null;

  const handleResetView = () => {
    setZoomFov(56);
    sceneApiRef.current.snapToSeat(false);
    sceneApiRef.current.requestRender();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#07070A] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive 3D Cinema Seat View"
    >
      {/* Top Bar HUD (solid contrast, no backdrop-blur over WebGL canvas) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-[#101014] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded bg-[#E50914] px-2.5 py-1 text-[11px] font-bold tracking-wide text-white">
            <Eye className="h-3.5 w-3.5" />
            <span>3D SEAT VIEW</span>
          </span>
          <div>
            <h2 className="font-display text-sm font-bold text-white sm:text-base">
              {showInfo?.movie?.title} · {showInfo?.theatre?.name}
            </h2>
            <p className="text-[11px] text-zinc-400">
              {showInfo?.screenName} · {showInfo?.slot?.time} IST · Drag to rotate, scroll or use
              zoom buttons, click any seat to switch
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:border-[#E50914] hover:bg-zinc-800"
        >
          <X className="h-4 w-4 text-[#E50914]" />
          <span>Close Preview</span>
        </button>
      </div>

      {/* Main 3D Stage + Right Perspective Drawer */}
      <div className="relative flex flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Canvas Viewport */}
        <div className="relative flex-1 bg-[#07070B]">
          {webglFailed ? (
            /* 2D Auditorium Perspective Fallback when WebGL is unavailable */
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-[#121216] p-6">
                <p className="text-xs font-semibold text-[#E50914]">
                  2D SIGHTLINE PERSPECTIVE FALLBACK
                </p>
                <div
                  className="mx-auto mt-4 flex items-center justify-center rounded-lg border-2 border-[#E50914]/70 bg-gradient-to-b from-red-950/50 to-zinc-950 font-display font-bold tracking-wide text-white transition-all"
                  style={{
                    width: `${Math.max(58, 98 - (activeSeat?.rowNumber || 5) * 5)}%`,
                    height: `${Math.max(96, 175 - (activeSeat?.rowNumber || 5) * 9)}px`,
                    transform: `perspective(600px) rotateY(${
                      ((activeSeat?.num || 6) - (activeSeat?.count || 12) / 2) * -1.8
                    }deg)`,
                  }}
                >
                  {showInfo?.movie?.title} · {showInfo?.slot?.format}
                </div>
                <p className="mt-4 text-xs text-zinc-400">
                  Simulated screen scale &amp; angle from Seat {activeSeat?.id} (Row {activeSeat?.row}).
                </p>
              </div>
            </div>
          ) : (
            <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
          )}

          {/* Camera Zoom & Reset Controls (bottom-left of canvas) */}
          <div className="absolute bottom-4 left-4 flex items-center gap-2 rounded-lg border border-zinc-800 bg-[#121216] p-1.5 shadow-xl">
            <button
              type="button"
              onClick={() => setZoomFov((f) => Math.max(34, f - 6))}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              title="Zoom In"
            >
              <ZoomIn className="h-3.5 w-3.5 text-[#E50914]" />
              <span>Zoom In</span>
            </button>
            <button
              type="button"
              onClick={() => setZoomFov((f) => Math.min(78, f + 6))}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              title="Zoom Out"
            >
              <ZoomOut className="h-3.5 w-3.5 text-[#E50914]" />
              <span>Zoom Out</span>
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex cursor-pointer items-center gap-1 rounded border-l border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              title="Reset to Eye Level"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset View</span>
            </button>
          </div>
        </div>

        {/* Live Perspective HUD & Interactive Seat Switcher Sidebar */}
        <aside className="w-full shrink-0 overflow-y-auto border-t border-zinc-800 bg-[#101014] p-4 lg:w-88 lg:border-l lg:border-t-0">
          {/* Active Seat Telemetry */}
          <div className="rounded-xl border border-zinc-800 bg-[#16161B] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#E50914]">VIEWING FROM SEAT</span>
              <span className="font-mono text-xs text-zinc-400">
                {activeSeat ? formatINR(getSeatPrice(activeSeat.category)) : ''}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-mono text-3xl font-bold text-white">{activeSeat?.id}</span>
              <span className="text-xs font-medium text-zinc-300">
                Row {activeSeat?.row} (Row {activeSeat?.rowNumber} of 8) · {activeSeat?.category}
              </span>
            </div>

            <dl className="mt-4 space-y-2 border-t border-zinc-800 pt-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-zinc-400">
                  <Compass className="h-3.5 w-3.5 text-[#E50914]" />
                  <span>Screen Direction</span>
                </dt>
                <dd className="font-medium text-white">{perspectiveInfo.direction}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-zinc-400">
                  <Sparkles className="h-3.5 w-3.5 text-[#E50914]" />
                  <span>Viewing Perspective</span>
                </dt>
                <dd className="text-right font-medium text-zinc-200">
                  {perspectiveInfo.perspective}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-zinc-400">
                  {zoomFov < 50 ? (
                    <Maximize2 className="h-3.5 w-3.5 text-[#E50914]" />
                  ) : (
                    <Minimize2 className="h-3.5 w-3.5 text-[#E50914]" />
                  )}
                  <span>Camera Lens</span>
                </dt>
                <dd className="font-mono text-zinc-300">{Math.round(zoomFov)}° FOV</dd>
              </div>
            </dl>
          </div>

          {/* Selected Seats Quick Camera Switcher */}
          <div className="mt-4">
            <h3 className="text-xs font-semibold text-zinc-200">
              Your Selected Seats ({selectedSeats.length}/8)
            </h3>
            {selectedSeats.length === 0 ? (
              <p className="mt-1.5 text-[11px] text-zinc-400">
                Previewing recommended center seat E6. Click any available seat in 3D or below to
                select and view from it.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedSeats.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveSeatId(s.id)}
                    className={`cursor-pointer rounded px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                      activeSeat?.id === s.id
                        ? 'bg-[#E50914] text-white'
                        : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-[#E50914]'
                    }`}
                  >
                    {s.id}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Mini Seat Selector Inside 3D Drawer (change or preview seats effortlessly) */}
          <div className="mt-5 border-t border-zinc-800 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-200">Change or Preview Seats</h3>
              <span className="text-[10px] text-zinc-500">Click seat to jump &amp; toggle</span>
            </div>
            <div className="space-y-1.5">
              {rows.map((rowObj) => (
                <div key={rowObj.row} className="flex items-center gap-1.5">
                  <span className="w-4 font-mono text-[10px] font-semibold text-zinc-500">
                    {rowObj.row}
                  </span>
                  <div className="flex flex-1 flex-wrap gap-1">
                    {Array.from({ length: rowObj.count }, (_, idx) => {
                      const seatId = `${rowObj.row}${idx + 1}`;
                      const isBooked = bookedSet.has(seatId);
                      const isLocked = lockedSet.has(seatId);
                      const isSelected = selectedSeats.some((s) => s.id === seatId);
                      const isActiveEye = activeSeat?.id === seatId;
                      return (
                        <button
                          key={seatId}
                          type="button"
                          disabled={isBooked || isLocked}
                          onClick={() => {
                            setActiveSeatId(seatId);
                            onToggleSeat(seatId, rowObj.category);
                          }}
                          title={`${seatId} · ${rowObj.category}`}
                          className={`h-5 w-5 rounded font-mono text-[9px] transition-colors ${
                            isBooked
                              ? 'cursor-not-allowed bg-zinc-800 text-zinc-600'
                              : isLocked
                              ? 'cursor-not-allowed bg-amber-900/50 text-amber-300'
                              : isSelected
                              ? `cursor-pointer bg-[#E50914] font-bold text-white ${
                                  isActiveEye ? 'ring-2 ring-white' : ''
                                }`
                              : isActiveEye
                              ? 'cursor-pointer border border-white bg-zinc-800 text-white'
                              : 'cursor-pointer border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-[#E50914]'
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-center font-mono text-[10px] tracking-widest text-zinc-500">
              ▲ SCREEN DIRECTION ▲
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
