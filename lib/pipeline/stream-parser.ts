/**
 * Incremental parser for the lesson JSON while the LLM is still writing it.
 *
 * The writer emits {"title":…, …, "scenes":[{…},{…}], "practiceQuestion":{…}}.
 * We pull out the header fields as soon as "scenes" starts, and each scene
 * object the moment its closing brace arrives, so checking and playback can
 * begin long before the whole lesson is written.
 */
export interface StreamParseUpdate {
  /** Header fields (title, level, …), once available. Emitted once. */
  meta?: Record<string, unknown>;
  /** Raw scene objects completed by this chunk, in order. */
  scenes: unknown[];
}

export function createLessonStreamParser() {
  let buf = "";
  let scenesFrom = -1; // index just after the "[" of "scenes"
  let pos = 0;
  let depth = 0;
  let inStr = false;
  let esc = false;
  let objStart = -1;
  let arrayDone = false;
  let metaSent = false;

  function tryMeta(prefixEnd: number): Record<string, unknown> | undefined {
    const start = buf.indexOf("{");
    if (start < 0 || start >= prefixEnd) return undefined;
    const head = buf.slice(start, prefixEnd).trim().replace(/,\s*$/, "");
    try {
      return JSON.parse(`${head}}`) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }

  return {
    push(chunk: string): StreamParseUpdate {
      buf += chunk;
      const out: StreamParseUpdate = { scenes: [] };
      if (scenesFrom < 0) {
        const m = /"scenes"\s*:\s*\[/.exec(buf);
        if (!m) return out;
        scenesFrom = m.index + m[0].length;
        pos = scenesFrom;
        if (!metaSent) {
          metaSent = true;
          out.meta = tryMeta(m.index) ?? {};
        }
      }
      while (!arrayDone && pos < buf.length) {
        const c = buf[pos];
        if (inStr) {
          if (esc) esc = false;
          else if (c === "\\") esc = true;
          else if (c === '"') inStr = false;
        } else if (c === '"') inStr = true;
        else if (c === "{") {
          if (depth === 0) objStart = pos;
          depth++;
        } else if (c === "}") {
          depth--;
          if (depth === 0 && objStart >= 0) {
            try {
              out.scenes.push(JSON.parse(buf.slice(objStart, pos + 1)));
            } catch {
              /* malformed scene: skipped here, caught by the final parse */
            }
            objStart = -1;
          }
        } else if (c === "]" && depth === 0) arrayDone = true;
        pos++;
      }
      return out;
    },
    text() {
      return buf;
    },
  };
}
