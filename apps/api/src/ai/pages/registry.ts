// Loads the page skills after the app has started, instead of at import time.
//
// The skill files import ~80 services. Importing them from ai-tools (which ai-digest, agents and workflows import)
// at module load creates import cycles: at boot, WorkflowEngine's decorator ran before AiDigestService existed
// ("Cannot access 'AiDigestService' before initialization"). Loading ./index.js with a dynamic import once every
// module is in place (AiCopilotService.onModuleInit) avoids that. Until then (never, in a running app) there are no
// page skills, so basic mode simply answers without them.
import type { Me } from '@bmu/shared';
import type { ModuleRef } from '@nestjs/core';
import type { CopilotTool, ToolOutput } from '../ai-tools.js';
import type { PageSkill } from './types.js';

type PagesModule = typeof import('./index.js');
let pages: PagesModule | undefined;

/** Loads the skills once; safe to call many times. Tests call it before using basic mode. */
export async function loadPageSkills(): Promise<void> {
  pages ??= await import('./index.js');
}

export const skillsFor = (me: Me): PageSkill[] => pages?.skillsFor(me) ?? [];
export const skillFor = (me: Me, q: string): { mine?: PageSkill; notMine?: PageSkill } => pages?.skillFor(me, q) ?? {};
export const skillTools = (ref: ModuleRef, me: Me): CopilotTool[] => pages?.skillTools(ref, me) ?? [];
export const runSkill = (ref: ModuleRef, me: Me, s: PageSkill): Promise<ToolOutput> => pages!.runSkill(ref, me, s);
