/** Shown on the board while a scene is being made: a chalk line that keeps drawing itself. */
export function ChalkLoader({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="grid h-full place-content-center justify-items-center gap-[0.6em] text-center"
    >
      <p className="chalk-soft font-hand text-[2em] leading-tight">{message}</p>
      <svg
        viewBox="0 0 260 60"
        className="chalk h-[4em]"
        fill="none"
        strokeLinecap="round"
        strokeWidth={4}
        aria-hidden
      >
        <path
          d="M6 32 C26 -8 46 -8 66 32 S106 72 126 32 S166 -8 186 32 S226 72 254 30"
          pathLength={1}
          stroke="var(--color-chalk-yellow)"
          className="chalk-loop"
        />
      </svg>
    </div>
  );
}
