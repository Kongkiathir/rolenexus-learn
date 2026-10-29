import { describe, expect, it } from "vitest";
import { WatchCoverage } from "@/lib/learning-tracker";

describe("persisted watched coverage", () => {
  it("restores watched segments and merges new viewing without double counting", () => {
    const c = new WatchCoverage();
    c.restore([[0, 20], [30, 40]]);
    c.update(19); c.update(20); c.update(21);
    expect(c.ranges()).toEqual([[0, 21], [30, 40]]);
    expect(c.pct(100)).toBe(31);
  });
  it("does not credit skipped seconds when seeking to a new position", () => {
    const c = new WatchCoverage();
    c.update(0); c.update(1); c.reset(); c.update(90); c.update(91);
    expect(c.ranges()).toEqual([[0, 1], [90, 91]]);
    expect(c.pct(100)).toBe(2);
  });
});