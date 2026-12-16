const EXAMPLES = [
  {
    subject: "Maths",
    doubts: ["derivative of x^2 sin x", "integration by parts", "explain derivation"],
  },
  {
    subject: "Physics",
    doubts: ["why is v = u + at", "Newton's second law", "why is the sky blue"],
  },
  {
    subject: "Chemistry",
    doubts: ["balance H2 + O2 → H2O", "why is an ionic bond strong", "what is a mole"],
  },
  {
    subject: "Science",
    doubts: ["how does photosynthesis work", "why do we have seasons", "how do vaccines work"],
  },
];

export function Examples({ disabled, onPick }: { disabled: boolean; onPick(doubt: string): void }) {
  return (
    <section>
      <h2 className="text-2xl font-bold">Try one of these</h2>
      <dl className="mt-4 divide-y divide-rule border-y border-rule text-lg">
        {EXAMPLES.map(({ subject, doubts }) => (
          <div key={subject} className="gap-4 py-3 sm:flex">
            <dt className="w-28 shrink-0 py-1 font-bold">{subject}</dt>
            <dd className="flex flex-wrap gap-x-6">
              {doubts.map((doubt) => (
                <button
                  key={doubt}
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(doubt)}
                  className="py-1 text-left text-pen underline decoration-pen/35 underline-offset-4 hover:decoration-pen disabled:opacity-50"
                >
                  {doubt}
                </button>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
