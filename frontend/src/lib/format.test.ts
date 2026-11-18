import { formatBytes, formatDuration, pagesLabel, parseDate } from "./format";

describe("format helpers", () => {
  it("formats sizes and durations", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatDuration(12.4)).toBe("12 ms");
    expect(formatDuration(2500)).toBe("2.5 s");
    expect(formatDuration(null)).toBe("—");
  });
  it("labels pages", () => {
    expect(pagesLabel([3])).toBe("p. 3");
    expect(pagesLabel([3, 4, 5])).toBe("pp. 3–5");
    expect(pagesLabel([])).toBe("");
  });
  it("treats naive backend timestamps as UTC", () => {
    expect(parseDate("2026-01-01T00:00:00").toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});
