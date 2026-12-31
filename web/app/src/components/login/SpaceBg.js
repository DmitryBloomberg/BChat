import { useEffect, useRef } from "react";

export default function SpaceBg() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const sky = document.createElement("canvas");
    const s = sky.getContext("2d");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rnd = Math.random;
    const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
    let w = 0, h = 0, dpr = 1, frame = 0, twinkle = [];

    const dot = (c, x, y, r, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    };

    const disk = Array.from({ length: 1400 }, () => {
      const d = 1.35 + rnd() ** 2 * 2;
      return { d, a: rnd() * Math.PI * 2, size: 0.4 + rnd() * 1.3,
        color: `hsla(${18 + (3.35 - d) * 14}, 100%, ${90 - (d - 1.35) * 24}%, ${0.3 + rnd() * 0.6})` };
    });

    const paintSky = () => {
      s.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.fillStyle = "#000";
      s.fillRect(0, 0, w, h);

      // Млечный путь: полоса по диагонали
      const len = Math.hypot(w, h);
      s.save();
      s.translate(w / 2, h / 2);
      s.rotate(-Math.atan2(h, w));
      for (let i = 0; i < 90; i++) {
        const x = (rnd() - 0.5) * len, y = gauss() * 70, r = 30 + rnd() * 90;
        const g = s.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `hsla(${rnd() < 0.5 ? 225 : 275}, 60%, 65%, 0.06)`);
        g.addColorStop(1, "transparent");
        dot(s, x, y, r, g);
      }
      for (let i = 0; i < 2600; i++)
        dot(s, (rnd() - 0.5) * len, gauss() * 130, rnd() * 0.9, `rgba(230,230,255,${rnd() * 0.7})`);
      // тёмная пыль вдоль центра полосы
      for (let i = 0; i < 45; i++)
        dot(s, (rnd() - 0.5) * len, gauss() * 30, 4 + rnd() * 18, "rgba(0,0,0,0.3)");
      s.restore();

      for (let i = 0; i < 400; i++)
        dot(s, rnd() * w, rnd() * h, rnd() * 1.1, `rgba(255,255,255,${0.2 + rnd() * 0.6})`);
    };

    const draw = (time) => {
      const t = still ? 0 : time / 1000;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(sky, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      for (const p of twinkle)
        dot(ctx, p.x, p.y, 1.4, `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 2 + p.phase)})`);

      const R = Math.max(28, Math.min(w, h) * 0.075);
      ctx.save();
      ctx.translate(w * 0.8, h * 0.16);
      ctx.rotate(-0.3);

      const ring = (front) => {
        for (const p of disk) {
          const a = p.a + (t * 0.9) / p.d ** 1.5;
          if ((Math.sin(a) > 0) === front)
            dot(ctx, Math.cos(a) * p.d * R, Math.sin(a) * p.d * R * 0.28, p.size, p.color);
        }
      };

      ring(false);
      ctx.shadowColor = "#ff9b3d";
      ctx.shadowBlur = 30;
      dot(ctx, 0, 0, R * 1.08, "#ffd9a0"); // светящееся кольцо
      ctx.shadowBlur = 0;
      dot(ctx, 0, 0, R, "#000"); // горизонт событий
      ring(true);
      ctx.restore();

      if (!still) frame = requestAnimationFrame(draw);
    };

    const resize = () => {
      cancelAnimationFrame(frame);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = sky.width = w * dpr;
      canvas.height = sky.height = h * dpr;
      twinkle = Array.from({ length: 60 }, () => ({ x: rnd() * w, y: rnd() * h, phase: rnd() * 6 }));
      paintSky();
      draw(performance.now());
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={ref} className="reg-space" aria-hidden="true" />;
}
