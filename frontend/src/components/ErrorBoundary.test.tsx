import { render, screen } from "@testing-library/react";
import ErrorBoundary from "./ErrorBoundary";

function Boom(): JSX.Element {
  throw new TypeError("Cannot read properties of undefined (reading 'map')");
}

describe("ErrorBoundary", () => {
  it("shows the error instead of a blank page", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByText("This page crashed")).toBeInTheDocument();
    expect(screen.getAllByText(/reading 'map'/).length).toBeGreaterThan(0);
  });
});
