import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DailyLog } from "./DailyLog";
import { addDailyEntry, getDay, saveSleep } from "../api/workouts";

const emptyDay = {
  date: "2026-12-26",
  today: "2026-12-26",
  first_day: "2026-12-20",
  entries: [],
  sleep_h: null,
  bed: null,
  wake: null,
  targets: { water_ml: 3000, protein_g: 150, carbs_g: 250, sleep_h: 8, gym_days: 4 },
};

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ token: "fake-token" }),
}));

vi.mock("../api/workouts", () => ({
  getDay: vi.fn(),
  addDailyEntry: vi.fn(),
  deleteDailyEntry: vi.fn(),
  saveSleep: vi.fn(),
  saveDailyTargets: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  getDay.mockResolvedValue(emptyDay);
});

test("adding a meal sends the numbers and shows the new totals", async () => {
  addDailyEntry.mockResolvedValue({
    ...emptyDay,
    entries: [{ id: 1, water_ml: 0, protein_g: 40, carbs_g: 60, fat_g: 10, calories: 490 }],
  });
  render(<DailyLog />);

  await userEvent.type(await screen.findByLabelText("Protein in grams"), "40");
  await userEvent.type(screen.getByLabelText("Carbs in grams"), "60");
  await userEvent.type(screen.getByLabelText("Fat in grams"), "10");
  // left empty, the box shows what the server will work out
  expect(screen.getByLabelText("Calories")).toHaveAttribute("placeholder", "Calories: 490");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));

  expect(addDailyEntry).toHaveBeenCalledWith(
    "fake-token",
    { protein_g: 40, carbs_g: 60, fat_g: 10 },
    undefined,
  );
  expect(await screen.findByText("40 / 150 g")).toBeInTheDocument();
  expect(screen.getByText("490 kcal")).toBeInTheDocument();
  expect(screen.getByText("40 g protein, 60 g carbs, 10 g fat, 490 kcal")).toBeInTheDocument();
});

test("a failed save shows the error and keeps what was typed", async () => {
  saveSleep.mockRejectedValue(new Error("Failed to save sleep"));
  render(<DailyLog />);

  const bed = await screen.findByLabelText("Went to bed");
  fireEvent.change(bed, { target: { value: "23:40" } });
  fireEvent.change(screen.getByLabelText("Woke up"), { target: { value: "07:00" } });
  expect(screen.getByText("7h 20m")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Failed to save sleep");
  expect(bed).toHaveValue("23:40");
});

test("the arrows open a day before today, and entries go to that day", async () => {
  render(<DailyLog />);
  expect(await screen.findByRole("button", { name: "Day after" })).toBeDisabled();

  getDay.mockResolvedValue({ ...emptyDay, date: "2026-12-25" });
  await userEvent.click(screen.getByRole("button", { name: "Day before" }));
  expect(getDay).toHaveBeenLastCalledWith("fake-token", "2026-12-25");
  expect(await screen.findByText("Friday, December 25")).toBeInTheDocument();

  addDailyEntry.mockResolvedValue(emptyDay);
  await userEvent.click(screen.getByRole("button", { name: "+250 ml" }));
  expect(addDailyEntry).toHaveBeenCalledWith("fake-token", { water_ml: 250 }, "2026-12-25");
});
