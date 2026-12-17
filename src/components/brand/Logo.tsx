import React from 'react';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
  variant?: 'light' | 'dark';
}

const heights = { sm: 30, md: 38, lg: 52 };

export function Logo({
  className = '',
  size = 'md',
  showText = true,
  subtitle,
  variant = 'light',
}: LogoProps) {
  const gradient = React.useId();
  const dark = variant === 'dark';
  const height = heights[size];
  const label = subtitle ? `Digi ERP · ${subtitle}` : 'Digi ERP';

  if (!showText) {
    return (
      <svg
        role="img"
        aria-label="Digi ERP"
        viewBox="0 0 360 360"
        width={height}
        height={height}
        className={className}
      >
        <rect width="360" height="360" rx="86" fill="#03133c" />
        <path transform="translate(29 50)" fill="white" d={mark} />
      </svg>
    );
  }

  return (
    <div className={`inline-flex flex-col items-end shrink-0 ${className}`}>
      <svg
        role="img"
        aria-label={label}
        viewBox="0 0 854 262"
        height={height}
        width={(height * 854) / 262}
        className={dark ? 'text-white' : 'text-[#03133c] dark:text-white'}
      >
        <defs>
          <linearGradient id={gradient} x2="1" y2="0.35">
            <stop stopColor="#7710fa" />
            <stop offset="1" stopColor="#2517b8" />
          </linearGradient>
        </defs>
        <path
          d={mark}
          fill={dark ? 'white' : `url(#${gradient})`}
          className="dark:fill-white"
        />
        <g fill="currentColor" fillRule="evenodd">
          <path d="M348 62Q348 54 356 54H394C480 54 480 180 394 180H356Q348 180 348 172ZM377 80V154H394C441 154 441 80 394 80Z" />
          <rect x="470" y="92" width="26" height="88" rx="10" />
          <rect x="613" y="92" width="26" height="88" rx="10" />
          <path d="M577 104Q577 92 586 92H595Q603 92 603 101V174C603 222 553 232 519 209C501 196 518 177 533 188C551 201 577 197 577 168A44 44 0 1 1 577 104ZM577 135A22 22 0 1 0 533 135A22 22 0 1 0 577 135Z" />
        </g>
        <g
          fill={dark ? '#c9bcff' : `url(#${gradient})`}
          className="dark:fill-[#c9bcff]"
        >
          <circle
            cx="483"
            cy="67"
            r="17"
            fill={dark ? '#c9bcff' : '#6617ee'}
            className="dark:fill-[#c9bcff]"
          />
          <circle
            cx="626"
            cy="67"
            r="17"
            fill={dark ? '#c9bcff' : '#6617ee'}
            className="dark:fill-[#c9bcff]"
          />
          <path
            fillRule="evenodd"
            d="M679 110H713V118H688V128H710V136H688V147H714V155H679ZM744 110H764C783 110 786 133 772 139L784 155H773L763 141H753V155H744ZM753 118V133H764C774 133 774 118 764 118ZM812 110H831C854 110 854 142 831 142H821V155H812ZM821 118V134H831C842 134 842 118 831 118Z"
          />
        </g>
      </svg>
      {subtitle && (
        <span
          aria-hidden="true"
          className="text-[10px] leading-tight font-medium text-slate-600 dark:text-slate-300"
        >
          {subtitle}
        </span>
      )}
    </div>
  );
}
const mark =
  'M176 0H154Q132 0 132 22V62A85 85 0 1 0 161 174C174 147 179 106 221 106A39 39 0 1 1 178 162Q171 182 157 197Q190 231 232 217Q219 231 185 222C158 215 148 247 170 254C234 274 302 237 302 145A81 81 0 0 0 221 63C164 63 143 103 129 143C121 166 108 180 85 180A42.5 42.5 0 1 1 131 116Q146 82 176 67Z';
