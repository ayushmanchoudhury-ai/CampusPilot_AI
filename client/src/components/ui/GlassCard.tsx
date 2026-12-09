import React from 'react';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
  padding?: string;
}

export function GlassCard({
  children,
  className = '',
  hover = false,
  padding = 'p-5',
  ...rest
}: GlassCardProps) {
  return (
    <div
      className={`glass-surface min-w-0 rounded-2xl ${hover ? 'glass-surface-hover' : ''} ${padding} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
