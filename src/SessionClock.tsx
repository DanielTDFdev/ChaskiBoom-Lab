import { useEffect, useRef, useState } from "react";

// El entrenamiento nunca se pierde por tiempo. Solo medimos el tiempo
// de reflexión de esta sesión, sin contar las pausas del profesor.
export function SessionClock({ active }: { active: boolean }) {
  const elapsed = useRef(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    let since = performance.now();
    function sample() {
      const now = performance.now();
      elapsed.current += now - since;
      since = now;
      setSeconds(Math.floor(elapsed.current / 1000));
    }
    const timer = setInterval(sample, 250);
    return () => {
      clearInterval(timer);
      elapsed.current += performance.now() - since;
    };
  }, [active]);
  return (
    <time
      className={"tutor-clock" + (active ? " active" : "")}
      title="Tiempo de reflexión en esta sesión"
    >
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </time>
  );
}
