import { createFileRoute } from "@tanstack/react-router";
import { Planner } from "../planner";
export const Route = createFileRoute("/u/$uuid/$")({ component: Page });
function Page() {
  const { uuid, _splat } = Route.useParams();
  return <Planner uuid={uuid} tab={_splat || "today"} />;
}
