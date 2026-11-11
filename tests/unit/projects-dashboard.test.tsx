import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ProjectsDashboard from "../../app/projects/page";

afterEach(cleanup);

describe("Projects Dashboard", () => {
  it("shows the Projects Dashboard heading in the main content", () => {
    render(<ProjectsDashboard />);

    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Projects Dashboard",
    });
    expect(screen.getByRole("main").contains(heading)).toBe(true);
  });

  it("tells the user when there are no projects", () => {
    render(<ProjectsDashboard />);

    expect(screen.getByText("No projects yet.")).toBeTruthy();
  });
});
