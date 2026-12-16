/**
 * The drawing on the home page board. It sketches itself once, line by line,
 * like a teacher warming up: a thrown ball, a water molecule, an atom and a plant.
 *
 * How it works: every line has pathLength={1}, and the CSS class "sketch" moves
 * its dash from hidden to fully drawn. `delay` decides the order.
 */
const YELLOW = "var(--color-chalk-yellow)";
const BLUE = "var(--color-chalk-blue)";
const PINK = "var(--color-chalk-pink)";
const GREEN = "var(--color-chalk-green)";
const WHITE = "var(--color-chalk)";

function Line({
  d,
  color = WHITE,
  delay,
  width = 3,
}: {
  d: string;
  color?: string;
  delay: number;
  width?: number;
}) {
  return (
    <path
      d={d}
      pathLength={1}
      stroke={color}
      strokeWidth={width}
      className="sketch"
      style={{ animationDelay: `${delay}s` }}
    />
  );
}

function Word({
  x,
  y,
  children,
  color = WHITE,
  delay,
  size = 20,
}: {
  x: number;
  y: number;
  children: string;
  color?: string;
  delay: number;
  size?: number;
}) {
  return (
    <text
      x={x}
      y={y}
      fill={color}
      stroke="none"
      fontSize={size}
      textAnchor="middle"
      className="sketch-word"
      style={{ animationDelay: `${delay}s` }}
    >
      {children}
    </text>
  );
}

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`;

export function ChalkSketch({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 400 330"
      className={`chalk ${className}`}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {/* Physics: a ball thrown at an angle */}
      <Line d="M28 298 H262" delay={0.2} />
      <Line d="M40 296 C82 128 178 128 232 278" color={BLUE} delay={0.6} />
      <Line d="M40 296 L74 206 M62 214 L75 204 L81 220" color={YELLOW} delay={1.0} width={4} />
      <Line d="M66 298 A28 28 0 0 0 52 271" delay={1.3} />
      <Word x={84} y={288} delay={1.5}>
        θ
      </Word>
      <Word x={36} y={246} color={YELLOW} delay={1.5} size={24}>
        u
      </Word>
      <Line d={circle(236, 286, 9)} color={PINK} delay={1.4} width={4} />

      {/* Chemistry: a water molecule */}
      <Line d={circle(296, 74, 31)} color={PINK} delay={1.7} width={4} />
      <Line d="M270 92 L246 110 M322 92 L346 110" delay={2.1} width={4} />
      <Line d={circle(230, 121, 18)} color={BLUE} delay={2.3} />
      <Line d={circle(362, 121, 18)} color={BLUE} delay={2.4} />
      <Word x={296} y={84} delay={2.2} color={PINK} size={30}>
        O
      </Word>
      <Word x={230} y={128} delay={2.6} color={BLUE}>
        H
      </Word>
      <Word x={362} y={128} delay={2.6} color={BLUE}>
        H
      </Word>

      {/* Physics again: an atom */}
      <g transform="translate(96 78)">
        <Line d="M-62 0 a62 22 0 1 1 124 0 a62 22 0 1 1 -124 0" delay={2.0} />
        <g transform="rotate(60)">
          <Line d="M-62 0 a62 22 0 1 1 124 0 a62 22 0 1 1 -124 0" color={GREEN} delay={2.2} />
        </g>
        <g transform="rotate(-60)">
          <Line d="M-62 0 a62 22 0 1 1 124 0 a62 22 0 1 1 -124 0" color={YELLOW} delay={2.4} />
        </g>
        <Line d={circle(0, 0, 6)} color={PINK} delay={2.6} width={7} />
      </g>

      {/* Science: a seedling */}
      <Line d="M290 298 H376" delay={2.6} />
      <Line d="M333 298 C331 272 335 250 333 226" color={GREEN} delay={2.8} width={4} />
      <Line
        d="M333 252 C308 254 296 238 294 218 C318 216 332 230 333 252"
        color={GREEN}
        delay={3.0}
      />
      <Line
        d="M333 236 C354 238 370 222 372 200 C348 198 334 214 333 236"
        color={GREEN}
        delay={3.2}
      />
    </svg>
  );
}
