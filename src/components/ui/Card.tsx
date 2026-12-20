import React from 'react';

export interface CardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  noPadding?: boolean;
  headerClassName?: string;
  bodyClassName?: string;
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  action,
  noPadding = false,
  className = '',
  headerClassName = '',
  bodyClassName = '',
  children,
  ...rest
}) => {
  const hasHeader = Boolean(title || subtitle || action);

  return (
    <section
      className={`bg-surface border border-line rounded-[var(--radius-card)] overflow-hidden ${className}`}
      {...rest}
    >
      {hasHeader && (
        <div
          className={`flex items-start justify-between gap-4 px-5 py-4 sm:px-6 border-b border-line ${headerClassName}`}
        >
          <div className="min-w-0">
            {title && (
              <h2 className="text-base font-bold text-ink leading-snug truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={`${noPadding ? '' : 'p-5 sm:p-6'} ${bodyClassName}`}>{children}</div>
    </section>
  );
};
