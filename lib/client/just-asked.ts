/**
 * Did the student just press "Explain it"? Then the lesson may start by itself, with sound.
 * A page reload forgets this, and the student gets a "Start lesson" button instead.
 */
let asked = false;

export const markJustAsked = () => void (asked = true);
export const wasJustAsked = () => asked;
export const forgetJustAsked = () => void (asked = false);
