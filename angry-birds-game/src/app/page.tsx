'use client';

import { useCallback, useEffect, useRef, useState } from "react";

type Vec2 = {
  x: number;
  y: number;
};

type Bird = {
  position: Vec2;
  velocity: Vec2;
  radius: number;
  launched: boolean;
  resting: boolean;
};

type Pig = {
  position: Vec2;
  radius: number;
  alive: boolean;
};

type Block = {
  position: Vec2;
  size: { width: number; height: number };
  integrity: number;
};

type GameState = {
  bird: Bird;
  pigs: Pig[];
  blocks: Block[];
  camera: Vec2;
  attempts: number;
  score: number;
  lastReset: number;
  finished: boolean;
};

type UiSnapshot = {
  score: number;
  pigsLeft: number;
  attempts: number;
  finished: boolean;
};

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 540;
const SLINGSHOT_ANCHOR: Vec2 = { x: 160, y: CANVAS_HEIGHT - 120 };
const MAX_DRAG_DISTANCE = 110;
const BIRD_RADIUS = 18;
const GRAVITY = 0.45;
const LAUNCH_POWER = 0.16;
const GROUND_HEIGHT = CANVAS_HEIGHT - 60;

function createInitialState(): GameState {
  return {
    bird: {
      position: { x: SLINGSHOT_ANCHOR.x, y: SLINGSHOT_ANCHOR.y },
      velocity: { x: 0, y: 0 },
      radius: BIRD_RADIUS,
      launched: false,
      resting: false,
    },
    pigs: [
      { position: { x: 660, y: GROUND_HEIGHT - 25 }, radius: 20, alive: true },
      { position: { x: 720, y: GROUND_HEIGHT - 70 }, radius: 20, alive: true },
      { position: { x: 780, y: GROUND_HEIGHT - 25 }, radius: 20, alive: true },
    ],
    blocks: [
      {
        position: { x: 660, y: GROUND_HEIGHT - 80 },
        size: { width: 120, height: 20 },
        integrity: 100,
      },
      {
        position: { x: 720, y: GROUND_HEIGHT - 130 },
        size: { width: 120, height: 20 },
        integrity: 100,
      },
      {
        position: { x: 720, y: GROUND_HEIGHT - 180 },
        size: { width: 20, height: 120 },
        integrity: 100,
      },
    ],
    camera: { x: 0, y: 0 },
    attempts: 3,
    score: 0,
    lastReset: Date.now(),
    finished: false,
  };
}

function distance(a: Vec2, b: Vec2) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getDragVector(pointer: Vec2) {
  const raw = {
    x: SLINGSHOT_ANCHOR.x - pointer.x,
    y: SLINGSHOT_ANCHOR.y - pointer.y,
  };
  const magnitude = Math.sqrt(raw.x * raw.x + raw.y * raw.y);
  if (magnitude === 0) {
    return raw;
  }
  const limited = clamp(magnitude, 0, MAX_DRAG_DISTANCE);
  const scale = limited / magnitude;
  return { x: raw.x * scale, y: raw.y * scale };
}

