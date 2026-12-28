// Creates several things through the API, one after the other so they keep their order. A failure is reported with the
// name of what failed and the rest goes on: the model can fix those and send only them again.
export async function runInBulk<T>({ items, getName, run }: { items: T[]; getName: (item: T) => string; run: (item: T) => Promise<unknown> }) {
  const created: unknown[] = [];
  const failed: { name: string; error: string }[] = [];

  for (const item of items) {
    try {
      created.push(await run(item));
    } catch (error) {
      failed.push({ name: getName(item), error: error instanceof Error ? error.message : 'Unknown error' });
    }
  }

  return { createdCount: created.length, created, failed };
}
