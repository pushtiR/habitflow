/**
 * DayPilot Scheduling & Partitioning Engine
 */
const DayPilotEngine = (() => {
  const PRIORITY_WEIGHT = { High: 3, Med: 2, Low: 1 };

  function timeToMinutes(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  }

  function minutesToTime(totalMin) {
    const h = Math.floor(totalMin / 60) % 24;
    const m = totalMin % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  /**
   * Local heuristic for explaining how to partition a large task across parts
   * and how to execute each individual slot.
   */
  function buildLocalGuidance(task, partIndex, totalParts, partMinutes) {
    if (totalParts === 1) {
      return {
        splitStrategy: "Fits completely inside a single free slot — no splitting required.",
        tackleGuide: `Spend the first 5 min defining your done-criteria for "${task.title}", work distraction-free for ${Math.max(5, partMinutes - 10)} min, and use the final 5 min to verify and wrap up.`
      };
    }

    const phases = [
      "Phase 1 (Setup & Outline): Break down requirements, gather references, and build the skeleton.",
      "Phase 2 (Core Execution): Focus strictly on the highest-leverage section without perfecting details.",
      "Phase 3 (Integration & Polish): Connect remaining pieces, review edge cases, and finalize deliverables."
    ];

    let phaseTip;
    if (partIndex === 1) {
      phaseTip = phases[0];
    } else if (partIndex === totalParts) {
      phaseTip = phases[2];
    } else {
      phaseTip = `Phase ${partIndex} (Deep Progress): Continue directly from your Part ${partIndex - 1} checkpoint and complete the next core chunk.`;
    }

    return {
      splitStrategy: `Partitioned ${task.duration} min into ${totalParts} focused blocks across your free slots so you avoid burnout and preserve momentum.`,
      tackleGuide: `${phaseTip} (${partMinutes} min block — leave a 2-minute handoff note at the end for the next slot.)`
    };
  }

  /**
   * Optional Gemini API call to enrich split strategies & tackle tips.
   * Falls back seamlessly to buildLocalGuidance if no API key is set or the call fails.
   */
  async function enrichWithGemini(blocks, apiKey) {
    if (!apiKey || blocks.length === 0) return blocks;

    const prompt = `You are a concise productivity coach. For each scheduled work block below, return a JSON array of objects with keys "id", "splitStrategy", and "tackleGuide" (each under 28 words, concrete and actionable).
Blocks: ${JSON.stringify(
      blocks.map((b) => ({
        id: b.id,
        title: b.title,
        part: b.totalParts > 1 ? `${b.partIndex} of ${b.totalParts}` : "Single block",
        minutes: b.duration
      }))
    )}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" }
          })
        }
      );

      if (!res.ok) return blocks;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return blocks;

      const parsed = JSON.parse(text);
      const map = new Map(parsed.map((item) => [item.id, item]));

      return blocks.map((b) => {
        const ai = map.get(b.id);
        return ai
          ? {
              ...b,
              splitStrategy: ai.splitStrategy || b.splitStrategy,
              tackleGuide: ai.tackleGuide || b.tackleGuide
            }
          : b;
      });
    } catch {
      return blocks;
    }
  }

  /**
   * Core Greedy + Auto-Partitioning Scheduler:
   * - Sorts free slots chronologically.
   * - Sorts tasks by Priority (High -> Med -> Low), then shorter tasks first within same priority.
   * - If a task doesn't fit in the current slot, allocates what fits (min 15m chunk) and splits
   *   the remainder into subsequent slots, labeling Part 1 of N, Part 2 of N, etc.
   */
  async function generateSchedule(slots, tasks, apiKey = "") {
    const sortedSlots = slots
      .map((s) => ({
        ...s,
        startMin: timeToMinutes(s.start),
        endMin: timeToMinutes(s.end)
      }))
      .filter((s) => s.endMin > s.startMin)
      .sort((a, b) => a.startMin - b.startMin)
      .map((s) => ({ ...s, cursor: s.startMin, remaining: s.endMin - s.startMin }));

    const sortedTasks = [...tasks].sort((a, b) => {
      const pDiff = (PRIORITY_WEIGHT[b.priority] || 1) - (PRIORITY_WEIGHT[a.priority] || 1);
      return pDiff !== 0 ? pDiff : a.duration - b.duration;
    });

    const rawAllocations = [];
    const unscheduled = [];

    for (const task of sortedTasks) {
      let remainingTaskMin = Number(task.duration);
      const taskParts = [];

      for (const slot of sortedSlots) {
        if (remainingTaskMin <= 0) break;
        if (slot.remaining < 10) continue; // avoid unusable micro-fragments

        const allocMin = Math.min(remainingTaskMin, slot.remaining);
        const startMin = slot.cursor;
        const endMin = startMin + allocMin;

        taskParts.push({
          id: `${task.id}-p${taskParts.length + 1}`,
          taskId: task.id,
          title: task.title,
          priority: task.priority,
          linkedHabitId: task.linkedHabitId || "",
          slotLabel: slot.label || "Free Slot",
          startMin,
          endMin,
          start: minutesToTime(startMin),
          end: minutesToTime(endMin),
          duration: allocMin,
          done: false
        });

        slot.cursor = endMin;
        slot.remaining -= allocMin;
        remainingTaskMin -= allocMin;
      }

      const totalParts = taskParts.length;
      taskParts.forEach((part, idx) => {
        const guidance = buildLocalGuidance(task, idx + 1, totalParts, part.duration);
        rawAllocations.push({
          ...part,
          partIndex: idx + 1,
          totalParts,
          splitStrategy: guidance.splitStrategy,
          tackleGuide: guidance.tackleGuide
        });
      });

      if (remainingTaskMin > 0) {
        unscheduled.push({ title: task.title, remainingMin: remainingTaskMin });
      }
    }

    // Sort final timeline chronologically
    rawAllocations.sort((a, b) => a.startMin - b.startMin);

    const enriched = await enrichWithGemini(rawAllocations, apiKey);
    return { blocks: enriched, unscheduled };
  }

  /**
   * Pleasant two-tone Web Audio API chime (zero external dependencies)
   */
  function playChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99]; // C5, E5, G5

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;

        const start = ctx.currentTime + idx * 0.14;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.46);
      });
    } catch {
      // AudioContext blocked until user interaction
    }
  }

  function triggerNotification(title, body) {
    playChime();
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  }

  return {
    generateSchedule,
    playChime,
    triggerNotification,
    timeToMinutes
  };
})();
