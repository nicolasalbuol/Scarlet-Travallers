import React, { useEffect, useRef } from "react";

// Cenário inicial da mesa. Todas as medidas estão em casas da grade de 24 × 18.
function drawVault(ctx) {
  let seed = 178;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function ring(x, y, radius, stroke, width, fill) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function glow(x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }

  ctx.setTransform(64, 0, 0, 64, 0, 0);
  ctx.fillStyle = "#101a1c";
  ctx.fillRect(0, 0, 24, 18);
  const hall = new Path2D(
    "M10 0 H14 V2 H17 L19 4 V6 H22 V8 H24 V10 H22 V12 H19 V14 L17 16 H14 V18 H10 V16 H7 L5 14 V12 H2 V10 H0 V8 H2 V6 H5 V4 L7 2 H10 Z"
  );
  ctx.save();
  ctx.clip(hall);
  for (let y = 0; y < 18; y++) {
    for (let x = 0; x < 24; x++) {
      ctx.fillStyle = `hsl(${165 + random() * 15}, 12%, ${23 + random() * 7}%)`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  glow(12, 9, 10, "#7e998675");
  for (const y of [0, 16]) {
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = "#101d1dbb";
      ctx.fillRect(10, y + i * 0.28, 4, 0.1);
      ctx.fillStyle = "#cfddc952";
      ctx.fillRect(10, y + i * 0.28 + 0.1, 4, 0.06);
    }
  }
  ctx.restore();
  for (const [width, color] of [[0.6, "#06100f"], [0.42, "#68706a"], [0.33, "#292f2f"], [0.04, "#aa986a"]]) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke(hall);
  }
  for (let i = 0; i < 7000; i++) {
    ctx.fillStyle = i % 2 ? "#00110f32" : "#b2cbb41f";
    ctx.fillRect(random() * 24, random() * 18, 0.02 + random() * 0.12, 0.02 + random() * 0.06);
  }

  // Rosa dos ventos de pedra com anéis de metal.
  ring(12, 9, 3.7, "#b9a77c", 0.045, "#19302fbb");
  ring(12, 9, 3.5, "#d9ca9b85", 0.035);
  ring(12, 9, 3, "#b8c6a580", 0.03);
  ctx.save();
  ctx.translate(12, 9);
  for (let i = 0; i < 32; i++) {
    ctx.rotate(Math.PI / 16);
    ctx.fillStyle = "#d9ca9b";
    ctx.fillRect(-0.035, -3.45, 0.07, i % 2 === 0 ? 0.38 : 0.18);
    if (i % 4 !== 0) continue;
    const needle = new Path2D(`M0 -${i % 8 === 0 ? 3.2 : 2.3} L0.44 -1 L0 -0.55 L-0.44 -1 Z`);
    ctx.fillStyle = "#355d55";
    ctx.fill(needle);
    ctx.strokeStyle = "#c0d4b4";
    ctx.stroke(needle);
  }
  ctx.restore();
  glow(12, 9, 2.3, "#47d5b093");
  ring(12, 9, 0.74, "#fbe0a8", 0.05, "#182123");
  ring(12, 9, 0.52, "#8bc5a9", 0.07, "#6caa96");

  for (const x of [3.5, 7.5, 16.5, 20.5]) {
    for (const y of x < 5 || x > 19 ? [7.5, 10.5] : [4.5, 13.5]) {
      ring(x, y + 0.14, 0.72, "#0f1718", 0.13, "#132223");
      ring(x, y, 0.7, "#949981", 0.06, "#293634");
      ring(x, y, 0.52, "#9a8759", 0.09, "#101a1e");
      glow(x, y, 2.8, "#ff9740ab");
      glow(x, y, 0.72, "#ffd384");
      ring(x, y, 0.18, "#f6ae63", 0.07, "#fff7c1");
    }
  }
}

export default function Vault() {
  const canvas = useRef(null);
  useEffect(() => {
    const context = canvas.current.getContext("2d");
    if (context) drawVault(context);
  }, []);
  return <canvas width={1536} height={1152} ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}
