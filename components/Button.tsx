import type { ComponentProps } from "react";

const LOOKS = {
  /** Blue pen: the main action on paper. */
  pen: "bg-pen text-white hover:bg-pen/90 disabled:bg-ink/10 disabled:text-ink-soft",
  /** Yellow chalk: the main action on the board. */
  chalk:
    "bg-chalk-yellow text-ink hover:brightness-105 disabled:bg-chalk/15 disabled:text-chalk-soft",
  /** Outline: a smaller choice on paper. */
  outline: "border border-pen/40 text-pen hover:bg-pen hover:text-white disabled:opacity-40",
  /** No background until you point at it. */
  plain: "hover:bg-ink/5 disabled:opacity-40",
};

const SIZES = {
  small: "px-2.5 py-1.5 text-sm",
  normal: "px-4 py-2.5",
  big: "px-6 py-3.5 text-lg",
};

interface ButtonProps extends ComponentProps<"button"> {
  look?: keyof typeof LOOKS;
  size?: keyof typeof SIZES;
}

/** The one button style used everywhere. Pick a look and a size. */
export function Button({ look = "pen", size = "normal", className = "", ...rest }: ButtonProps) {
  const style = `inline-flex items-center justify-center gap-2 rounded-lg font-semibold ${SIZES[size]} ${LOOKS[look]} ${className}`;
  return <button type="button" className={style} {...rest} />;
}
