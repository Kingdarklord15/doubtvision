# Code tour

New to the project? Follow one doubt, "why is v = u + at", from the keyboard to the board.
Open each file as you reach it. Every file starts with a comment that says what it does.

You need to know basic **React** (components, `useState`, `useEffect`) and a little **TypeScript**.
Styling is **Tailwind CSS** classes, and all animations are plain CSS in `app/globals.css`.

## 1. The student writes a doubt

| File                              | What it does                                                    |
| --------------------------------- | --------------------------------------------------------------- |
| `app/page.tsx`                    | The home page. It only puts the pieces together.                |
| `components/home/DoubtBoard.tsx`  | The board with the text box, level and symbol keys.             |
| `components/home/ChalkSketch.tsx` | The drawing that sketches itself. Good first file to play with. |
| `lib/client/use-ask-doubt.ts`     | What happens after "Explain it" is pressed.                     |

## 2. What did the student mean?

`app/api/clarify/route.ts` runs on the server. A doubt with a formula in it is clear, so it
answers at once (`lib/pipeline/quick-clarify.ts`). Otherwise it asks the AI. If there are two
meanings, the home page shows `components/home/WhichOne.tsx`.

## 3. The lesson is made

| File                      | What it does                                                           |
| ------------------------- | ---------------------------------------------------------------------- |
| `app/api/lesson/route.ts` | The browser asks here, and scenes are sent back one by one.            |
| `lib/pipeline/lesson.ts`  | Asks the AI for a script and sends out each scene when it is ready.    |
| `lib/pipeline/verify.ts`  | Checks each scene, and asks the AI to fix a wrong one (at most twice). |
| `lib/checkers/`           | The maths, units and chemistry checks. No AI here, only code.          |
| `lib/prompts/`            | Every instruction we give the AI, in plain English.                    |

A lesson is a list of **scenes**. Each scene has a `template` (title, graph, diagram…), the words
to say (`narration`) and what to show (`onScreen`). The exact shape is in `lib/schema/lesson.ts`.

## 4. The lesson is played

| File                         | What it does                                                          |
| ---------------------------- | --------------------------------------------------------------------- |
| `app/lesson/[id]/page.tsx`   | The lesson page: the player on the left, the tutor on the right.      |
| `lib/client/use-playback.ts` | The engine. It knows the scene, the sentence, and play or pause.      |
| `components/player/`         | The board, timeline and buttons. They only draw what the engine says. |
| `components/templates/`      | One file for each kind of scene.                                      |
| `lib/client/narration.ts`    | The voice. It tells the engine when a sentence ends.                  |

## 5. The student asks the tutor

`components/chat/ChatPanel.tsx` draws the chat, and `lib/client/use-tutor.ts` does the work:
it sends the question to `app/api/chat/route.ts` and shows the answer as it arrives.

## Things to try

1. **Change a colour.** Edit `--color-board` at the top of `app/globals.css`.
2. **Add an example doubt.** Edit the list in `components/home/Examples.tsx`.
3. **Draw something new.** Add a `<Line>` to `components/home/ChalkSketch.tsx`.
4. **Change how the AI teaches.** Edit the rules in `lib/prompts/lesson.ts`.
5. **Write your own lesson.** Copy one in `lib/llm/demo-lessons.ts`. Demo mode needs no AI key.

## Before you save your work to GitHub

```bash
npm run format   # makes the code tidy
npm run check    # types, lint and tests
```
