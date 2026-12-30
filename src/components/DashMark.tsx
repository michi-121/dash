interface Props {
  /** Sizes the mark: it fills its box, so `h-9 w-9` is all a call site needs. */
  className?: string;
}

/**
 * The app icon (`app-icon.svg`, also `public/icon.svg`), drawn to the edge of
 * its tile. Dark in both themes, like the icon.
 */
export default function DashMark({ className }: Props) {
  return (
    <svg
      viewBox="8 8 240 240"
      className={className}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Dash"
    >
      <rect x="8" y="8" width="240" height="240" rx="56" fill="#1E1D1F" />
      <rect x="11" y="11" width="234" height="234" rx="53" stroke="#39373A" strokeWidth="6" />
      <path stroke="#A8705A" strokeWidth="18" d="M58 92L74 108L102 74" />
      <path stroke="#E6E1DC" strokeWidth="18" d="M132 92H198M132 164H198" />
      <rect x="60" y="146" width="36" height="36" rx="10" stroke="#E6E1DC" strokeWidth="18" />
    </svg>
  );
}
