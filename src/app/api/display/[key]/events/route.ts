import { getDb, type Doc } from "@/platform/db";
import { latestEventId, readEventsAfter } from "@/platform/events/outbox";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const db = await getDb();
  const branch = await db.col<Doc & { orgId: string }>("branches").findOne({ displayKey: key, isActive: true });
  if (!branch) return new Response("Not found", { status: 404 });

  const [org, subscription] = await Promise.all([
    db.col<Doc & { status: string }>("organizations").findOne({ id: branch.orgId }),
    db.col<Doc & { status: string }>("subscriptions").findOne({ orgId: branch.orgId }),
  ]);
  if (!org || org.status !== "active" || !subscription || !["trialing", "active", "past_due"].includes(subscription.status)) {
    return new Response("Not found", { status: 404 });
  }

  const afterParam = new URL(req.url).searchParams.get("after");
  if (afterParam === null || !/^\d+$/.test(afterParam) || !Number.isSafeInteger(Number(afterParam))) {
    return Response.json({ error: "Invalid event cursor." }, { status: 400 });
  }
  const after = Number(afterParam);
  const latest = await latestEventId(db, branch.orgId, branch.id);
  const events = await readEventsAfter(db, branch.orgId, branch.id, after, ["display"]);
  const cursor = events.at(-1)?.id ?? latest;
  return Response.json({ events: events.map(({ id }) => ({ id })), cursor }, { headers: { "Cache-Control": "no-store" } });
}
