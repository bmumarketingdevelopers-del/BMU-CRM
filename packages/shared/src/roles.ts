import { hierarchyData } from "./data/hierarchy.js";

export { hierarchyData };

export type TeamRoleId = (typeof hierarchyData.team_roles)[number]["id"];
export type ClientRoleId = (typeof hierarchyData.client_roles)[number]["id"];
export type RoleId = TeamRoleId | ClientRoleId;

export const TEAM_ROLES = hierarchyData.team_roles.map((r) => r.id) as TeamRoleId[];
export const CLIENT_ROLES = hierarchyData.client_roles.map((r) => r.id) as ClientRoleId[];
export const DEPARTMENTS = hierarchyData.departments;

/**
 * The name to show for a role id ("admin" -> "Branch Manager", "producer" -> "Producer"). Never show role ids to people.
 * Anything that is not a role id (e.g. a role's own name, or a custom role) is returned as it is.
 */
export function roleLabel(role: string): string {
  const def = [...hierarchyData.team_roles, ...hierarchyData.client_roles].find((r) => r.id === role);
  return def ? def.name.replace(/\s*\(.*\)$/, "") : role;
}

/**
 * Names the built-in roles had before they were renamed. Databases set up before a rename still store the old name
 * (the seed never renames existing rows), so "Admin / Director" would show where "Branch Manager" is meant.
 */
const RENAMED_BUILT_IN_NAMES = new Set(["Admin / Director", "Account Management Lead", "Account Manager"]);
const BUILT_IN_NAMES = new Set<string>([...hierarchyData.team_roles, ...hierarchyData.client_roles].map((r) => r.name));

/**
 * The name to show for a stored role: built-in roles always get today's name from the role list (so an old database
 * still shows "Branch Manager", never "Admin / Director"); custom roles ("SEO Executive") keep their own name.
 */
export function roleDisplayName(role: { name: string; baseRole: string; isCustom?: boolean }): string {
  const builtIn = role.isCustom === false || RENAMED_BUILT_IN_NAMES.has(role.name) || BUILT_IN_NAMES.has(role.name);
  return builtIn && role.isCustom !== true ? roleLabel(role.baseRole) : role.name;
}

export const isClientRole = (role: string): role is ClientRoleId =>
  (CLIENT_ROLES as string[]).includes(role);
