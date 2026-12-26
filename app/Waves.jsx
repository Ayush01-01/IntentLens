import { useEffect, useRef } from "react";

// The two line fields taper toward the search box, leaving the text area clear.
export default function Waves() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    function paint() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      const ctx = canvas.getContext("2d");
      ctx.scale(ratio, ratio);
      const span = Math.min(w * 0.39, 710);
      for (const left of [true, false]) {
        ctx.save();
        if (!left) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.scale(span / 560, h / 278);
        const color = ctx.createLinearGradient(0, 0, 560, 0);
        color.addColorStop(0, "rgba(247,103,45,.56)");
        color.addColorStop(0.42, "rgba(248,120,63,.40)");
        color.addColorStop(0.8, "rgba(250,141,84,.12)");
        color.addColorStop(1, "rgba(251,143,91,0)");
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.88;
        for (let i = 0; i < 38; i++) {
          const t = i / 37;
          ctx.beginPath();
          if (left) {
            ctx.moveTo(-10, 52 + t * 192);
            ctx.bezierCurveTo(132, 12 + 318 * t, 161, 302 - 206 * t, 315, 210 - 34 * t);
            ctx.bezierCurveTo(414, 148 + 105 * t, 472, 148 + 122 * t, 570, 200 + 89 * t);
          } else {
            ctx.moveTo(-12, 24 + t * 191);
            ctx.bezierCurveTo(105, 236 + 40 * t, 186, 26 + 275 * t, 298, 136 + 82 * t);
            ctx.bezierCurveTo(387, 227 - 182 * t, 468, 211 - 143 * t, 570, 202 - 94 * t);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas ref={ref} className="waves" aria-hidden="true" />;
}
