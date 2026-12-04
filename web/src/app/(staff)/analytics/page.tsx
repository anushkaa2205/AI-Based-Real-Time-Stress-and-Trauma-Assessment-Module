/** Old address for analytics: forwards a supervisor to /supervisor/analytics (the district, state and ministry roles were removed, 4 Dec 2026). */
import { AnalyticsView } from "../_views/analytics";

export default function Page() {
  return <AnalyticsView here="/analytics" />;
}
