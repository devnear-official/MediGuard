/**
 * The MediBox assistant "face" — drawn with the 2D canvas API so the exact same
 * drawing is used on the 3D box's display (as a texture) and in flat UI demos.
 * Shapes follow the concept sheet: dome eyes + bowl smile in cyan on black.
 */
export type Face =
  | "happy" | "reminder" | "low" | "sleep" | "thanks" // expression sheet
  | "clock"                                          // 08:00 Take Medicine
  | "scan" | "count" | "done";                       // verification flow

export const FACE_ASPECT = 101 / 35; // screen window of the CAD model (mm)
export const CYAN = "#47f1ff";

export type LedKey = "green" | "blue" | "yellow" | "red" | "purple";
export const LED: Record<LedKey, { hex: string; label: string; meaning: string }> = {
  green: { hex: "#43e871", label: "Green", meaning: "System normal" },
  blue: { hex: "#3aa0ff", label: "Blue", meaning: "Device active" },
  yellow: { hex: "#ffc933", label: "Yellow", meaning: "Reminder / alert" },
  red: { hex: "#ff4d4d", label: "Red", meaning: "Low / error" },
  purple: { hex: "#b26bff", label: "Purple", meaning: "Charging" },
};

const FONT = `ui-sans-serif, "Inter", "Segoe UI", system-ui, sans-serif`;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const blink = (t: number) => {
  const p = t % 4.6;
  return p > 4.4 ? 1 - Math.sin(((p - 4.4) / 0.2) * Math.PI) * 0.92 : 1;
};

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.8, y - s * 1.2, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.8, y - s * 1.2, x + s * 1.5, y - s * 0.1, x, y + s * 0.9);
  ctx.closePath();
  ctx.fill();
}

