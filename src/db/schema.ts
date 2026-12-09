import {
  pgTable,
  serial,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 64 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: varchar("role", { length: 20 }).notNull().default("user"), // admin | moderator | user
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const boards = pgTable("boards", {
  id: serial("id").primaryKey(),
  slug: varchar("slug", { length: 32 }).notNull().unique(),
  title: varchar("title", { length: 100 }).notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const threads = pgTable("threads", {
  id: serial("id").primaryKey(),
  boardId: integer("board_id")
    .notNull()
    .references(() => boards.id, { onDelete: "cascade" }),
  subject: varchar("subject", { length: 200 }).notNull(),
  isPinned: boolean("is_pinned").default(false).notNull(),
  isGolden: boolean("is_golden").default(false).notNull(),
  bumpedAt: timestamp("bumped_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  threadId: integer("thread_id")
    .notNull()
    .references(() => threads.id, { onDelete: "cascade" }),
  anonId: varchar("anon_id", { length: 12 }).notNull(),
  authorRole: varchar("author_role", { length: 20 }).default("anon").notNull(),
  content: text("content").notNull(),
  isOp: boolean("is_op").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const attachments = pgTable("attachments", {
  id: serial("id").primaryKey(),
  postId: integer("post_id")
    .notNull()
    .references(() => posts.id, { onDelete: "cascade" }),
  fileUrl: text("file_url").notNull(),
  originalName: varchar("original_name", { length: 255 }).notNull(),
  mimeType: varchar("mime_type", { length: 100 }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
});

export const wikiArticles = pgTable("wiki_articles", {
  id: serial("id").primaryKey(),
  course: integer("course").notNull(),
  subject: varchar("subject", { length: 120 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 160 }).notNull().unique(),
  contentMd: text("content_md").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const softwareItems = pgTable("software_items", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  osList: varchar("os_list", { length: 100 }).notNull(),
  description: text("description").notNull(),
  downloadUrl: text("download_url").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});