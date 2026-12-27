import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DailyLog } from "./DailyLog";
import { addDailyEntry, saveSleep } from "../api/workouts";

const targets = { water_ml: 3000, protein_g: 150, carbs_g: 250, sleep_h: 8 };
const emptyDay = { entries: [], sleep_h: null, targets };

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ token: "fake-token" }),
}));

vi.mock("../api/workouts", () => ({
  getDay: vi.fn(() => Promise.resolve(emptyDay)),
  addDailyEntry: vi.fn(),
  deleteDailyEntry: vi.fn(),
  saveSleep: vi.fn(),
  saveDailyTargets: vi.fn(),
}));

test("adding a meal sends the numbers and shows the new totals", async () => {
  addDailyEntry.mockResolvedValue({
    ...emptyDay,
    entries: [{ id: 1, water_ml: 0, protein_g: 40, carbs_g: 60 }],
  });
  render(<DailyLog />);

  await userEvent.type(await screen.findByLabelText("Protein in grams"), "40");
  await userEvent.type(screen.getByLabelText("Carbs in grams"), "60");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));

  expect(addDailyEntry).toHaveBeenCalledWith("fake-token", {
    protein_g: 40,
    carbs_g: 60,
  });
  expect(await screen.findByText("40 / 150 g")).toBeInTheDocument();
  expect(screen.getByText("40 g protein, 60 g carbs")).toBeInTheDocument();
});

test("a failed save shows the error and keeps what was typed", async () => {
  saveSleep.mockRejectedValue(new Error("Failed to save sleep"));
  render(<DailyLog />);

  const box = await screen.findByLabelText("Hours slept last night");
  await userEvent.type(box, "7.5");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Failed to save sleep");
  expect(box).toHaveValue(7.5);
});
