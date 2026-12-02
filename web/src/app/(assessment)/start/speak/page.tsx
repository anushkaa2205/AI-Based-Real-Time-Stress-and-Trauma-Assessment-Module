/** Old Phase P URL (one input per conversation). Since 2 Dec 2026 Write and Speak share one conversation on `/start`. */
import { redirect } from "next/navigation";

export default function Page() {
  redirect("/start");
}
