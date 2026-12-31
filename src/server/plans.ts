// Adopting a proposed plan: a new immutable version that applies from today on.
import { mergeProfile, snapshotOf } from "../core/profile";
import { GoalUnitError } from "../core/outcomes";
import type { Plan, Profile } from "../core/types";
import { getChat, getPlans, getProfile, getTracking, saveChat, savePlans, saveProfile } from "./store";
import { TurnError } from "./agent";
import { planChanged } from "./day-changes";
import { pinErrors } from "./tools";

export function adoptProposal(chatId: string): Plan {
  const rec = getChat(chatId);
  if (!rec) throw new TurnError("Session not found", 404);
  const prop = rec.proposal;
  if (!prop) throw new TurnError("No plan has been proposed in this session", 409);
  if (prop.adoptedVersion) throw new TurnError(`Already adopted as v${prop.adoptedVersion}`, 409);
  // A time kept from the plan, which the person has changed since: adopting would quietly undo that.
  if (pinErrors(rec, prop.blocks).length) throw new TurnError("Your plan's times changed after this draft was made. Ask the coach to update it, then adopt it.", 409);
  const profile = getProfile();
  // The goal tree becomes part of the life map (upsert by id).
  let merged: Profile;
  try {
    // Recheck on adoption: numbers may have been logged since the proposal was made.
    merged = mergeProfile(profile, { goals: prop.goals }, getTracking()).profile;
  } catch (e) {
    if (e instanceof GoalUnitError) throw new TurnError(e.message, 409);
    throw e;
  }
  saveProfile(merged);
  const plans = getPlans();
  const version = (plans[plans.length - 1]?.version ?? 0) + 1;
  const now = new Date().toISOString();
  const plan: Plan = {
    version,
    createdAt: prop.proposedAt,
    adoptedAt: now,
    approach: prop.approach,
    goals: prop.goals,
    blocks: prop.blocks,
    snapshot: snapshotOf(merged),
    chatId,
  };
  savePlans([...plans, plan]);
  planChanged(); // one-day moves made on the old plan go; appointments stay
  rec.proposal = { ...prop, adoptedVersion: version };
  saveChat(rec);
  return plan;
}
