import { Headline, Card, state, Button } from "aui";

export const title = "__TITLE__";

const count = state("count", 0);

export default function Page() {
  return (
    <>
      <Headline title={`Pressed ${count.value} times`}>A blank aui page. Edit this file; the browser updates by itself.</Headline>
      <Card title="Try it">
        <Button tone="primary" onPress={() => count.update((n) => n + 1)}>
          Press me
        </Button>
      </Card>
    </>
  );
}
