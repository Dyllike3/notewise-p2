import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ProjectsDashboard from "../../src/components/projects-dashboard";
import { WorkspaceContext } from "../../src/components/workspace-context";
import { createMockWorkspaceClient } from "../../src/api/mock-workspace-client";

const mock = createMockWorkspaceClient("unit-user");

afterEach(cleanup);

describe("Projects Dashboard", () => {
  it("shows the Projects Dashboard heading in the main content", () => {
    render(<WorkspaceContext.Provider value={mock}><ProjectsDashboard /></WorkspaceContext.Provider>);

    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Projects Dashboard",
    });
    expect(screen.getByRole("main").contains(heading)).toBe(true);
  });

  it("tells the user when there are no projects", () => {
    render(<WorkspaceContext.Provider value={mock}><ProjectsDashboard /></WorkspaceContext.Provider>);

    expect(screen.getByText("No projects yet.")).toBeTruthy();
  });
});
