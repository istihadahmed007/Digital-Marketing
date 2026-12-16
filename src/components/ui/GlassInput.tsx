import React from 'react';

export interface GlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
}

export function GlassInput({
  label,
  error,
  helperText,
  icon,
  className = '',
  id,
  ...props
}: GlassInputProps) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-[#111C16] dark:text-[#EDF3EF]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {icon && (
          <div className="absolute left-3 text-[#6E7D75] dark:text-[#8BA396] pointer-events-none shrink-0">
            {icon}
          </div>
        )}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={inputId && (error || helperText) ? `${inputId}-help` : undefined}
          className={`w-full px-3 py-2 text-[13px] rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 text-[#111C16] dark:text-white placeholder-[#6E7D75] dark:placeholder-[#8BA396] focus:outline-hidden focus:ring-2 focus:ring-[#142E22]/15 focus:border-[#142E22] dark:focus:border-[#9AE635] transition-colors ${
            icon ? 'pl-9' : ''
          } ${
            error
              ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-rose-200'
              : ''
          } ${className}`}
          {...props}
        />
      </div>
      {error ? (
        <p id={inputId ? `${inputId}-help` : undefined} className="text-[11px] text-[#DC2626] dark:text-rose-400 font-medium">{error}</p>
      ) : helperText ? (
        <p id={inputId ? `${inputId}-help` : undefined} className="text-[11px] text-[#6E7D75] dark:text-[#8BA396]">{helperText}</p>
      ) : null}
    </div>
  );
}
