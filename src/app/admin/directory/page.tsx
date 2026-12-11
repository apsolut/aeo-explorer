import { redirect } from "next/navigation";

/** Old standalone Admin directory URL → Directory tab of the unified Platform dashboard. */
export default function AdminDirectoryRedirect() {
  redirect("/admin?tab=directory");
}
