import { useEffect, useRef, useState } from "react";

import { useReduceMotion } from "./Motion";

/** Courbe qui démarre vite et ralentit à l'arrivée. */
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

/**
 * Montant qui défile jusqu'à sa valeur : de 0 à l'ouverture de l'écran, puis de l'ancienne à la
 * nouvelle valeur quand elle change (une vente enregistrée, une autre période…). Si le
 * téléphone demande moins d'animations, la valeur s'affiche directement.
 */
export function useCountUp(target: number, durationMs = 700): number {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(reduce ? target : 0);
  const from = useRef(reduce ? target : 0);
  useEffect(() => {
    const start = from.current;
    if (reduce || start === target) {
      from.current = target;
      const id = requestAnimationFrame(() => setShown(target));
      return () => cancelAnimationFrame(id);
    }
    const t0 = Date.now();
    let id = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / durationMs);
      const v = Math.round(start + (target - start) * easeOut(p));
      from.current = v;
      setShown(v);
      if (p < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [target, durationMs, reduce]);
  return shown;
}
