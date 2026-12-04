import { useId } from "react";

interface SuperCommandMiniLogoProps {
  testId?: string;
}

export function SuperCommandMiniLogo({ testId }: SuperCommandMiniLogoProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `scMiniLagoon-${uid}`;
  const maskId = `scMiniMask-${uid}`;

  return (
    <svg
      className="footer-mini-logo"
      data-testid={testId}
      aria-label="Super Command"
      width="16"
      height="16"
      viewBox="0 0 512 512"
    >
      <defs>
        <linearGradient id={gradId} x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="#caf0f8" />
          <stop offset="48%" stopColor="#00b4d8" />
          <stop offset="100%" stopColor="#0077b6" />
        </linearGradient>
        <mask id={maskId}>
          <rect
            x="116"
            y="116"
            width="280"
            height="280"
            rx="56"
            transform="rotate(45 256 256)"
            fill="#ffffff"
          />
          <rect
            x="174"
            y="174"
            width="164"
            height="164"
            rx="28"
            transform="rotate(45 256 256)"
            fill="#000000"
          />
          <path
            d="M 232 256 Q 232 242 248 242 L 372 242 L 372 340 L 296 368 Q 284 344 244 274 Q 232 264 232 256 Z"
            fill="#ffffff"
          />
        </mask>
      </defs>
      <rect
        x="24"
        y="24"
        width="464"
        height="464"
        rx="108"
        fill="#0d172a"
        stroke="#00b4d8"
        strokeOpacity="0.4"
        strokeWidth="12"
      />
      <rect
        x="64"
        y="64"
        width="384"
        height="384"
        fill={`url(#${gradId})`}
        mask={`url(#${maskId})`}
      />
    </svg>
  );
}
