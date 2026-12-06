import { evaluate } from "@flagdeck/shared";
import { AppError } from "./errors.js";
import { createSdkKey, listSdkKeys, login, revokeSdkKey } from "./auth.js";
import { createFlag, deleteFlag, getFlag, listFlags, updateFlag } from "./flags.js";
import { announce, disconnectKey } from "./sockets.js";
import { createProject, renameProject, listProjects, listAudit, requireScope } from "./projects.js";

const need = (ctx) => {
  if (!ctx.user) throw new AppError("UNAUTHENTICATED", "Sign in first");
  return ctx.user;
};
const scoped = async (ctx, scope) => { need(ctx); return requireScope(scope); };

export const resolvers = {
  Query: {
    me: (_, __, ctx) => {
      const u = need(ctx);
      return { id: u.sub, name: u.name };
    },
    projects: (_, __, ctx) => (need(ctx), listProjects()),
    auditLogs: async (_, { scope, limit, beforeId }, ctx) => listAudit(await scoped(ctx, scope), limit ?? 50, beforeId),
    flags: async (_, { scope }, ctx) => listFlags(await scoped(ctx, scope)),
    flag: async (_, { key, scope }, ctx) => getFlag(key, await scoped(ctx, scope)),
    sdkKeys: async (_, { scope }, ctx) => listSdkKeys(await scoped(ctx, scope)),
    evaluate: async (_, { key, entityKey, scope }, ctx) => evaluate(await getFlag(key, await scoped(ctx, scope)), entityKey),
  },
  Mutation: {
    login: (_, { name, password }) => login(name, password),
    createProject: (_, { id, name }, ctx) => (need(ctx), createProject(id, name)),
    renameProject: (_, { id, name }, ctx) => (need(ctx), renameProject(id, name)),
    createFlag: async (_, args, ctx) => {
      const user = need(ctx);
      const scope = await requireScope(args.scope);
      const { result, version } = await createFlag(args, user.sub, scope);
      announce(version, scope);
      return result;
    },
    updateFlag: async (_, { key, input, expectedVersion, scope: requested }, ctx) => {
      const user = need(ctx);
      const scope = await requireScope(requested);
      const { result, version } = await updateFlag(key, input, expectedVersion, user.sub, scope);
      announce(version, scope);
      return result;
    },
    deleteFlag: async (_, { key, expectedVersion, scope: requested }, ctx) => {
      const user = need(ctx);
      const scope = await requireScope(requested);
      const { version } = await deleteFlag(key, expectedVersion, user.sub, scope);
      announce(version, scope);
      return true;
    },
    createSdkKey: async (_, { label, scope }, ctx) => createSdkKey(label, await scoped(ctx, scope)),
    revokeSdkKey: async (_, { id, scope }, ctx) => {
      await revokeSdkKey(id, await scoped(ctx, scope));
      disconnectKey(id);
      return true;
    },
  },
};
