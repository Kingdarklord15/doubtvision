/** Works out the points of a graph. Used by the server, and by the browser for lessons saved before curves were stored. */
const STEPS = 240;

type Compile = (expr: string) => { evaluate(scope: { x: number }): unknown };

/** y values at equal steps across xRange (null where the function is undefined). */
export function sampleFunction(
  compile: Compile,
  fn: string,
  [x0, x1]: [number, number],
): (number | null)[] {
  let f: ReturnType<Compile> | null = null;
  try {
    f = compile(fn);
  } catch {
    /* unreadable function: every point stays empty */
  }
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    try {
      const y = f?.evaluate({ x: x0 + ((x1 - x0) * i) / STEPS });
      return typeof y === "number" && Number.isFinite(y) ? Number(y.toPrecision(5)) : null;
    } catch {
      return null;
    }
  });
}
