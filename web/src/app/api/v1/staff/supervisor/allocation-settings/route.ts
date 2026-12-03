/**
 * Allocation settings (supervisor portal part 7). Supervisors only (`allocation.settings`).
 * GET: the active settings. PUT: save a new config version with these settings and activate it (audited).
 */
import { AllocationSettingsRequest } from "@/contracts/shifts";
import { allocationSettings, saveAllocationSettings } from "@/core/supervisor/allocation-settings";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "allocation.settings" }, async () => allocationSettings());

export const PUT = route({ auth: "staff", action: "allocation.settings", body: AllocationSettingsRequest }, async ({ user, body }) => saveAllocationSettings(user.id, body));
