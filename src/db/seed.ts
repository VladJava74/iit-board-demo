import { randomBytes, scryptSync } from "node:crypto";
import { db } from "./index";
import { boards, users } from "./schema";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

async function seed() {
  const adminUsername = process.env.ADMIN_USERNAME || "Vlad";
  const adminPassword = process.env.ADMIN_PASSWORD || "2QaYYeZri2b";

  await db
    .insert(users)
    .values({
      username: adminUsername,
      passwordHash: hashPassword(adminPassword),
      role: "admin",
    })
    .onConflictDoUpdate({
      target: users.username,
      set: {
        passwordHash: hashPassword(adminPassword),
        role: "admin",
      },
    });

  await db
    .insert(boards)
    .values([
      {
        slug: "1kurs",
        title: "/1kurs/",
        description: "Первокурсники, матан, линал и организационные вопросы",
      },
      {
        slug: "prog",
        title: "/prog/",
        description: "Лабы, код, Docker, Git и алгоритмы",
      },
      {
        slug: "math",
        title: "/math/",
        description: "Билеты, формулы и разборы задач",
      },
      {
        slug: "offtop",
        title: "/offtop/",
        description: "Свободное общение факультета ИИТ",
      },
    ])
    .onConflictDoNothing();

  console.log(`Администратор "${adminUsername}" и базовые разделы успешно записаны в БД.`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("Ошибка при заполнении БД:", err);
  process.exit(1);
});