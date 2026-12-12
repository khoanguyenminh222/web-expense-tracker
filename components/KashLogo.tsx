"use client";

import React, { useId } from "react";

type Props = {
  size?: number;
};

/**
 * KASH brand monogram — crisp inline SVG matching app/icon.svg and Mobile adaptive icons 1:1.
 */
export function KashLogo({ size = 34 }: Props) {
  const uid = useId().replace(/:/g, "");
  const bgId = `kashBg_${uid}`;
  const auraId = `kashAura_${uid}`;
  const limeId = `kashLime_${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0B1F15" />
          <stop offset="52%" stopColor="#143726" />
          <stop offset="100%" stopColor="#1F5439" />
        </linearGradient>
        <radialGradient id={auraId} cx="76%" cy="22%" r="58%">
          <stop offset="0%" stopColor="#8CF76E" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#0B1F15" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={limeId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#4ADE71" />
          <stop offset="55%" stopColor="#8CF76E" />
          <stop offset="100%" stopColor="#D2FF78" />
        </linearGradient>
      </defs>
      <rect width="1024" height="1024" rx="236" fill={`url(#${bgId})`} />
      <rect width="1024" height="1024" rx="236" fill={`url(#${auraId})`} />
      <circle cx="820" cy="200" r="220" fill="none" stroke="#9CFF7A" strokeOpacity="0.1" strokeWidth="4" />

      <rect x="242" y="218" width="124" height="588" rx="62" fill="#FFFFFF" />
      <line
        x1="504"
        y1="576"
        x2="682"
        y2="730"
        stroke="#EAFEEF"
        strokeWidth="122"
        strokeLinecap="round"
      />
      <path
        d="M 400 540 L 620 330 L 542 330 C 510 330 486 306 486 274 C 486 242 510 218 542 218 L 742 218 C 774 218 798 242 798 274 L 798 474 C 798 506 774 530 742 530 C 710 530 686 506 686 474 L 686 400 L 476 602 C 454 624 418 624 396 602 C 374 580 376 560 400 540 Z"
        fill={`url(#${limeId})`}
      />
      <path
        d="M 754 570 C 759 595 770 606 795 611 C 770 616 759 627 754 652 C 749 627 738 616 713 611 C 738 606 749 595 754 570 Z"
        fill="#C4FF72"
      />
    </svg>
  );
}
