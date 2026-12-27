import { render, screen } from "@testing-library/react";
import { LiveWorkout } from "./LiveWorkout";

const now = new Date("2026-12-27T18:15:00Z").getTime();
const progress = {
  started_at: "2026-12-27T17:30:00Z",
  last_set_at: "2026-12-27T18:14:00Z",
  live_until: "2026-12-27T18:34:00Z",
  current: null,
};
const watch = { kcal: 312, avg_bpm: 118, max_bpm: null };

function show(props) {
  render(<LiveWorkout progress={progress} now={now} onFinish={() => {}} {...props} />);
}

test("a finished workout shows what the watch measured", () => {
  show({ finishedAt: "2026-12-27T18:14:30Z", watch });
  expect(screen.getByText("Apple Watch: 312 kcal, 118 avg bpm")).toBeInTheDocument();
});

test("no watch line while training, or without a watch", () => {
  show({ finishedAt: null, watch });
  show({ finishedAt: "2026-12-27T18:14:30Z", watch: null });
  expect(screen.queryByText(/Apple Watch/)).toBeNull();
});
