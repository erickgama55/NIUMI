export function sameOutboxOperation(current, sent) {
  return !!current && !!sent &&
    current.opId === sent.opId &&
    current.entity === sent.entity &&
    current.action === sent.action &&
    current.id === sent.id &&
    current.updatedAt === sent.updatedAt &&
    current.profileId === sent.profileId &&
    JSON.stringify(current.payload ?? null) === JSON.stringify(sent.payload ?? null);
}

export function resolveOutboxSettlement(current, sent, result) {
  if (!sameOutboxOperation(current, sent)) {
    return { apply: false, removeOutbox: false, recordAction: "preserve" };
  }
  let recordAction = "preserve";
  if (sent.entity === "record" && result?.remote) {
    recordAction = result.outcome === "remote-deleted" || result.outcome === "already-deleted"
      ? "delete"
      : "replace";
  }
  return { apply: true, removeOutbox: true, recordAction };
}
