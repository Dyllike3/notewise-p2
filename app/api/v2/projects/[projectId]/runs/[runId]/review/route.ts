import { json, projectRequest } from "../../../../../../../../src/projects/http";
import { identifier, review } from "../../../../../../../../src/records/http";

export function POST(request: Request, context: RouteContext<"/api/v2/projects/[projectId]/runs/[runId]/review">) {
  return projectRequest(request, async user => {
    const {projectId,runId} = await context.params;
    return json({data: await review(request,user,identifier(projectId),identifier(runId),"review")});
  });
}
