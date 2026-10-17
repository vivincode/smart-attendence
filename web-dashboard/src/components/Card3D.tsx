import React from 'react';

interface Card3DProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  perspective?: number;
  glareOpacity?: number;
  floatClass?: string;
  onClick?: () => void;
}

/**
 * Refactored Card3D:
 * Preserves component interface compatibility across AdminDashboard while rendering
 * an ultra-clean, elegant glassmorphic surface without distracting 3D tilt, wobble, or parallax.
 */
export const Card3D: React.FC<Card3DProps> = ({
  children,
  className = '',
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl bg-slate-900/60 backdrop-blur-md border border-white/10 shadow-lg shadow-black/25 transition-all duration-200 hover:border-white/20 hover:bg-slate-900/75 ${className}`}
    >
      {children}
    </div>
  );
};
