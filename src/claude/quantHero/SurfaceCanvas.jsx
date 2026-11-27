import { useEffect, useRef } from 'react';

export default function SurfaceCanvas({ className, draw, onLayout, label }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return undefined;

    let frame;
    let visible = true;
    let previousSize;
    const render = () => {
      if (!visible) return;
      const { width, height } = canvas.getBoundingClientRect();
      if (width < 1 || height < 1) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(3_000_000 / (width * height)));
      const size = `${width}:${height}:${ratio}`;
      if (size === previousSize) return;
      previousSize = size;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      const layout = draw(context, width, height);
      onLayout?.(layout);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    };

    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => {
      const entering = entry.isIntersecting && !visible;
      visible = entry.isIntersecting;
      if (entering) schedule();
    });
    intersection.observe(canvas);
    window.addEventListener('resize', schedule);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      intersection.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [draw, onLayout]);

  return <canvas ref={canvasRef} className={className} role="img" aria-label={label}>{label}</canvas>;
}
