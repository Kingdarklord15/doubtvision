/** A few simple line icons, so buttons look the same on Windows, Android and iPhone. */
const PATHS = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth={3.5} />,
  previous: <path d="M18 5.5v13L8.5 12zM6 5.5v13" />,
  next: <path d="M6 5.5v13l9.5-6.5zM18 5.5v13" />,
  replay: <path d="M4.5 4.5v5h5M5 9.5a7.5 7.5 0 1 1-.6 4.5" />,
  fullscreen: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  chat: <path d="M4 5h16v11H11l-5 4v-4H4z" />,
  flag: <path d="M6 21V4h12l-3 4 3 4H6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
} as const;

export function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: keyof typeof PATHS;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  );
}
