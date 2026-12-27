import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import cookieParser from "cookie-parser";
import express, { Request, Response } from "express";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import urls from "../routes/urls.js";
import users from "../routes/users.js";

// The real routes with their real limiters; only the database and tokens are fake.
const reply = vi.hoisted(
  () => (status: number) => (_req: Request, res: Response) =>
    res.status(status).json({}),
);

vi.mock("../controllers/userController.js", () => ({
  register: (req: Request, res: Response) =>
    reply(req.body.username.startsWith("taken") ? 400 : 201)(req, res),
  login: reply(200),
  logout: reply(200),
  getCurrentUser: reply(200),
  editMe: reply(200),
  changePassword: reply(200),
  deleteMe: reply(204),
}));
vi.mock("../controllers/urlController.js", () => ({
  shortenUrl: reply(201),
  getUserUrls: reply(200),
  deleteUrl: reply(204),
  redirectUrl: reply(302),
  triggerCleanup: reply(200),
}));
vi.mock("../lib/jwt.js", () => ({
  verifyToken: (token: string) => Number(token),
}));

let server: Server;
let base: string;

const post = async (path: string, address: string, body: object, token = "") =>
  (
    await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": address,
        Cookie: `token=${token}`,
      },
      body: JSON.stringify(body),
    })
  ).status;

const register = (address: string, username: string) =>
  post("/users/register", address, {
    username,
    email: `${username}@example.com`,
    password: "Synthetic-pass-1",
  });

const shorten = (address: string, userId: number) =>
  post(
    "/urls/shorten",
    address,
    { originalUrl: "https://example.com" },
    String(userId),
  );

beforeAll(async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json(), cookieParser());
  app.use("/users", users);
  app.use("/urls", urls);
  server = app.listen(0);
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe("sign-up limit", () => {
  it("stops one address after five new accounts and leaves others alone", async () => {
    for (let i = 0; i < 5; i++) {
      expect(await register("203.0.113.1", `person${i}`)).toBe(201);
    }
    expect(await register("203.0.113.1", "person6")).toBe(429);
    expect(await register("203.0.113.2", "someoneelse")).toBe(201);
    // Existing visitors behind the same address can still log in.
    const login = { loginName: "person1", password: "Synthetic-pass-1" };
    expect(await post("/users/login", "203.0.113.1", login)).toBe(200);
  });

  it("does not use up the allowance on failed sign-ups", async () => {
    for (let i = 0; i < 6; i++) {
      expect(await register("203.0.113.3", `taken${i}`)).toBe(400);
    }
    expect(await register("203.0.113.3", "free")).toBe(201);
  });
});

describe("new link limit", () => {
  it("counts per account, whatever address it uses", async () => {
    for (let i = 0; i < 30; i++) {
      expect(await shorten(`198.51.100.${i}`, 1)).toBe(201);
    }
    expect(await shorten("198.51.100.99", 1)).toBe(429);
    expect(await shorten("198.51.100.99", 2)).toBe(201);
  });
});
