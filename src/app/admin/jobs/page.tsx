import { redirect } from "next/navigation";

/** Old standalone Background jobs URL → Jobs tab of the unified Platform dashboard. */
export default function AdminJobsRedirect() {
  redirect("/admin?tab=jobs");
}
