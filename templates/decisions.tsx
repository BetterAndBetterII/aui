import { Headline, Decision, state, Section } from "aui";

export const title = "__TITLE__";

// The Agent can add decisions from outside:
//   aui data set <page> decisions '[{"id":"x","title":"Ship it?","options":["yes","no"]}]'
// and wait for the human:  aui wait --page <page> --name x
const decisions = state("decisions", [
  { id: "example", title: "Pick a release day", body: "Both are fine; Tuesday leaves room for a fix.", options: ["Tuesday", "Thursday"] },
]);
const chosen = state<Record<string, { value: string; note?: string; at: number }>>("chosen", {});

export default function Page() {
  const open = decisions.value.filter((d) => !chosen.value[d.id]);
  return (
    <>
      <Headline title={open.length ? `${open.length} decision(s) waiting for you` : "Nothing to decide"} tone={open.length ? "warn" : "good"} />
      <Section title="Decisions">
        {decisions.value.map((d) => (
          <Decision
            id={d.id}
            title={d.title}
            options={d.options}
            chosen={chosen.value[d.id]}
            note
            onPick={(value, note) => chosen.update((c) => ({ ...c, [d.id]: { value, note, at: Date.now() } }))}
          >
            {d.body}
          </Decision>
        ))}
      </Section>
    </>
  );
}
