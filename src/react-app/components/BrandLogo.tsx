import { motion } from "motion/react";

interface BrandLogoProps {
  size?: number;
  animated?: boolean;
  className?: string;
}

/**
 * Krikbuzz Live vector emblem generated in Figma (shield + geometric K + flying ball arc).
 */
export function BrandLogo({ size = 36, animated = false, className = "" }: BrandLogoProps) {
  if (!animated) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 256 256"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`shrink-0 drop-shadow-[0_4px_14px_rgba(0,229,139,0.28)] ${className}`}
        aria-hidden="true"
      >
        <path
          d="M128 19C157 19 185 25 208 36C213 38 216 43 216 49V118C216 171 182 210 136 234C131 237 125 237 120 234C74 210 40 171 40 118V49C40 43 43 38 48 36C71 25 99 19 128 19Z"
          fill="#10171D"
          stroke="#293740"
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path d="M70 65H95V112L130 76H158L113 124L95 143V181H70V65Z" fill="#00E58B" />
        <path d="M107 137L125 118L175 181H143L107 137Z" fill="#FFD329" />
        <path d="M111 109C117 76 133 53 155 46C163 43 172 43 179 45C148 47 130 72 111 109Z" fill="#FFD329" />
        <circle cx="177" cy="76" r="21" fill="#FFD329" />
        <path
          d="M163 60L172 75L189 92M172 56L180 70L195 84"
          stroke="#10171D"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 drop-shadow-[0_8px_28px_rgba(0,229,139,0.35)] ${className}`}
      initial={{ scale: 0.84, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 220, damping: 18 }}
      aria-hidden="true"
    >
      <motion.path
        d="M128 19C157 19 185 25 208 36C213 38 216 43 216 49V118C216 171 182 210 136 234C131 237 125 237 120 234C74 210 40 171 40 118V49C40 43 43 38 48 36C71 25 99 19 128 19Z"
        fill="#10171D"
        stroke="#00E58B"
        strokeOpacity="0.6"
        strokeWidth="6"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      />
      <motion.path
        d="M70 65H95V112L130 76H158L113 124L95 143V181H70V65Z"
        fill="#00E58B"
        initial={{ x: -8, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ delay: 0.15, duration: 0.45 }}
      />
      <motion.path
        d="M107 137L125 118L175 181H143L107 137Z"
        fill="#FFD329"
        initial={{ x: 8, y: 8, opacity: 0 }}
        animate={{ x: 0, y: 0, opacity: 1 }}
        transition={{ delay: 0.25, duration: 0.45 }}
      />
      <motion.path
        d="M111 109C117 76 133 53 155 46C163 43 172 43 179 45C148 47 130 72 111 109Z"
        fill="#FFD329"
        animate={{ opacity: [0.75, 1, 0.75] }}
        transition={{ repeat: Infinity, duration: 2.2, ease: "easeInOut" }}
      />
      <motion.g
        animate={{ y: [0, -4, 0], rotate: [0, 8, 0] }}
        transition={{ repeat: Infinity, duration: 2.6, ease: "easeInOut" }}
        style={{ transformOrigin: "177px 76px" }}
      >
        <circle cx="177" cy="76" r="21" fill="#FFD329" />
        <path
          d="M163 60L172 75L189 92M172 56L180 70L195 84"
          stroke="#10171D"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </motion.g>
    </motion.svg>
  );
}
