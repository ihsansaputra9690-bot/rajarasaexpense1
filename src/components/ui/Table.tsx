import React from 'react';

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  wrapperClassName?: string;
  minWidthClassName?: string;
}

export const Table: React.FC<TableProps> = ({
  wrapperClassName = '',
  minWidthClassName = 'min-w-[720px]',
  className = '',
  children,
  ...rest
}) => (
  <div className={`w-full overflow-x-auto ${wrapperClassName}`}>
    <table className={`w-full table-fixed border-collapse text-left ${minWidthClassName} ${className}`} {...rest}>
      {children}
    </table>
  </div>
);

export const TableHead: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <thead
    className={`sticky top-0 z-10 bg-surface-muted border-b border-line ${className}`}
    {...rest}
  >
    {children}
  </thead>
);

export const TableBody: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <tbody className={`divide-y divide-line ${className}`} {...rest}>
    {children}
  </tbody>
);

export const TableRow: React.FC<
  React.HTMLAttributes<HTMLTableRowElement> & { interactive?: boolean }
> = ({ interactive = false, className = '', children, ...rest }) => (
  <tr
    className={`h-11 transition-colors duration-150 ${
      interactive ? 'hover:bg-surface-hover cursor-pointer' : 'hover:bg-surface-muted/70'
    } ${className}`}
    {...rest}
  >
    {children}
  </tr>
);

export const TableHeaderCell: React.FC<
  React.ThHTMLAttributes<HTMLTableCellElement> & { align?: 'left' | 'right' | 'center' }
> = ({ align = 'left', className = '', children, ...rest }) => (
  <th
    className={`px-4 py-3 text-xs font-semibold text-ink-muted whitespace-nowrap truncate ${
      align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
    } ${className}`}
    {...rest}
  >
    {children}
  </th>
);

export const TableCell: React.FC<
  React.TdHTMLAttributes<HTMLTableCellElement> & { align?: 'left' | 'right' | 'center'; numeric?: boolean }
> = ({ align = 'left', numeric = false, className = '', children, ...rest }) => (
  <td
    className={`px-4 py-3 text-xs text-ink align-middle ${
      numeric ? 'text-right tabular-nums whitespace-nowrap' : align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
    } ${className}`}
    {...rest}
  >
    {children}
  </td>
);
