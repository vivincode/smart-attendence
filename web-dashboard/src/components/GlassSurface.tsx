import React from 'react';

interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: 'card' | 'panel' | 'subtle' | 'header';
  blur?: 'sm' | 'md' | 'lg' | 'none';
  interactive?: boolean;
  className?: string;
}

/**
 * Reusable GlassSurface component following professional glassmorphism:
 * - Controlled translucency with deep navy/charcoal base
 * - Subtle border with soft top highlight
 * - Fallback background when backdrop-filter is unsupported
 * - Zero distracting 3D tilt or bouncing motion
 */
export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  children,
  variant = 'card',
  blur = 'md',
  interactive = false,
  className = '',
  ...props
}) => {
  const variantStyles = {
    card: 'bg-slate-900/60 border border-slate-700/50 shadow-lg shadow-black/20',
    panel: 'bg-slate-900/75 border border-slate-750/60 shadow-xl shadow-black/30',
    subtle: 'bg-slate-800/40 border border-slate-700/30 shadow-sm',
    header: 'bg-slate-950/80 border-b border-slate-800/70 shadow-md shadow-black/20'
  };

  const blurStyles = {
    none: '',
    sm: 'backdrop-blur-sm',
    md: 'backdrop-blur-md',
    lg: 'backdrop-blur-xl'
  };

  const interactiveStyles = interactive
    ? 'transition-all duration-200 hover:border-slate-600/70 hover:bg-slate-900/75 hover:shadow-xl'
    : '';

  return (
    <div
      className={`rounded-2xl ${variantStyles[variant]} ${blurStyles[blur]} ${interactiveStyles} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
