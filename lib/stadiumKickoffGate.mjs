/** No timers, preloads, animations or mounting can run the callback. */
export function createKickoffGate() {
  let queued = null;
  let last = null;
  return {
    request(key, ready, original, now) {
      if (queued || (last && last.key === key && now - last.at < 400)) return 'ignored';
      if (ready) { queued={key,original}; return 'entrance'; }
      last={key,at:now}; original(); return 'direct';
    },
    commit(now) {
      if (!queued) return false;
      const {key,original}=queued;
      queued=null;
      last={key,at:now};
      original();return true;
    },
    cancel() { queued=null; },
  };
}