function useAnimationFrame(callback: (dt: number) => void) {
  const frameRef = useRef<number | null>(null);
  const lastRef = useRef<number>(
    typeof performance === "undefined" ? 0 : performance.now()
  );

  useEffect(() => {
    const loop = (time: number) => {
      const dt = time - lastRef.current;
      lastRef.current = time;
      callback(dt);
      frameRef.current = requestAnimationFrame(loop);
    };

    frameRef.current = requestAnimationFrame(loop);

    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, [callback]);
}

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<GameState>(createInitialState());
  const pointerRef = useRef<{
    dragging: boolean;
    point: Vec2;
  }>({ dragging: false, point: { ...SLINGSHOT_ANCHOR } });
  const [ui, setUi] = useState<UiSnapshot>({
    score: 0,
    pigsLeft: stateRef.current.pigs.length,
    attempts: stateRef.current.attempts,
    finished: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const toCanvasPoint = (evt: PointerEvent): Vec2 => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      return {
        x: (evt.clientX - rect.left) * scaleX,
        y: (evt.clientY - rect.top) * scaleY,
      };
    };

    const handlePointerDown = (evt: PointerEvent) => {
      const point = toCanvasPoint(evt);
      const { bird } = stateRef.current;
      if (bird.launched || stateRef.current.finished) return;
      if (distance(point, bird.position) <= bird.radius + 10) {
        pointerRef.current = { dragging: true, point };
        canvas.setPointerCapture(evt.pointerId);
      }
    };

    const handlePointerMove = (evt: PointerEvent) => {
      if (!pointerRef.current.dragging) return;
      const point = toCanvasPoint(evt);
      const dragVector = getDragVector(point);
      const newPos = {
        x: SLINGSHOT_ANCHOR.x - dragVector.x,
        y: SLINGSHOT_ANCHOR.y - dragVector.y,
      };
      stateRef.current.bird.position = newPos;
      pointerRef.current.point = newPos;
    };

    const handlePointerUp = (evt: PointerEvent) => {
      if (!pointerRef.current.dragging) return;
      pointerRef.current.dragging = false;
      canvas.releasePointerCapture(evt.pointerId);
      const dragVector = getDragVector(pointerRef.current.point);
      const bird = stateRef.current.bird;
      bird.velocity = {
        x: dragVector.x * LAUNCH_POWER,
        y: dragVector.y * LAUNCH_POWER,
      };
      bird.launched = true;
    };

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointerleave", handlePointerUp);

    return () => {
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointerleave", handlePointerUp);
    };
  }, []);

  const resetBird = useCallback(() => {
    const state = stateRef.current;
    const wasLaunched = state.bird.launched;
    if (wasLaunched && state.attempts <= 0) {
      return;
    }
    if (wasLaunched) {
      state.attempts = Math.max(0, state.attempts - 1);
    }
    state.bird = {
      position: { x: SLINGSHOT_ANCHOR.x, y: SLINGSHOT_ANCHOR.y },
      velocity: { x: 0, y: 0 },
      radius: BIRD_RADIUS,
      launched: false,
      resting: false,
    };
    state.lastReset = Date.now();
  }, []);

  const resetLevel = useCallback(() => {
    stateRef.current = createInitialState();
    pointerRef.current = { dragging: false, point: { ...SLINGSHOT_ANCHOR } };
    setUi({
      score: 0,
      pigsLeft: stateRef.current.pigs.length,
      attempts: stateRef.current.attempts,
      finished: false,
    });
  }, [setUi]);

  const update = useCallback(
    (deltaMs: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const state = stateRef.current;
      const dt = clamp(deltaMs / 16.666, 0.2, 3);

      updateBird(state, dt, resetBird);
      resolveCollisions(state);
      applyCamera(state);

      drawScene(ctx, state, pointerRef.current.dragging);

      const snapshot: UiSnapshot = {
        score: state.score,
        pigsLeft: state.pigs.filter((p) => p.alive).length,
        attempts: state.attempts,
        finished: state.finished,
      };

      setUi((prev) => {
        if (
          prev.score === snapshot.score &&
          prev.pigsLeft === snapshot.pigsLeft &&
          prev.attempts === snapshot.attempts &&
          prev.finished === snapshot.finished
        ) {
          return prev;
        }
        return snapshot;
      });
    },
    [resetBird]
  );

  useAnimationFrame(update);

  return (
    <div className="min-h-screen bg-sky-200 text-slate-900 flex flex-col items-center py-10 px-6">
      <div className="max-w-5xl w-full flex flex-col items-center space-y-6">
        <header className="text-center space-y-2">
          <h1 className="text-4xl font-bold text-emerald-700 drop-shadow-sm">
            Mini Angry Birds
          </h1>
          <p className="text-sm text-slate-700">
            Drag the bird, aim with the slingshot, and topple the pig defenses in
            as few shots as possible.
          </p>
        </header>
        <div className="w-full bg-white/70 backdrop-blur rounded-3xl shadow-lg p-4 md:p-6 border border-slate-200/60">
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className="w-full h-auto rounded-2xl shadow-inner cursor-crosshair bg-sky-300"
          />
          <div className="mt-4 flex flex-wrap gap-3 items-center justify-between text-sm font-medium">
            <div className="flex gap-4 items-center">
              <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700">
                Score: {ui.score}
              </span>
              <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-700">
                Pigs: {ui.pigsLeft}
              </span>
              <span className="px-3 py-1 rounded-full bg-slate-500/15 text-slate-700">
                Birds: {ui.attempts}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                className="px-4 py-2 rounded-full bg-emerald-500 text-white hover:bg-emerald-600 transition"
                onClick={resetLevel}
              >
                Restart Level
              </button>
              <button
                className="px-4 py-2 rounded-full bg-sky-500 text-white hover:bg-sky-600 transition disabled:opacity-50"
                onClick={() => {
                  if (!stateRef.current.finished && stateRef.current.attempts) {
                    resetBird();
                  }
                }}
                disabled={stateRef.current.finished || stateRef.current.attempts <= 0}
              >
                Next Bird
              </button>
            </div>
          </div>
          {ui.finished && (
            <div className="mt-4 rounded-2xl border border-emerald-300 bg-emerald-100/90 text-emerald-800 px-4 py-3 text-center font-semibold">
              All pigs eliminated! Tap Restart to play again.
            </div>
          )}
          {!ui.finished && ui.attempts <= 0 && ui.pigsLeft > 0 && (
            <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-100/90 text-amber-800 px-4 py-3 text-center font-semibold">
              Out of birds! Restart for another try.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function updateBird(
  state: GameState,
  dt: number,
  resetBird: () => void
) {
  const bird = state.bird;
  if (!bird.launched) {
    return;
  }

  if (bird.resting) {
    if (Date.now() - state.lastReset > 1200 && state.attempts > 0) {
      resetBird();
    }
    return;
  }

  bird.velocity.y += GRAVITY * dt * 1.5;
  bird.position.x += bird.velocity.x * dt * 60;
  bird.position.y += bird.velocity.y * dt * 60;

  if (bird.position.y + bird.radius >= GROUND_HEIGHT) {
    bird.position.y = GROUND_HEIGHT - bird.radius;
    bird.velocity.y *= -0.35;
    bird.velocity.x *= 0.7;
    if (Math.abs(bird.velocity.y) < 2) {
      bird.velocity.y = 0;
    }
    if (Math.abs(bird.velocity.x) < 1.2) {
      bird.velocity.x = 0;
    }
  }

  if (Math.abs(bird.velocity.x) < 0.8 && Math.abs(bird.velocity.y) < 0.8) {
    const nearGround = bird.position.y + bird.radius >= GROUND_HEIGHT - 2;
    if (nearGround) {
      bird.resting = true;
      state.lastReset = Date.now();
    }
  }

  if (
    (bird.position.x > CANVAS_WIDTH + 200 || bird.position.x < -200) &&
    state.attempts > 0
  ) {
    bird.resting = true;
    state.lastReset = Date.now();
  }
}

function resolveCollisions(state: GameState) {
  const bird = state.bird;
  if (!bird.launched) return;

  for (const pig of state.pigs) {
    if (!pig.alive) continue;
    const dist = distance(bird.position, pig.position);
    if (dist <= bird.radius + pig.radius) {
      pig.alive = false;
      state.score += 500;
      bird.velocity.x *= 0.7;
      bird.velocity.y *= 0.7;
    }
  }

  for (const block of state.blocks) {
    if (block.integrity <= 0) continue;
    if (intersectsCircleRect(bird, block)) {
      const impact = Math.abs(bird.velocity.x) + Math.abs(bird.velocity.y);
      block.integrity -= impact * 4;
      state.score += 20;
      bird.velocity.x *= -0.4;
      bird.velocity.y *= -0.4;
    }
  }

  for (const block of state.blocks) {
    if (block.integrity > 0) continue;
    const fallDamage = 40;
    for (const pig of state.pigs) {
      if (!pig.alive) continue;
      const rect = {
        left: block.position.x,
        right: block.position.x + block.size.width,
        top: block.position.y,
        bottom: block.position.y + block.size.height,
      };
      const px = clamp(pig.position.x, rect.left, rect.right);
      const py = clamp(pig.position.y, rect.top, rect.bottom);
      if (distance({ x: px, y: py }, pig.position) <= pig.radius + 2) {
        pig.alive = false;
        state.score += fallDamage;
      }
    }
  }

  state.blocks = state.blocks.map((block) =>
    block.integrity > 0 ? block : { ...block, size: { width: 0, height: 0 } }
  );

  const anyPigs = state.pigs.some((pig) => pig.alive);
  if (!anyPigs && !state.finished) {
    state.finished = true;
    state.score += 1000;
    bird.resting = true;
    bird.launched = false;
  }

}

function applyCamera(state: GameState) {
  const bird = state.bird;
  if (!bird.launched) {
    state.camera.x = 0;
    return;
  }
  const targetX = clamp(bird.position.x - 320, 0, 420);
  state.camera.x += (targetX - state.camera.x) * 0.08;
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  dragging: boolean
) {
  ctx.save();
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  gradient.addColorStop(0, "#74d4ff");
  gradient.addColorStop(1, "#ffffff");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  drawClouds(ctx);
  drawGround(ctx);

  ctx.save();
  ctx.translate(-state.camera.x, 0);

  drawSlingshot(ctx, dragging);
  drawStructures(ctx, state);
  drawPigs(ctx, state);
  drawBird(ctx, state.bird, dragging);

  ctx.restore();
  ctx.restore();
}

function drawClouds(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  const clouds = [
    { x: 120, y: 90, r: 40 },
    { x: 170, y: 100, r: 50 },
    { x: 220, y: 85, r: 35 },
    { x: 680, y: 130, r: 55 },
    { x: 780, y: 110, r: 45 },
  ];
  for (const cloud of clouds) {
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGround(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#87b64a";
  ctx.fillRect(0, GROUND_HEIGHT, CANVAS_WIDTH, CANVAS_HEIGHT - GROUND_HEIGHT);
  ctx.fillStyle = "#6a9535";
  for (let i = 0; i < CANVAS_WIDTH; i += 16) {
    ctx.fillRect(i, GROUND_HEIGHT, 12, 12);
  }
}

function drawSlingshot(ctx: CanvasRenderingContext2D, dragging: boolean) {
  ctx.fillStyle = "#8b5a2b";
  ctx.fillRect(SLINGSHOT_ANCHOR.x - 8, GROUND_HEIGHT - 160, 16, 120);

  ctx.strokeStyle = dragging ? "#d97706" : "#b45309";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(SLINGSHOT_ANCHOR.x - 20, GROUND_HEIGHT - 110);
  ctx.lineTo(SLINGSHOT_ANCHOR.x + 20, GROUND_HEIGHT - 110);
  ctx.stroke();
}

function drawStructures(ctx: CanvasRenderingContext2D, state: GameState) {
  for (const block of state.blocks) {
    if (block.size.width === 0 || block.size.height === 0) continue;
    const damageRatio = clamp(block.integrity / 100, 0, 1);
    ctx.fillStyle = `rgba(${Math.floor(220 * damageRatio)}, 180, 120, 0.9)`;
    ctx.fillRect(
      block.position.x,
      block.position.y,
      block.size.width,
      block.size.height
    );
  }
}

function drawPigs(ctx: CanvasRenderingContext2D, state: GameState) {
  for (const pig of state.pigs) {
    if (!pig.alive) continue;
    ctx.beginPath();
    ctx.fillStyle = "#7cc64f";
    ctx.strokeStyle = "#4b7a2b";
    ctx.lineWidth = 4;
    ctx.arc(pig.position.x, pig.position.y, pig.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.fillStyle = "#dcf78a";
    ctx.arc(pig.position.x - 6, pig.position.y - 5, 4, 0, Math.PI * 2);
    ctx.arc(pig.position.x + 6, pig.position.y - 5, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#4b7a2b";
    ctx.fillRect(pig.position.x - 5, pig.position.y + 2, 10, 6);
  }
}

function drawBird(
  ctx: CanvasRenderingContext2D,
  bird: Bird,
  dragging: boolean
) {
  ctx.beginPath();
  ctx.fillStyle = dragging ? "#f87171" : "#ef4444";
  ctx.strokeStyle = "#991b1b";
  ctx.lineWidth = 4;
  ctx.arc(bird.position.x, bird.position.y, bird.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#fbbf24";
  ctx.beginPath();
  ctx.moveTo(bird.position.x + bird.radius - 6, bird.position.y);
  ctx.lineTo(bird.position.x + bird.radius + 10, bird.position.y - 6);
  ctx.lineTo(bird.position.x + bird.radius + 10, bird.position.y + 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#fff7ed";
  ctx.beginPath();
  ctx.arc(bird.position.x - 6, bird.position.y - 6, 4, 0, Math.PI * 2);
  ctx.arc(bird.position.x + 6, bird.position.y - 6, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#1f2937";
  ctx.beginPath();
  ctx.arc(bird.position.x - 4, bird.position.y - 6, 2, 0, Math.PI * 2);
  ctx.arc(bird.position.x + 4, bird.position.y - 6, 2, 0, Math.PI * 2);
  ctx.fill();
}

function intersectsCircleRect(bird: Bird, block: Block) {
  const rect = {
    left: block.position.x,
    right: block.position.x + block.size.width,
    top: block.position.y,
    bottom: block.position.y + block.size.height,
  };
  const closestX = clamp(bird.position.x, rect.left, rect.right);
  const closestY = clamp(bird.position.y, rect.top, rect.bottom);
  const dx = bird.position.x - closestX;
  const dy = bird.position.y - closestY;
  return dx * dx + dy * dy <= bird.radius * bird.radius;
}
