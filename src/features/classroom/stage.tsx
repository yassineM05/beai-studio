"use client";

import * as React from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BOARD_PX, drawBoard } from "./board-texture";
import type { ClassroomEngine } from "./engine";
import { createRig, type AvatarRig } from "./rig";

// The 3D classroom: the avatar in front of a board, lit softly. Client only
// (loaded with next/dynamic, ssr: false). Each frame asks the engine for the
// director's frame and applies it to the rig and the board.

export type CameraShot = "wide" | "close";

const TEACHER_X = -0.55;
const BOARD = { x: 0.85, y: 1.55, z: -1.4, width: 2.4, height: 1.35 };
const SHOTS: Record<CameraShot, { position: THREE.Vector3; target: THREE.Vector3; fov: number }> = {
  wide: { position: new THREE.Vector3(0.25, 1.3, 3.6), target: new THREE.Vector3(0.2, 1.0, 0), fov: 34 },
  close: { position: new THREE.Vector3(-0.32, 1.58, 1.35), target: new THREE.Vector3(-0.5, 1.5, 0), fov: 30 },
};

export type StageStatus = { state: "loading" | "ready" | "error"; message?: string };

async function loadAvatar(fileId: string, signal: AbortSignal): Promise<THREE.Group> {
  const link = await fetch(`/api/files/${fileId}/link`, { method: "POST", signal });
  if (!link.ok) throw new Error("Lien vers l'avatar refusé.");
  const { url } = (await link.json()) as { url: string };
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Avatar introuvable.");
  const buffer = await response.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(buffer, "");
  return gltf.scene;
}

/** Eases the camera toward the chosen shot. */
class CameraController {
  private target = SHOTS.wide.target.clone();
  private position = new THREE.Vector3();

  update(camera: THREE.Camera, size: { width: number; height: number }, shot: CameraShot, delta: number) {
    const s = SHOTS[shot];
    const k = 1 - Math.exp(-delta * 3);
    const cam = camera as THREE.PerspectiveCamera;
    // Narrow screens: step back so the teacher and the board both fit.
    const narrow = shot === "wide" && size.width / size.height < 1.25 ? (1.25 * size.height) / size.width : 1;
    this.position.copy(s.position).sub(s.target).multiplyScalar(narrow).add(s.target);
    cam.position.lerp(this.position, k);
    this.target.lerp(s.target, k);
    cam.fov += (s.fov - cam.fov) * k;
    cam.updateProjectionMatrix();
    cam.lookAt(this.target);
  }
}

function CameraRig({ shot }: { shot: CameraShot }) {
  const [controller] = React.useState(() => new CameraController());
  useFrame((state, delta) => controller.update(state.camera, state.size, shot, delta));
  return null;
}

/** The board's canvas texture, redrawn only when the board changes or animates. */
class BoardSurface {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private version = -1;
  private animating = true;

  constructor() {
    this.canvas.width = BOARD_PX.width;
    this.canvas.height = BOARD_PX.height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  update(engine: ClassroomEngine, title: string) {
    const board = engine.director.board;
    if (board.version === this.version && !this.animating) return;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    this.version = board.version;
    this.animating = drawBoard(ctx, board, engine.now(), title);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}

function Board({ engine, title }: { engine: ClassroomEngine; title: string }) {
  const [surface] = React.useState(() => new BoardSurface());
  React.useEffect(() => () => surface.dispose(), [surface]);
  useFrame(() => surface.update(engine, title));

  return (
    <group position={[BOARD.x, BOARD.y, BOARD.z]}>
      {/* Wooden frame */}
      <mesh position={[0, 0, -0.03]} receiveShadow>
        <boxGeometry args={[BOARD.width + 0.12, BOARD.height + 0.12, 0.04]} />
        <meshStandardMaterial color="#7a5636" roughness={0.7} />
      </mesh>
      <mesh>
        <planeGeometry args={[BOARD.width, BOARD.height]} />
        <meshStandardMaterial map={surface.texture} roughness={0.95} metalness={0} />
      </mesh>
      {/* Chalk tray */}
      <mesh position={[0, -BOARD.height / 2 - 0.05, 0.04]} castShadow>
        <boxGeometry args={[BOARD.width * 0.9, 0.03, 0.08]} />
        <meshStandardMaterial color="#6b4a2e" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Room() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[14, 10]} />
        <meshStandardMaterial color="#b08a64" roughness={0.85} />
      </mesh>
      <mesh position={[0, 2.5, -1.6]} receiveShadow>
        <planeGeometry args={[14, 5]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.95} />
      </mesh>
      {/* Skirting board */}
      <mesh position={[0, 0.05, -1.59]}>
        <boxGeometry args={[14, 0.1, 0.02]} />
        <meshStandardMaterial color="#cfc5b4" roughness={0.9} />
      </mesh>
      {/* A desk on the side */}
      <group position={[1.75, 0, 0.35]} rotation={[0, -0.35, 0]}>
        <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.1, 0.05, 0.6]} />
          <meshStandardMaterial color="#8a6243" roughness={0.6} />
        </mesh>
        {[-0.5, 0.5].map((x) =>
          [-0.25, 0.25].map((z) => (
            <mesh key={`${x}${z}`} position={[x, 0.36, z]} castShadow>
              <boxGeometry args={[0.04, 0.72, 0.04]} />
              <meshStandardMaterial color="#5c4330" roughness={0.7} />
            </mesh>
          )),
        )}
      </group>
    </group>
  );
}

function Avatar({ engine, fileId, onStatus }: { engine: ClassroomEngine; fileId: string | null; onStatus: (s: StageStatus) => void }) {
  const [model, setModel] = React.useState<{ scene: THREE.Group; rig: AvatarRig } | null>(null);

  React.useEffect(() => {
    if (!fileId) {
      onStatus({ state: "error", message: "Avatar indisponible : les réponses restent lisibles et audibles." });
      return;
    }
    const controller = new AbortController();
    onStatus({ state: "loading" });
    loadAvatar(fileId, controller.signal)
      .then((scene) => {
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
          }
        });
        setModel({ scene, rig: createRig(scene) });
        onStatus({ state: "ready" });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        onStatus({ state: "error", message: error instanceof Error ? error.message : "Avatar illisible." });
      });
    return () => controller.abort();
  }, [fileId, onStatus]);

  useFrame(() => {
    const frame = engine.frame();
    model?.rig.apply(frame);
  });

  if (!model) return null;
  // Turned slightly toward the student (the camera).
  return <primitive object={model.scene} position={[TEACHER_X, 0, 0]} rotation={[0, 0.19, 0]} />;
}

export default function Stage({
  engine,
  avatarFileId,
  boardTitle,
  shot,
  onStatus,
}: {
  engine: ClassroomEngine;
  avatarFileId: string | null;
  boardTitle: string;
  shot: CameraShot;
  onStatus: (s: StageStatus) => void;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: SHOTS.wide.position.toArray(), fov: SHOTS.wide.fov, near: 0.05, far: 50 }}
      gl={{ antialias: true }}
      aria-label="Salle de classe en 3D"
    >
      <color attach="background" args={["#d9d2c5"]} />
      <hemisphereLight args={["#fff8ee", "#7d6a55", 0.9]} />
      <directionalLight
        position={[2.2, 4, 3]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-1}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-3, 2.5, 2]} intensity={0.5} color="#dfe8ff" />
      <CameraRig shot={shot} />
      <Room />
      <Board engine={engine} title={boardTitle} />
      <Avatar engine={engine} fileId={avatarFileId} onStatus={onStatus} />
    </Canvas>
  );
}
