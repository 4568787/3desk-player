import { useEffect } from 'react';
import type { ThreeEvent } from '@react-three/fiber';

let hoverCount = 0;

export function setStageHover(active: boolean): void {
  hoverCount = Math.max(0, hoverCount + (active ? 1 : -1));
  if (typeof document !== 'undefined') {
    document.body.style.cursor = hoverCount > 0 ? 'pointer' : '';
  }
}

export function resetStageHover(): void {
  hoverCount = 0;
  if (typeof document !== 'undefined') {
    document.body.style.cursor = '';
  }
}

export function useStageHover() {
  useEffect(() => () => resetStageHover(), []);
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setStageHover(true);
    },
    onPointerOut: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setStageHover(false);
    },
  };
}
