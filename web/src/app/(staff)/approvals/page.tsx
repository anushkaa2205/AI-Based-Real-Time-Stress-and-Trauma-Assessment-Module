/** Old address of the approval inbox. Kept so old links work: sends each role to its own address. */
import { redirect } from "next/navigation";
import { pageHref } from "@/lib/staff-nav";
import { requirePage } from "@/lib/staff-session";

export default async function Page() {
  const user = await requirePage("approvals");
  redirect(pageHref("approvals", user.role));
}
