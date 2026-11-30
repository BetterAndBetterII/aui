// Decision desk: the Agent posts decisions, the human picks, the Agent reads the pick with `aui wait`.
//
//   Add/replace decisions from a shell:
//     aui data set decisions queue '[{"id":"db","title":"Run the migration tonight?","options":["Run","Wait"]}]'
//   Wait for the human:
//     aui wait --page decisions --name db
import { Headline, Section, Decision, Card, Choice, Form, Input, Textarea, Button, Timeline, Status, state, type Option } from "aui";

export const title = "Decision desk";

interface Item {
  id: string;
  title: string;
  body?: string;
  options: (Option | string)[];
  note?: boolean;
  from?: string;
}

const queue = state<Item[]>("queue", [
  {
    id: "release-window",
    title: "When should the next release go out?",
    body: "Changelog is ready. Tuesday leaves a day for a hotfix; Friday means nobody watching over the weekend.",
    options: [
      { value: "tuesday", label: "Tuesday 10:00", hint: "recommended" },
      { value: "thursday", label: "Thursday 10:00" },
      { value: "hold", label: "Hold the release", tone: "bad" },
    ],
    note: true,
    from: "release agent",
  },
  {
    id: "flaky-test",
    title: "Quarantine the flaky e2e test?",
    body: "`checkout.spec.ts` failed 4 of the last 20 runs, always on the same timeout.",
    options: [
      { value: "quarantine", label: "Quarantine it", hint: "and open an issue" },
      { value: "retry", label: "Add one retry" },
      { value: "leave", label: "Leave as is" },
    ],
    from: "ci agent",
  },
  {
    id: "budget",
    title: "Spend up to $40 on a bigger CI runner this week?",
    options: [
      { value: "approve", label: "Approve $40", confirm: "This spends real money (up to $40). Approve?" },
      { value: "deny", label: "No" },
    ],
    from: "infra agent",
  },
]);
const chosen = state<Record<string, { value: string; note?: string; at: number }>>("chosen", {});
const checks = state<string[]>("nightly-checks", ["tests", "lint"]);
const notes = state<{ text: string; priority: string; at: number }[]>("notes", []);
const announced = state<number | null>("announced", null);

export default function Page() {
  const items = queue.value;
  const open = items.filter((d) => !chosen.value[d.id]);
  const done = items.filter((d) => chosen.value[d.id]).sort((a, b) => chosen.value[b.id].at - chosen.value[a.id].at);
  return (
    <>
      <Headline title={open.length ? `${open.length} decision${open.length > 1 ? "s" : ""} waiting for you` : "All decided — nothing waiting"} tone={open.length ? "warn" : "good"}>
        Agents are paused on these. Your pick goes straight back to them.
      </Headline>

      {open.length > 0 && (
        <Section title="Waiting">
          {open.map((d) => (
            <Decision id={d.id} title={d.title} options={d.options} note={d.note} meta={d.from} onPick={(value, note) => chosen.update((c) => ({ ...c, [d.id]: { value, note, at: Date.now() } }))}>
              {d.body}
            </Decision>
          ))}
        </Section>
      )}

      <Section title="Tonight's checks">
        <Card subtitle="Saved as soon as you tap.">
          <Choice name="nightly-checks" multiple value={checks.value} options={["tests", "lint", "e2e", "deps audit", "backup verify"]} onPick={(v) => checks.set(v)} />
        </Card>
      </Section>

      <Section title="Tell the agent">
        <Card>
          <Form name="agent-note" submit="Send to agent" onSubmit={(v) => notes.update((n) => [{ text: String(v.text), priority: String(v.priority ?? "normal"), at: Date.now() }, ...n].slice(0, 20))}>
            <Textarea name="text" label="Instruction" placeholder="e.g. skip the e2e suite today" required />
            <Choice name="priority" label="Priority" value="normal" options={["low", "normal", "urgent"]} />
          </Form>
          {notes.value.length > 0 && <Timeline items={notes.value.slice(0, 5).map((n) => ({ time: n.at, title: n.text, tone: n.priority === "urgent" ? "bad" : "neutral", body: n.priority }))} />}
        </Card>
      </Section>

      <Section title="Announce">
        <Card subtitle="Outbound messages always ask twice.">
          <div class="flex items-center justify-between gap-3">
            <div class="text-sm">{announced.value ? <Status tone="good">announced</Status> : "Post release notes to the team channel (demo: nothing is sent)."}</div>
            <Button tone="primary" confirm="Post the release notes to the team channel?" onPress={() => announced.set(Date.now())}>
              Announce
            </Button>
          </div>
        </Card>
      </Section>

      {done.length > 0 && (
        <Section title="Decided" aside={<Button size="sm" tone="ghost" confirm="Clear all answers and ask again?" onPress={() => chosen.set({})}>Reset</Button>}>
          {done.map((d) => (
            <Decision id={d.id} title={d.title} options={d.options} chosen={chosen.value[d.id]} onPick={() => {}} />
          ))}
        </Section>
      )}
    </>
  );
}