export function drawFace(ctx: CanvasRenderingContext2D, W: number, H: number, face: Face, t: number, purple = false) {
  const u = H / 350; // design unit
  const col = purple ? "#c58bff" : CYAN;

  ctx.clearRect(0, 0, W, H);
  // glass: near-black with a faint vertical sheen
  roundRect(ctx, 0, 0, W, H, 54 * u);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0b1118");
  g.addColorStop(1, "#04070a");
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  roundRect(ctx, 0, 0, W, H, 54 * u);
  ctx.clip();

  const cx = W / 2;
  const ex = 165 * u; // eye offset
  const bob = Math.sin(t * 1.6) * 3 * u;
  ctx.fillStyle = col;
  ctx.strokeStyle = col;
  ctx.shadowColor = col;
  ctx.shadowBlur = 26 * u;
  ctx.lineCap = "round";

  const dome = (x: number, y: number, r: number, k = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, k);
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  const bowl = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
  };

  switch (face) {
    case "happy": {
      const k = blink(t);
      dome(cx - ex, 150 * u + bob, 64 * u, k);
      dome(cx + ex, 150 * u + bob, 64 * u, k);
      bowl(cx, 238 * u + bob, 52 * u);
      break;
    }
    case "reminder": {
      const w = Math.sin(t * 7) * 6 * u;
      ctx.lineWidth = 24 * u;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + s * ex, 162 * u + w * s * 0.3, 52 * u, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
      bowl(cx, 232 * u + bob, 56 * u);
      break;
    }
    case "low": {
      const k = blink(t);
      ctx.lineWidth = 22 * u;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + s * ex, 168 * u + bob, 42 * u * (0.5 + 0.5 * k), Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      }
      // tear
      const ty = 214 * u + ((t * 40 * u) % (60 * u));
      ctx.globalAlpha = 1 - ((ty - 214 * u) / (60 * u)) * 0.9;
      ctx.beginPath();
      ctx.arc(cx - ex - 30 * u, ty, 9 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 18 * u;
      ctx.beginPath();
      ctx.arc(cx, 292 * u + bob, 44 * u, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      break;
    }
    case "sleep": {
      ctx.lineWidth = 20 * u;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + s * ex, 150 * u, 40 * u, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, 240 * u, 15 * u + Math.sin(t * 1.4) * 4 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `700 ${46 * u}px ${FONT}`;
      for (let i = 0; i < 2; i++) {
        const p = ((t * 0.5 + i * 0.5) % 1);
        ctx.globalAlpha = Math.sin(p * Math.PI);
        ctx.fillText("z", cx + (ex + 90 * u) + p * 30 * u + i * 26 * u, 110 * u - p * 50 * u);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "thanks": {
      const s = 46 * u * (1 + Math.sin(t * 5) * 0.07);
      heart(ctx, cx - ex, 150 * u, s);
      heart(ctx, cx + ex, 150 * u, s);
      bowl(cx, 240 * u + bob, 44 * u);
      break;
    }
    case "clock": {
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff";
      ctx.textBaseline = "alphabetic";
      ctx.font = `600 ${138 * u}px ${FONT}`;
      ctx.fillText("08:00", 70 * u, 168 * u);
      const tw = ctx.measureText("08:00").width;
      ctx.font = `500 ${42 * u}px ${FONT}`;
      ctx.fillText("AM", 70 * u + tw + 14 * u, 112 * u);
      ctx.font = `500 ${44 * u}px ${FONT}`;
      ctx.fillStyle = "#e9eef2";
      ctx.fillText("Take Medicine", 74 * u, 234 * u);
      ctx.font = `400 ${32 * u}px ${FONT}`;
      ctx.fillStyle = "#aab6c0";
      ctx.fillText("Paracetamol · 1 Tablet", 74 * u, 290 * u);
      // bell
      ctx.save();
      ctx.translate(W - 120 * u, 112 * u);
      ctx.rotate(Math.sin(t * 9) * 0.22 * (Math.sin(t * 2) > 0 ? 1 : 0.2));
      ctx.fillStyle = "#ffb52e";
      ctx.shadowColor = "#ffb52e";
      ctx.shadowBlur = 18 * u;
      ctx.beginPath();
      ctx.moveTo(-34 * u, 26 * u);
      ctx.bezierCurveTo(-30 * u, 8 * u, -26 * u, -34 * u, 0, -36 * u);
      ctx.bezierCurveTo(26 * u, -34 * u, 30 * u, 8 * u, 34 * u, 26 * u);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 36 * u, 9 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case "scan": {
      ctx.shadowBlur = 0;
      ctx.fillStyle = col;
      ctx.font = `600 ${30 * u}px ${FONT}`;
      ctx.fillText("VERIFYING", 64 * u, 66 * u);
      ctx.fillStyle = "#8da0ad";
      ctx.font = `400 ${28 * u}px ${FONT}`;
      ctx.fillText("Reading the strip…", W - 330 * u, 66 * u);
      // 2 x 5 blister pockets
      for (let r = 0; r < 2; r++)
        for (let c = 0; c < 5; c++) {
          ctx.beginPath();
          ctx.arc(cx - 240 * u + c * 120 * u, 150 * u + r * 100 * u, 34 * u, 0, Math.PI * 2);
          ctx.lineWidth = 5 * u;
          ctx.strokeStyle = "#3b5666";
          ctx.stroke();
          ctx.fillStyle = "#16303d";
          ctx.fill();
        }
      const p = (t * 0.55) % 1;
      const lx = 70 * u + p * (W - 140 * u);
      const lg = ctx.createLinearGradient(lx - 80 * u, 0, lx, 0);
      lg.addColorStop(0, "rgba(71,241,255,0)");
      lg.addColorStop(1, "rgba(71,241,255,0.5)");
      ctx.fillStyle = lg;
      ctx.fillRect(lx - 80 * u, 96 * u, 80 * u, 210 * u);
      ctx.fillStyle = col;
      ctx.fillRect(lx - 2 * u, 96 * u, 4 * u, 210 * u);
      break;
    }
    case "count": {
      ctx.shadowBlur = 0;
      ctx.fillStyle = col;
      ctx.font = `600 ${30 * u}px ${FONT}`;
      ctx.fillText("TABLET COUNT", 64 * u, 66 * u);
      for (let r = 0; r < 2; r++)
        for (let c = 0; c < 5; c++) {
          const popped = r === 0 && c === 0;
          const x = cx - 240 * u + c * 120 * u;
          const y = 160 * u + r * 96 * u;
          ctx.beginPath();
          ctx.arc(x, y, 34 * u, 0, Math.PI * 2);
          ctx.lineWidth = 5 * u;
          ctx.strokeStyle = popped ? "#ffb52e" : "#3b5666";
          ctx.stroke();
          ctx.fillStyle = popped ? "rgba(255,181,46,0.15)" : "#16303d";
          ctx.fill();
          if (popped) {
            ctx.beginPath();
            ctx.moveTo(x - 16 * u, y - 16 * u);
            ctx.lineTo(x + 16 * u, y + 16 * u);
            ctx.moveTo(x + 16 * u, y - 16 * u);
            ctx.lineTo(x - 16 * u, y + 16 * u);
            ctx.lineWidth = 6 * u;
            ctx.stroke();
          }
        }
      ctx.fillStyle = "#fff";
      ctx.font = `600 ${40 * u}px ${FONT}`;
      ctx.fillText("1 tablet taken", 64 * u, 330 * u);
      ctx.fillStyle = "#8da0ad";
      ctx.font = `400 ${30 * u}px ${FONT}`;
      ctx.fillText("9 left in this strip", W - 360 * u, 330 * u);
      break;
    }
    case "done": {
      const p = Math.min(1, (t * 1.4) % 3);
      ctx.shadowColor = "#43e871";
      ctx.shadowBlur = 30 * u;
      ctx.strokeStyle = "#43e871";
      ctx.lineWidth = 16 * u;
      ctx.beginPath();
      ctx.arc(cx - 220 * u, 175 * u, 82 * u, 0, Math.PI * 2 * p);
      ctx.stroke();
      ctx.beginPath();
      const a = Math.min(1, Math.max(0, (p - 0.35) / 0.65));
      const ox = cx - 220 * u, oy = 175 * u;
      const lerp = (x0: number, y0: number, x1: number, y1: number, k: number): [number, number] => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
      ctx.moveTo(ox - 52 * u, oy);
      if (a > 0) { const [x, y] = lerp(-52, 0, -14, 38, Math.min(1, a * 2)); ctx.lineTo(ox + x * u, oy + y * u); }
      if (a > 0.5) { const [x, y] = lerp(-14, 38, 54, -34, (a - 0.5) * 2); ctx.lineTo(ox + x * u, oy + y * u); }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff";
      ctx.font = `600 ${62 * u}px ${FONT}`;
      ctx.fillText("Great!", cx - 100 * u, 168 * u);
      ctx.fillStyle = "#aab6c0";
      ctx.font = `400 ${36 * u}px ${FONT}`;
      ctx.fillText("Medicine taken on time.", cx - 100 * u, 226 * u);
      ctx.fillStyle = col;
      ctx.font = `500 ${30 * u}px ${FONT}`;
      ctx.fillText("Logged to the app", cx - 100 * u, 280 * u);
      break;
    }
  }
  ctx.restore();
}
