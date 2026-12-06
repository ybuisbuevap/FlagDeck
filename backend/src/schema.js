export const typeDefs = `#graphql
  type Project { id: ID! name: String! }
  type AuditLog {
    id: ID!
    flagKey: String!
    action: String!
    actor: String!
    before: Flag
    after: Flag
    createdAt: String!
  }
  type User { id: ID! name: String! }

  type Flag {
    key: String!
    description: String!
    enabled: Boolean!
    rolloutPercent: Int!
    allowlist: [String!]!
    version: Int!
    createdAt: String!
    updatedAt: String!
  }

  type SdkKey { id: ID! label: String! createdAt: String! revokedAt: String }
  type CreatedSdkKey { id: ID! label: String! key: String! }
  type AuthPayload { token: String! user: User! }

  input UpdateFlagInput {
    description: String
    enabled: Boolean
    rolloutPercent: Int
    allowlist: [String!]
  }

  type Query {
    me: User!
    projects: [Project!]!
    auditLogs(scope: String, limit: Int = 50, beforeId: ID): [AuditLog!]!
    flags(scope: String): [Flag!]!
    flag(key: String!, scope: String): Flag
    sdkKeys(scope: String): [SdkKey!]!
    evaluate(key: String!, entityKey: String!, scope: String): Boolean!
  }

  type Mutation {
    login(name: String!, password: String!): AuthPayload!
    createProject(id: ID!, name: String!): Project!
    renameProject(id: ID!, name: String!): Project!
    createFlag(scope: String, key: String!, description: String): Flag!
    updateFlag(scope: String, key: String!, input: UpdateFlagInput!, expectedVersion: Int!): Flag!
    deleteFlag(scope: String, key: String!, expectedVersion: Int!): Boolean!
    createSdkKey(scope: String, label: String!): CreatedSdkKey!
    revokeSdkKey(scope: String, id: ID!): Boolean!
  }
`;
