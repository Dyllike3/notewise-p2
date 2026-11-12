import type * as Api from "../types/api";
import { mockWorkspaceClient } from "./mock-workspace-client";

// Tab-local operations can complete immediately; a network adapter returns promises.
type Operation<Request, Response> = (request: Request) => Response | Promise<Response>;

export interface WorkspaceClient {
  listProjects: Operation<Api.ListProjectsRequest, Api.ListProjectsResponse>;
  createProject: Operation<Api.CreateProjectRequest, Api.CreateProjectResponse>;
  updateProject: Operation<Api.UpdateProjectRequest, Api.UpdateProjectResponse>;
  deleteProject: Operation<Api.DeleteProjectRequest, Api.DeleteProjectResponse>;
  listCaptures: Operation<Api.ListCapturesRequest, Api.ListCapturesResponse>;
  createCapture: Operation<Api.CreateCaptureRequest, Api.CreateCaptureResponse>;
  listRecords: Operation<Api.ListRecordsRequest, Api.ListRecordsResponse>;
}

export const workspaceClient: WorkspaceClient = mockWorkspaceClient;
