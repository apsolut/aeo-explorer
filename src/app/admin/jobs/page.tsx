import { jobStatusCounts, listRecentDeadJobs } from "@/lib/jobs/runner";
import { Card, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export default async function AdminJobsPage() {
  const counts = await jobStatusCounts();
  const recentFailures = await listRecentDeadJobs(20);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
      <h1 className="text-xl font-semibold">Jobs admin</h1>
      <div className="grid gap-3 sm:grid-cols-5">
        {["pending", "running", "done", "failed", "dead"].map((status) => (
          <Card key={status}>
            <CardHeader>
              <CardTitle className="text-sm capitalize">{status}</CardTitle>
              <CardDescription>
                {counts.find((c) => c.status === status)?.count ?? 0}
              </CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">Recent dead jobs</h2>
        {recentFailures.length === 0 ? (
          <p className="text-sm text-muted-foreground">None. Good.</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {recentFailures.map((j) => (
              <li key={j.id} className="px-4 py-3">
                <p className="font-medium">
                  {j.type} · org {j.orgId} · {j.attempts} attempts
                </p>
                <p className="text-xs text-muted-foreground">{j.lastError}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted-foreground">
        Requeue dead jobs: `requeueDeadJobs(ids)` via console for now; UI button arrives with Phase
        10 hardening.
      </p>
    </main>
  );
}
