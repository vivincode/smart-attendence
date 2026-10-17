import React from 'react';
import { Cpu } from 'lucide-react';

interface Hologram3DProps {
  size?: number;
  className?: string;
}

/**
 * Refactored Hologram3D:
 * Replaces distracting rotating rings with a clean, dignified hardware gateway status badge.
 */
export const Hologram3D: React.FC<Hologram3DProps> = ({ size = 44, className = '' }) => {
  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shadow-md shadow-sky-950/40 ${className}`}
    >
      <Cpu style={{ width: size * 0.55, height: size * 0.55 }} />
    </div>
  );
};
